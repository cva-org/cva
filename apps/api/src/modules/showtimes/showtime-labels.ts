import type { Tx } from '#/database/database.service.js';
import type { CatalogFilms } from './ports/catalog-films.js';
import type { CatalogVenues } from './ports/catalog-venues.js';
import type { Showtime } from './showtimes.model.js';

export function requiredLabel<T>(
  map: ReadonlyMap<string, T>,
  key: string,
  kind: string,
  showId: string,
): T {
  const value = map.get(key);
  if (value === undefined) throw new Error(`Missing ${kind} ${key} for screening ${showId}`);
  return value;
}

/** One query per port for the whole page. */
export async function readShowtimeLabels(
  tx: Tx,
  shows: readonly Pick<Showtime, 'roomId' | 'movieVersionId'>[],
  readers: { venues: Pick<CatalogVenues, 'venues'>; films: Pick<CatalogFilms, 'films'> },
) {
  const venues = await readers.venues.venues(tx, [...new Set(shows.map((s) => s.roomId))]);
  const films = await readers.films.films(tx, [...new Set(shows.map((s) => s.movieVersionId))]);
  return { venues, films };
}
