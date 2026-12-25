import { Injectable } from '@nestjs/common';
import type { Dimension, Experience } from '@repo/contracts';
import type { Tx } from '#/database/database.service.js';
import {
  ScheduleVersions,
  type ScheduleVersion,
} from '#/modules/showtimes/ports/schedule-versions.js';

@Injectable()
export class ScheduleVersionsReader extends ScheduleVersions {
  findVersions(tx: Tx, ids: readonly string[]) {
    return this.read(tx, ids);
  }

  /** Movies first, in id order, then their versions: the order movie and version writes use. */
  async lockVersions(tx: Tx, ids: readonly string[]) {
    if (!ids.length) return new Map<string, ScheduleVersion>();
    const movies = await tx.query(
      tx.sql.api.movies
        .select('id')
        .where((f, fns) =>
          fns.in(
            f.id,
            tx.sql.api.movie_versions
              .select('movie_id')
              .where((v, vFns) => vFns.in(v.id, [...ids])),
          ),
        )
        .orderBy('id')
        .forShare()
        .build(),
    );
    return this.read(
      tx,
      ids,
      movies.map(({ id }) => id),
    );
  }

  private async read(tx: Tx, ids: readonly string[], lockedMovieIds?: string[]) {
    // Empty lists match nothing, and `IN ()` is not valid SQL.
    if (!ids.length || lockedMovieIds?.length === 0) return new Map<string, ScheduleVersion>();
    const query = tx.sql.api.movie_versions
      .innerJoin(tx.sql.api.movies, (f, fns) => fns.eq(f.movies.id, f.movie_versions.movie_id))
      .select((f) => ({
        id: f.movie_versions.id,
        movieId: f.movie_versions.movie_id,
        dimension: f.movie_versions.dimension,
        experience: f.movie_versions.experience,
        durationMinutes: f.movies.duration_minutes,
        movieStatus: f.movies.status,
        versionStatus: f.movie_versions.status,
      }))
      .where((f, fns) => fns.in(f.movie_versions.id, [...ids]))
      .orderBy((f) => f.movie_versions.id);
    const rows = await tx.query(
      lockedMovieIds
        ? query
            .where((f, fns) => fns.in(f.movies.id, lockedMovieIds))
            .forShare()
            .build()
        : query.build(),
    );
    return new Map<string, ScheduleVersion>(
      rows.map((row) => [
        row.id,
        {
          movieId: row.movieId,
          dimension: row.dimension as Dimension,
          experience: row.experience as Experience,
          durationMinutes: row.durationMinutes,
          published: row.movieStatus === 'published',
          active: row.versionStatus === 'active',
        },
      ]),
    );
  }
}
