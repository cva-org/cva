import { useTestDatabase } from '@repo/backend/testing';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Database } from '#/database/database.service.js';
import { CatalogFilmsReader } from '#/modules/movies/catalog-films.reader.js';
import { MovieVersionsRepository } from '#/modules/movies/movie-versions.repository.js';
import { MoviesRepository } from '#/modules/movies/movies.repository.js';
import { ScheduleVersionsReader } from '#/modules/movies/schedule-versions.reader.js';
import { createCatalogFixture } from './support/catalog.js';
import { createTables } from './support/tables.js';

const test = useTestDatabase('api');
const tables = createTables(() => test.pool);
const movies = new MoviesRepository();
const versions = new MovieVersionsRepository();
let db: Database;
beforeAll(() => {
  db = Database.connect(test.url);
});
afterAll(() => db?.close());

const LOCKED = { code: '55P03' };

describe('MoviesRepository', () => {
  it('reads calendar dates, ordered arrays and nullable draft fields by id', async () => {
    const { movieId } = await createCatalogFixture(tables);
    await tables('movies')
      .where({ id: movieId })
      .update({
        release_date: '2026-12-20',
        genres: ['Sci-Fi', 'Action'],
        director_names: ['A', 'B'],
      });
    const movie = await movies.findById(db.client, movieId);
    expect(movie?.createdAt).toBeInstanceOf(Date);
    expect(movie).toMatchObject({
      id: movieId,
      releaseDate: '2026-12-20',
      genres: ['Sci-Fi', 'Action'],
      directorNames: ['A', 'B'],
      tmdbId: null,
      isFeatured: false,
    });
    expect(await movies.findById(db.client, randomUUID())).toBeUndefined();
  });

  it('holds the movie lock until the caller commits', async () => {
    const { movieId } = await createCatalogFixture(tables);
    await db.transaction(async (tx) => {
      expect((await movies.lockById(tx, movieId))?.title).toBe('Movie');
      await expect(
        test.pool.query('SELECT 1 FROM api.movies WHERE id = $1 FOR SHARE NOWAIT', [movieId]),
      ).rejects.toMatchObject(LOCKED);
    });
    await test.pool.query('SELECT 1 FROM api.movies WHERE id = $1 FOR UPDATE NOWAIT', [movieId]);
  });
});

describe('MovieVersionsRepository', () => {
  it('share-locks the version and rereads it in the caller transaction', async () => {
    const { movieId, versionId } = await createCatalogFixture(tables);
    await db.transaction(async (tx) => {
      expect((await versions.lockById(tx, versionId, 'share'))?.movieId).toBe(movieId);
      await expect(
        test.pool.query('SELECT 1 FROM api.movie_versions WHERE id = $1 FOR UPDATE NOWAIT', [
          versionId,
        ]),
      ).rejects.toMatchObject(LOCKED);
      await versions.update(tx, versionId, { subtitleLanguageCode: 'vi' });
      expect((await versions.findById(tx, versionId))?.subtitleLanguageCode).toBe('vi');
      expect((await versions.findById(db.client, versionId))?.subtitleLanguageCode).toBeNull();
    });
  });
});

describe('ScheduleVersionsReader', () => {
  it('share-locks the movie and the version while scheduling', async () => {
    const { movieId, versionId } = await createCatalogFixture(tables);
    await db.transaction(async (tx) => {
      const found = await new ScheduleVersionsReader().lockVersions(tx, [versionId, randomUUID()]);
      expect([...found]).toEqual([
        [
          versionId,
          {
            movieId,
            dimension: '2D',
            experience: 'STANDARD',
            durationMinutes: null,
            published: false,
            active: true,
          },
        ],
      ]);
      for (const [table, id] of [
        ['movies', movieId],
        ['movie_versions', versionId],
      ])
        await expect(
          test.pool.query(`SELECT 1 FROM api.${table} WHERE id = $1 FOR UPDATE NOWAIT`, [id]),
        ).rejects.toMatchObject(LOCKED);
      expect(await new ScheduleVersionsReader().lockVersions(tx, [])).toEqual(new Map());
    });
  });
});

describe('CatalogFilmsReader', () => {
  it('lists active versions of published movies as a subquery and names films by version', async () => {
    const { movieId, versionId } = await createCatalogFixture(tables);
    const reader = new CatalogFilmsReader();
    const publicIds = async (format = {}) => {
      const ids = reader.publicVersionIds(db.client, format);
      const rows = await db.client.query(
        db.client.raw.sql`SELECT id FROM api.movie_versions WHERE id IN (${ids})`
          .returnsRow({ id: 'pg/uuid@1' })
          .build(),
      );
      return rows.map(({ id }) => id);
    };
    expect(await publicIds()).toEqual([]);
    await tables('movies').where({ id: movieId }).update({
      status: 'published',
      duration_minutes: 90,
      release_date: '2026-12-20',
      age_rating: 'P',
      poster_url: 'https://img.example/p.jpg',
    });
    expect(await publicIds()).toEqual([versionId]);
    expect(await publicIds({ dimension: '2D', experience: 'STANDARD' })).toEqual([versionId]);
    expect(await publicIds({ dimension: '3D' })).toEqual([]);

    const films = await reader.films(db.client, [versionId]);
    expect(films.get(versionId)).toMatchObject({
      movie: { id: movieId, slug: 'movie', durationMinutes: 90 },
      version: { id: versionId, audioLanguageCode: 'en', subtitleLanguageCode: null },
    });
  });
});
