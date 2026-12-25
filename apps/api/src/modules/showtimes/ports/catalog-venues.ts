import type { Db } from '#/database/database.service.js';
import type { IdSubquery } from './id-subquery.js';

export type CatalogVenue = {
  cinema: { id: string; name: string; slug: string; province: string };
  room: { id: string; name: string };
};

/** `publicLayoutIds` is a subquery, so visibility applies before counting and paging. */
export abstract class CatalogVenues {
  /** Layouts whose room and cinema are active and that still have an active seat. */
  abstract publicLayoutIds(db: Db): IdSubquery;
  /** Keyed by room id. */
  abstract venues(db: Db, roomIds: readonly string[]): Promise<Map<string, CatalogVenue>>;
}
