import { type LockMode } from '#/common/lock-mode.js';
import { diffChanges } from '#/modules/audit-logs/diff-changes.js';
import { AuditWriter } from '#/modules/audit-logs/ports/audit-writer.js';
import type { AuditContext } from '#/modules/audit-logs/audit-logs.model.js';
import { Injectable } from '@nestjs/common';
import { constraintTransaction, type ConstraintErrors } from '@repo/backend/database';
import { Database, type Tx } from '#/database/database.service.js';
import {
  MOVIE_VERSION_EDITABLE_FIELDS,
  MOVIE_VERSION_FORMAT_FIELDS,
  type ListMovieVersionsParams,
  type MovieVersion,
  type MovieVersionChanges,
  type NewMovieVersion,
} from './movie-versions.model.js';
import { MovieVersionsRepository } from './movie-versions.repository.js';
import { MoviesRepository } from './movies.repository.js';
import { MovieException, type MovieErrorCode } from './movies.errors.js';
import { MovieShowtimeUsage } from './ports/movie-showtime-usage.js';

const CONSTRAINT_ERRORS = {
  '23505': {
    movie_versions_movie_id_dimension_experience_audio_language_key: [
      'MOVIE_VERSION.DUPLICATE',
      'The movie already has a version with this format and these languages',
    ],
  },
  // A screening created after the usage check still points at the version.
  '23503': {
    showtimes_movie_version_id_movie_id_fkey: [
      'MOVIE_VERSION.IN_USE',
      'Screenings reference this version',
    ],
  },
} as const satisfies ConstraintErrors<MovieErrorCode>;

/**
 * Locks the movie before the version, the order scheduling uses, so neither side deadlocks.
 * Serialize removals on the parent so two writers cannot both remove the last active versions.
 */
const write = constraintTransaction(CONSTRAINT_ERRORS, MovieException);

@Injectable()
export class MovieVersionsService {
  constructor(
    private readonly db: Database,
    private readonly movies: MoviesRepository,
    private readonly versions: MovieVersionsRepository,
    private readonly showtimeUsage: MovieShowtimeUsage,
    private readonly audit: AuditWriter,
  ) {}

  async list(movieId: string, query: ListMovieVersionsParams) {
    if (!(await this.movies.findById(this.db.client, movieId))) throw movieNotFound();
    return this.versions.listByMovie(this.db.client, movieId, query);
  }

  /** Any movie status: versions are set up before the movie is published. */
  create(movieId: string, input: NewMovieVersion, actor: AuditContext): Promise<MovieVersion> {
    return write(this.db, async (tx) => {
      if (!(await this.movies.lockById(tx, movieId, 'share'))) throw movieNotFound();
      const version = await this.versions.create(tx, movieId, input);
      await this.audit.record(tx, {
        ...actor,
        action: 'movie_version.create',
        targetType: 'movie_version',
        targetId: version.id,
        changes: diffChanges<Partial<MovieVersion>>({}, version, [
          'movieId',
          ...MOVIE_VERSION_EDITABLE_FIELDS,
        ]),
      });
      return version;
    });
  }

  /**
   * A referenced version keeps its format and languages, cancelled screenings included: a ticket
   * must still show what was sold. It can stop being offered once no screening is running or upcoming.
   */
  update(id: string, changes: MovieVersionChanges, actor: AuditContext): Promise<MovieVersion> {
    return write(this.db, async (tx) => {
      const { movie, version: before } = await this.lock(
        tx,
        id,
        changes.status === 'inactive' ? 'update' : 'share',
      );
      const changedFormat = MOVIE_VERSION_FORMAT_FIELDS.find(
        (field) => changes[field] !== undefined && changes[field] !== before[field],
      );
      const deactivating = changes.status === 'inactive' && before.status === 'active';

      if (changedFormat || deactivating) {
        const usage = (await this.showtimeUsage.byVersionIds(tx, [id])).get(id);
        if (changedFormat && usage)
          throw new MovieException(
            'MOVIE_VERSION.IN_USE',
            'Screenings reference this version. Add a new version instead',
            changedFormat,
          );
        if (deactivating && (usage?.hasRunning || usage?.hasUpcoming))
          throw new MovieException(
            'MOVIE_VERSION.SCHEDULED',
            'Cancel or finish the running and upcoming screenings before deactivating the version',
            'status',
          );
      }

      if (deactivating && movie.status === 'published')
        await this.requireAnotherActive(tx, movie.id);

      const after = await this.versions.update(tx, id, changes);
      const diff = diffChanges(before, after, MOVIE_VERSION_EDITABLE_FIELDS);
      const fields = Object.keys(diff);
      if (fields.length)
        await this.audit.record(tx, {
          ...actor,
          action:
            fields.length === 1 && fields[0] === 'status'
              ? 'movie_version.status_change'
              : 'movie_version.update',
          targetType: 'movie_version',
          targetId: id,
          changes: diff,
        });
      return after;
    });
  }

  /** Only a version no screening has ever referenced, cancelled ones included. */
  delete(id: string, actor: AuditContext): Promise<void> {
    return write(this.db, async (tx) => {
      const { movie, version } = await this.lock(tx, id, 'update');
      if ((await this.showtimeUsage.byVersionIds(tx, [id])).has(id))
        throw new MovieException('MOVIE_VERSION.IN_USE', 'Screenings reference this version');

      if (version.status === 'active' && movie.status === 'published')
        await this.requireAnotherActive(tx, movie.id);

      await this.versions.delete(tx, id);
      await this.audit.record(tx, {
        ...actor,
        action: 'movie_version.delete',
        targetType: 'movie_version',
        targetId: id,
        changes: diffChanges<Partial<MovieVersion>>(version, {}, [
          'movieId',
          ...MOVIE_VERSION_FORMAT_FIELDS,
        ]),
      });
    });
  }

  private async requireAnotherActive(tx: Tx, movieId: string) {
    if ((await this.versions.countActive(tx, movieId)) <= 1)
      throw new MovieException(
        'MOVIE_VERSION.LAST_ACTIVE',
        'Activate another version or archive the movie first',
      );
  }

  private async lock(tx: Tx, id: string, mode: LockMode) {
    const found = await this.versions.findById(tx, id);
    if (!found) throw versionNotFound();
    const movie = await this.movies.lockById(tx, found.movieId, mode);
    if (!movie) throw versionNotFound();
    const version = await this.versions.lockById(tx, id);
    if (!version) throw versionNotFound();
    return { movie, version };
  }
}

function movieNotFound() {
  return new MovieException('MOVIE.NOT_FOUND', 'Movie not found');
}

function versionNotFound() {
  return new MovieException('MOVIE_VERSION.NOT_FOUND', 'Movie version not found');
}
