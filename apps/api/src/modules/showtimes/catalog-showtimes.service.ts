import { Injectable } from '@nestjs/common';
import { databaseNow, type DatabaseClock } from '#/database/clock.js';
import { Database, type Tx } from '#/database/database.service.js';
import {
  CatalogShowtimesRepository,
  type PublicShowtime,
  type PublicShowtimeFilters,
} from './catalog-showtimes.repository.js';
import { CatalogFilms, type CatalogFilm, type CatalogFormat } from './ports/catalog-films.js';
import { CatalogVenues, type CatalogVenue } from './ports/catalog-venues.js';
import { readShowtimeLabels, requiredLabel } from './showtime-labels.js';
import { ShowtimeException } from './showtimes.errors.js';

export type CatalogShowtime = PublicShowtime & CatalogVenue & CatalogFilm;
export type CatalogQuery = PublicShowtimeFilters & CatalogFormat & { page: number; limit: number };

/**
 * Guests see a screening from publication until sales close, as with public prices. Each request
 * reads one snapshot with one clock; tests replace `clock` to stand on the boundaries.
 */
@Injectable()
export class CatalogShowtimesService {
  clock: DatabaseClock = databaseNow;

  constructor(
    private readonly repo: CatalogShowtimesRepository,
    private readonly db: Database,
    private readonly venues: CatalogVenues,
    private readonly films: CatalogFilms,
  ) {}

  list(query: CatalogQuery) {
    return this.db.readSnapshot(async (tx) => {
      const now = await this.clock(tx);
      const { dimension, experience, ...filters } = query;
      const page = await this.repo.list(
        tx,
        filters,
        now,
        this.visible(tx, { dimension, experience }),
      );
      return { ...page, items: await this.withCatalog(tx, page.items), now };
    });
  }

  get(id: string) {
    return this.db.readSnapshot(async (tx) => {
      const now = await this.clock(tx);
      const show = await this.repo.find(tx, id, now, this.visible(tx, {}));
      if (!show) throw new ShowtimeException('SHOWTIME.NOT_FOUND', 'Screening not found');
      const [item] = await this.withCatalog(tx, [show]);
      return { item: item!, now };
    });
  }

  private visible(tx: Tx, format: CatalogFormat) {
    return {
      layoutIds: this.venues.publicLayoutIds(tx),
      versionIds: this.films.publicVersionIds(tx, format),
    };
  }

  /** One query per port for the whole page. */
  private async withCatalog(tx: Tx, shows: PublicShowtime[]) {
    const { venues, films } = await readShowtimeLabels(tx, shows, {
      venues: this.venues,
      films: this.films,
    });
    return shows.map((show): CatalogShowtime => {
      const venue = requiredLabel(venues, show.roomId, 'room', show.id);
      const film = requiredLabel(films, show.movieVersionId, 'version', show.id);
      return { ...show, ...venue, ...film };
    });
  }
}
