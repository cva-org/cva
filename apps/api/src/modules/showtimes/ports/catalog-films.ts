import type { Dimension, Experience } from '@repo/contracts';
import type { Db } from '#/database/database.service.js';
import type { IdSubquery } from './id-subquery.js';

export type CatalogFormat = { dimension?: Dimension; experience?: Experience };
export type CatalogFilm = {
  movie: {
    id: string;
    title: string;
    slug: string;
    posterUrl: string | null;
    ageRating: string | null;
    durationMinutes: number | null;
  };
  version: {
    id: string;
    dimension: Dimension;
    experience: Experience;
    audioLanguageCode: string;
    subtitleLanguageCode: string | null;
  };
};

/** `publicVersionIds` is a subquery, so visibility applies before counting and paging. */
export abstract class CatalogFilms {
  /** Active versions of published movies, narrowed to a format when one is given. */
  abstract publicVersionIds(db: Db, format: CatalogFormat): IdSubquery;
  /** Keyed by version id. */
  abstract films(db: Db, versionIds: readonly string[]): Promise<Map<string, CatalogFilm>>;
}
