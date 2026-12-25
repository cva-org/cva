import type { CatalogMovieStatus } from './catalog-movies.model.js';

/**
 * A published movie is now showing from its release date in Vietnam and coming soon before it.
 * The schedule does not move a movie between the two; archive it to take it off the catalog.
 */
export function catalogStatus(releaseDate: string, today: string): CatalogMovieStatus {
  return releaseDate <= today ? 'now_showing' : 'coming_soon';
}
