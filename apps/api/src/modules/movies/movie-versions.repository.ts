import { Injectable } from '@nestjs/common';
import { optionalFilters } from '@prisma/orm-postgres/orm-client';
import type { Page } from '@repo/contracts';
import { LOCK_MODES, type LockMode } from '#/common/lock-mode.js';
import type { Db, Tx } from '#/database/database.service.js';
import {
  MOVIE_VERSION_EDITABLE_FIELDS,
  type ListMovieVersionsParams,
  type MovieVersion,
  type MovieVersionChanges,
  type NewMovieVersion,
} from './movie-versions.model.js';

@Injectable()
export class MovieVersionsRepository {
  async findById(db: Db, id: string): Promise<MovieVersion | undefined> {
    const row = await db.orm.api.MovieVersion.where({ id }).first();
    return row ? toVersion(row) : undefined;
  }

  async lockById(
    tx: Tx,
    id: string,
    mode: LockMode = LOCK_MODES.UPDATE,
  ): Promise<MovieVersion | undefined> {
    const query = tx.orm.api.MovieVersion.where({ id });
    const row = await (mode === LOCK_MODES.SHARE ? query.forShare() : query.forUpdate()).first();
    return row ? toVersion(row) : undefined;
  }

  /** Oldest first, so the order a screening form shows stays put as versions are added. */
  async listByMovie(
    db: Db,
    movieId: string,
    query: ListMovieVersionsParams,
  ): Promise<Page<MovieVersion>> {
    const { page, limit, status, dimension, experience } = query;
    const filtered = db.orm.api.MovieVersion.where({ movieId }).with(
      optionalFilters({ status, dimension, experience }),
    );

    const [rows, { total }] = await Promise.all([
      filtered
        .orderBy([(v) => v.createdAt.asc(), (v) => v.id.asc()])
        .limit(limit)
        .offset((page - 1) * limit)
        .all(),
      filtered.aggregate((a) => ({ total: a.count() })),
    ]);
    return { items: rows.map(toVersion), page, limit, total };
  }

  async countActive(db: Db, movieId: string): Promise<number> {
    const { total } = await db.orm.api.MovieVersion.where({ movieId, status: 'active' }).aggregate(
      (a) => ({ total: a.count() }),
    );
    return total;
  }

  async create(tx: Tx, movieId: string, version: NewMovieVersion): Promise<MovieVersion> {
    return toVersion(await tx.orm.api.MovieVersion.create({ ...editable(version), movieId }));
  }

  async update(tx: Tx, id: string, changes: MovieVersionChanges): Promise<MovieVersion> {
    const row = await tx.orm.api.MovieVersion.where({ id }).updateFirst((_v, { fns }) => ({
      ...editable(changes),
      updatedAt: fns.raw`now()`.returns('pg/timestamptz-date@1'),
    }));
    if (!row) throw new Error(`Movie version ${id} disappeared while locked`);
    return toVersion(row);
  }

  async delete(tx: Tx, id: string): Promise<void> {
    await tx.orm.api.MovieVersion.where({ id }).deleteAndCount();
  }
}

type MovieVersionRow = Omit<MovieVersion, 'dimension' | 'experience' | 'status'> &
  Record<'dimension' | 'experience' | 'status', string>;

function toVersion(row: MovieVersionRow): MovieVersion {
  return row as MovieVersion;
}

/** The only fields a request can reach; undefined ones are left out. */
function editable<T extends MovieVersionChanges>(fields: T): T {
  return Object.fromEntries(
    MOVIE_VERSION_EDITABLE_FIELDS.filter((field) => fields[field] !== undefined).map((field) => [
      field,
      fields[field],
    ]),
  ) as T;
}
