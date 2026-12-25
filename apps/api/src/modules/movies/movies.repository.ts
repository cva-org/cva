import { Injectable } from '@nestjs/common';
import { or } from '@prisma/orm-postgres/orm-client';
import type { Page } from '@repo/contracts';
import { LOCK_MODES, type LockMode } from '#/common/lock-mode.js';
import type { Db, Tx } from '#/database/database.service.js';
import {
  MOVIE_EDITABLE_FIELDS,
  type ListMoviesParams,
  type Movie,
  type MovieChanges,
  type MovieSortField,
  type MovieStatus,
  type NewMovie,
} from './movies.model.js';

type SortColumns = Parameters<
  Extract<Parameters<Db['orm']['api']['Movie']['orderBy']>[0], (...args: never[]) => unknown>
>[0];

@Injectable()
export class MoviesRepository {
  async findById(db: Db, id: string): Promise<Movie | undefined> {
    const row = await db.orm.api.Movie.where({ id }).first();
    return row ? toMovie(row) : undefined;
  }

  async lockById(
    tx: Tx,
    id: string,
    mode: LockMode = LOCK_MODES.UPDATE,
  ): Promise<Movie | undefined> {
    const query = tx.orm.api.Movie.where({ id });
    const row = await (mode === LOCK_MODES.SHARE ? query.forShare() : query.forUpdate()).first();
    return row ? toMovie(row) : undefined;
  }

  async list(db: Db, query: ListMoviesParams): Promise<Page<Movie>> {
    const { q, status, genre, sort, page, limit } = query;
    const pattern = q ? `%${escapeLike(q)}%` : undefined;
    const filtered = db.orm.api.Movie.with(
      (movies) =>
        pattern !== undefined &&
        movies.where((m) =>
          or(m.title.ilike(pattern), m.originalTitle.ilike(pattern), m.slug.ilike(pattern)),
        ),
    )
      .with((movies) => status !== undefined && movies.where({ status }))
      // `@>` lets the GIN index on genres serve the filter.
      .with(
        (movies) =>
          genre !== undefined &&
          movies.where((m, { fns }) =>
            fns.raw`${m.genres} @> ARRAY[${genre}]::text[]`.returns('pg/bool@1'),
          ),
      );

    const [rows, { total }] = await Promise.all([
      filtered
        // Undated drafts go last either way; `id` keeps paging stable.
        .orderBy([
          ...sort.map((value) => {
            const [field, order] = value.split(':') as [MovieSortField, 'asc' | 'desc'];
            return (m: SortColumns) => m[field][order]({ nulls: 'last' });
          }),
          (m) => m.id.asc(),
        ])
        .limit(limit)
        .offset((page - 1) * limit)
        .all(),
      filtered.aggregate((a) => ({ total: a.count() })),
    ]);
    return { items: rows.map(toMovie), page, limit, total };
  }

  /** Always a draft. */
  async create(tx: Tx, movie: NewMovie): Promise<Movie> {
    return toMovie(await tx.orm.api.Movie.create(editable(movie)));
  }

  async update(tx: Tx, id: string, changes: MovieChanges): Promise<Movie> {
    return this.write(tx, id, editable(changes));
  }

  /** Status moves only through publish and archive, never through `update`. */
  async updateStatus(tx: Tx, id: string, status: MovieStatus): Promise<Movie> {
    return this.write(tx, id, { status });
  }

  async delete(tx: Tx, id: string): Promise<void> {
    await tx.orm.api.Movie.where({ id }).deleteAndCount();
  }

  private async write(
    tx: Tx,
    id: string,
    values: MovieChanges & { status?: MovieStatus },
  ): Promise<Movie> {
    const row = await tx.orm.api.Movie.where({ id }).updateFirst((_m, { fns }) => ({
      ...values,
      updatedAt: fns.raw`now()`.returns('pg/timestamptz-date@1'),
    }));
    if (!row) throw new Error(`Movie ${id} disappeared while locked`);
    return toMovie(row);
  }
}

type MovieRow = Omit<Movie, 'genres' | 'directorNames' | 'castNames' | 'status'> & {
  genres: readonly string[];
  directorNames: readonly string[];
  castNames: readonly string[];
  status: string;
};

function toMovie(row: MovieRow): Movie {
  return row as Movie;
}

/** The only fields a request can reach; undefined ones are left out. */
function editable<T extends MovieChanges>(fields: T): T {
  return Object.fromEntries(
    MOVIE_EDITABLE_FIELDS.filter((field) => fields[field] !== undefined).map((field) => [
      field,
      fields[field],
    ]),
  ) as T;
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
