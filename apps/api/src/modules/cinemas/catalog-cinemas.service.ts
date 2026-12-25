import { Injectable } from '@nestjs/common';
import type { Page } from '@repo/contracts';
import { CinemaException } from './cinemas.errors.js';
import type {
  CatalogCinema,
  CatalogCinemaDetail,
  ListCatalogCinemasParams,
} from './catalog-cinemas.model.js';
import { CatalogCinemasRepository } from './catalog-cinemas.repository.js';

/** Public, chain-wide and read-only: never restricted by staff cinema scope. */
@Injectable()
export class CatalogCinemasService {
  constructor(private readonly repo: CatalogCinemasRepository) {}

  list(query: ListCatalogCinemasParams): Promise<Page<CatalogCinema>> {
    const sort: ListCatalogCinemasParams['sort'] = query.sort.length ? query.sort : ['name:asc'];
    return this.repo.list({ ...query, sort });
  }

  /** Draft, inactive, closed or unknown slugs all return the same 404. */
  async getBySlug(slug: string): Promise<CatalogCinemaDetail> {
    const cinema = await this.repo.findBySlug(slug);
    if (!cinema) throw new CinemaException('CINEMA.NOT_FOUND', 'Cinema not found');
    const rooms = await this.repo.activeRooms(cinema.id);
    return { ...cinema, rooms };
  }
}
