import { Injectable } from '@nestjs/common';
import { or } from '@prisma/orm-postgres/orm-client';
import type { Page } from '@repo/contracts';
import type { Db } from '#/database/database.service.js';
import type {
  CatalogMovieCard,
  CatalogMovieDetail,
  CatalogMovieFormat,
  CatalogMovieSortField,
  CatalogMovieSuggestion,
  ListCatalogMoviesParams,
} from './catalog-movies.model.js';
import { escapeLike } from './movies.repository.js';

const CARD_FIELDS = [
  'id',
  'slug',
  'title',
  'synopsis',
  'posterUrl',
  'backdropUrl',
  'ageRating',
  'durationMinutes',
  'releaseDate',
  'genres',
  'isFeatured',
] as const;

const DETAIL_FIELDS = [
  ...CARD_FIELDS,
  'originalTitle',
  'trailerUrl',
  'directorNames',
  'castNames',
] as const;

type SortColumns = Parameters<
  Extract<Parameters<Db['orm']['api']['Movie']['orderBy']>[0], (...args: never[]) => unknown>
>[0];

/** Reads only what the public may see: published movies, never drafts or archived ones. */
@Injectable()
export class CatalogMoviesRepository {
  /** `movies_catalog_idx (status, release_date, id)` serves the status and date filters. */
  private visible(db: Db) {
    return db.orm.api.Movie.where({ status: 'published' }).where((m) => m.releaseDate.isNotNull());
  }

  async list(
    db: Db,
    query: ListCatalogMoviesParams,
    today: string,
  ): Promise<Page<CatalogMovieCard>> {
    const { q, status, genre, isFeatured, sort, page, limit } = query;
    const pattern = q ? `%${escapeLike(q)}%` : undefined;
    const filtered = this.visible(db)
      .with((movies) => status === 'now_showing' && movies.where((m) => m.releaseDate.lte(today)))
      .with((movies) => status === 'coming_soon' && movies.where((m) => m.releaseDate.gt(today)))
      .with((movies) => isFeatured !== undefined && movies.where({ isFeatured }))
      // `@>` lets the GIN index on genres serve the filter.
      .with(
        (movies) =>
          genre !== undefined &&
          movies.where((m, { fns }) =>
            fns.raw`${m.genres} @> ARRAY[${genre}]::text[]`.returns('pg/bool@1'),
          ),
      )
      .with(
        (movies) =>
          pattern !== undefined &&
          movies.where((m) => or(m.title.ilike(pattern), m.originalTitle.ilike(pattern))),
      );

    const [items, { total }] = await Promise.all([
      filtered
        .select(...CARD_FIELDS)
        .orderBy([
          ...sort.map((value) => {
            const [field, order] = value.split(':') as [CatalogMovieSortField, 'asc' | 'desc'];
            return (m: SortColumns) => m[field][order]();
          }),
          (m) => m.id.asc(),
        ])
        .limit(limit)
        .offset((page - 1) * limit)
        .all(),
      filtered.aggregate((a) => ({ total: a.count() })),
    ]);
    return { items: items as CatalogMovieCard[], page, limit, total };
  }

  /** Titles that start with `q` come first, then the newest releases. */
  async suggestions(db: Db, q: string, limit: number): Promise<CatalogMovieSuggestion[]> {
    const escaped = escapeLike(q);
    return this.visible(db)
      .where((m) => or(m.title.ilike(`%${escaped}%`), m.originalTitle.ilike(`%${escaped}%`)))
      .select('id', 'slug', 'title', 'posterUrl')
      .orderBy([
        (m, { fns }) => fns.raw`${m.title} ILIKE ${`${escaped}%`}`.returns('pg/bool@1').desc(),
        (m) => m.releaseDate.desc(),
        (m) => m.id.asc(),
      ])
      .limit(limit)
      .all();
  }

  async findBySlug(db: Db, slug: string): Promise<CatalogMovieDetail | undefined> {
    const row = await this.visible(db)
      .where({ slug })
      .select(...DETAIL_FIELDS)
      .first();
    return (row as CatalogMovieDetail | null) ?? undefined;
  }

  /** The formats a movie can be screened in, inactive versions left out. */
  async activeFormats(db: Db, movieId: string): Promise<CatalogMovieFormat[]> {
    const rows = await db.orm.api.MovieVersion.where({ movieId, status: 'active' })
      .select('id', 'dimension', 'experience', 'audioLanguageCode', 'subtitleLanguageCode')
      .orderBy([(v) => v.createdAt.asc(), (v) => v.id.asc()])
      .all();
    return rows as CatalogMovieFormat[];
  }
}
