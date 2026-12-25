import { Injectable } from '@nestjs/common';
import type { Dimension, Experience } from '@repo/contracts';
import type { Db } from '#/database/database.service.js';
import {
  CatalogFilms,
  type CatalogFilm,
  type CatalogFormat,
} from '#/modules/showtimes/ports/catalog-films.js';

/** The same visibility as public prices: an active version of a published movie. */
@Injectable()
export class CatalogFilmsReader extends CatalogFilms {
  publicVersionIds(db: Db, { dimension, experience }: CatalogFormat) {
    let query = db.sql.api.movie_versions
      .innerJoin(db.sql.api.movies, (f, fns) => fns.eq(f.movies.id, f.movie_versions.movie_id))
      .select((f) => ({ id: f.movie_versions.id }))
      .where((f, fns) =>
        fns.and(fns.eq(f.movie_versions.status, 'active'), fns.eq(f.movies.status, 'published')),
      );
    if (dimension) query = query.where((f, fns) => fns.eq(f.movie_versions.dimension, dimension));
    if (experience)
      query = query.where((f, fns) => fns.eq(f.movie_versions.experience, experience));
    return query;
  }

  async films(db: Db, versionIds: readonly string[]): Promise<Map<string, CatalogFilm>> {
    const result = new Map<string, CatalogFilm>();
    if (!versionIds.length) return result;
    const rows = await db.query(
      db.sql.api.movie_versions
        .innerJoin(db.sql.api.movies, (f, fns) => fns.eq(f.movies.id, f.movie_versions.movie_id))
        .select((f) => ({
          versionId: f.movie_versions.id,
          movieId: f.movies.id,
          title: f.movies.title,
          slug: f.movies.slug,
          posterUrl: f.movies.poster_url,
          ageRating: f.movies.age_rating,
          durationMinutes: f.movies.duration_minutes,
          dimension: f.movie_versions.dimension,
          experience: f.movie_versions.experience,
          audioLanguageCode: f.movie_versions.audio_language_code,
          subtitleLanguageCode: f.movie_versions.subtitle_language_code,
        }))
        .where((f, fns) => fns.in(f.movie_versions.id, [...versionIds]))
        .build(),
    );
    for (const row of rows)
      result.set(row.versionId, {
        movie: {
          id: row.movieId,
          title: row.title,
          slug: row.slug,
          posterUrl: row.posterUrl,
          ageRating: row.ageRating,
          durationMinutes: row.durationMinutes,
        },
        version: {
          id: row.versionId,
          dimension: row.dimension as Dimension,
          experience: row.experience as Experience,
          audioLanguageCode: row.audioLanguageCode,
          subtitleLanguageCode: row.subtitleLanguageCode,
        },
      });
    return result;
  }
}
