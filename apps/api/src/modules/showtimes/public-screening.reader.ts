import { Injectable } from '@nestjs/common';
import type { Tx } from '#/database/database.service.js';
import type {
  PublicScreening,
  PublicScreeningReader as PublicScreeningPort,
} from '#/modules/cinemas/ports/public-screening-reader.js';
import { CatalogShowtimesRepository } from './catalog-showtimes.repository.js';
import { CatalogFilms } from './ports/catalog-films.js';
import { CatalogVenues } from './ports/catalog-venues.js';

/** Reuses the public showtime catalog visibility filter to resolve a screening's locked layout. */
@Injectable()
export class CatalogPublicScreeningReader implements PublicScreeningPort {
  constructor(
    private readonly repo: CatalogShowtimesRepository,
    private readonly venues: CatalogVenues,
    private readonly films: CatalogFilms,
  ) {}

  findPublicById(tx: Tx, showtimeId: string, now: Date): Promise<PublicScreening | undefined> {
    return this.repo.findLayout(tx, showtimeId, now, {
      layoutIds: this.venues.publicLayoutIds(tx),
      versionIds: this.films.publicVersionIds(tx, {}),
    });
  }
}
