import { Inject, Injectable, Optional } from '@nestjs/common';
import { Database } from '#/database/database.service.js';
import { todayInVietnam } from '#/common/calendar.js';
import type { ListCatalogMoviesParams } from './catalog-movies.model.js';
import { CatalogMoviesRepository } from './catalog-movies.repository.js';
import { MovieException } from './movies.errors.js';

export const CATALOG_CLOCK = Symbol('CATALOG_CLOCK');

/** Public, chain-wide and read-only. `clock` is injectable so tests can stand on a release date. */
@Injectable()
export class CatalogMoviesService {
  constructor(
    private readonly db: Database,
    private readonly repo: CatalogMoviesRepository,
    @Optional() @Inject(CATALOG_CLOCK) private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Without a sort, coming soon lists the nearest release first and everything else the newest. */
  async list(query: ListCatalogMoviesParams) {
    const today = todayInVietnam(this.clock());
    const sort: ListCatalogMoviesParams['sort'] = query.sort.length
      ? query.sort
      : [query.status === 'coming_soon' ? 'releaseDate:asc' : 'releaseDate:desc'];
    const page = await this.repo.list(this.db.client, { ...query, sort }, today);
    return { ...page, today };
  }

  /** A blank query matches nothing rather than every movie. */
  async suggestions(q: string, limit: number) {
    return q ? this.repo.suggestions(this.db.client, q, limit) : [];
  }

  /** A draft, archived or unknown slug is the same 404. */
  async get(slug: string) {
    const today = todayInVietnam(this.clock());
    const movie = await this.repo.findBySlug(this.db.client, slug);
    if (!movie) throw new MovieException('MOVIE.NOT_FOUND', 'Movie not found');
    return { movie, formats: await this.repo.activeFormats(this.db.client, movie.id), today };
  }
}
