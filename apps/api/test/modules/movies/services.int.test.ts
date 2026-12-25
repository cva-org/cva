import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditWriter } from '#/modules/audit-logs/ports/audit-writer.js';
import { CatalogMoviesRepository } from '#/modules/movies/catalog-movies.repository.js';
import { CatalogMoviesService } from '#/modules/movies/catalog-movies.service.js';
import { MovieVersionsRepository } from '#/modules/movies/movie-versions.repository.js';
import { MovieVersionsService } from '#/modules/movies/movie-versions.service.js';
import { MoviesModule } from '#/modules/movies/movies.module.js';
import { MoviesRepository } from '#/modules/movies/movies.repository.js';
import { MoviesService } from '#/modules/movies/movies.service.js';
import { ShowtimeUsageReader } from '#/modules/showtimes/showtime-usage.reader.js';
import { useCatalogApp } from './support/catalog-app.js';

const test = useCatalogApp(MoviesModule);
const { db } = test;
const actor = { actorId: randomUUID() };
const failingAudit = {
  record: () => Promise.reject(new Error('audit unavailable')),
} as unknown as AuditWriter;
let movies: MoviesService;
let versions: MovieVersionsService;

beforeEach(() => {
  const shared = [
    test.database,
    new MoviesRepository(),
    new MovieVersionsRepository(),
    new ShowtimeUsageReader(),
    failingAudit,
  ] as const;
  movies = new MoviesService(...shared);
  versions = new MovieVersionsService(...shared);
});

const complete = {
  title: 'Dune',
  slug: 'dune',
  duration_minutes: 155,
  release_date: '2026-12-18',
  age_rating: 'T13',
  poster_url: 'https://img.example/dune.jpg',
};
const version = { dimension: '2D', experience: 'STANDARD', audio_language_code: 'en' };

describe('when the audit log cannot be written', () => {
  it('rolls back movie writes, genres included', async () => {
    const id = randomUUID();
    await db('movies').insert({ id, title: 'Dune', slug: 'dune', genres: ['Action', 'Sci-Fi'] });

    await expect(movies.update(id, { genres: ['Drama'], title: 'Changed' }, actor)).rejects.toThrow(
      'audit unavailable',
    );
    await expect(
      movies.create({ title: 'New', slug: 'new', genres: ['War'] }, actor),
    ).rejects.toThrow('audit unavailable');
    await expect(movies.delete(id, actor)).rejects.toThrow('audit unavailable');

    expect(await db('movies').count()).toBe(1);
    expect(await db('movies').where({ id }).first()).toMatchObject({
      title: 'Dune',
      genres: ['Action', 'Sci-Fi'],
    });
  });

  it('keeps the status on publish and archive', async () => {
    const id = randomUUID();
    await db('movies').insert({ id, ...complete });
    await db('movie_versions').insert({ ...version, movie_id: id });

    await expect(movies.publish(id, actor)).rejects.toThrow('audit unavailable');
    expect(await db('movies').where({ id }).first()).toMatchObject({ status: 'draft' });

    await db('movies').where({ id }).update({ status: 'published' });
    await expect(movies.archive(id, actor)).rejects.toThrow('audit unavailable');
    expect(await db('movies').where({ id }).first()).toMatchObject({ status: 'published' });
  });

  it('rolls back every version write', async () => {
    const movieId = randomUUID();
    const id = randomUUID();
    await db('movies').insert({ id: movieId, title: 'Dune', slug: 'dune' });
    await db('movie_versions').insert({ ...version, id, movie_id: movieId });

    const input = { dimension: '3D', experience: 'IMAX', audioLanguageCode: 'vi' } as const;
    await expect(versions.create(movieId, input, actor)).rejects.toThrow('audit unavailable');
    await expect(versions.update(id, { status: 'inactive' }, actor)).rejects.toThrow(
      'audit unavailable',
    );
    await expect(versions.delete(id, actor)).rejects.toThrow('audit unavailable');
    expect(await db('movie_versions').count()).toBe(1);
    expect(await db('movie_versions').where({ id }).first()).toMatchObject({ status: 'active' });
  });
});

describe('CatalogMoviesService', () => {
  it('moves a movie to now showing at midnight in Vietnam, not UTC', async () => {
    await db('movies').insert({ ...complete, status: 'published' });
    const at = (iso: string) =>
      new CatalogMoviesService(test.database, new CatalogMoviesRepository(), () => new Date(iso));
    const nowShowing = async (service: CatalogMoviesService) =>
      (await service.list({ page: 1, limit: 20, status: 'now_showing', sort: [] })).items.map(
        (movie) => movie.slug,
      );

    const before = at('2026-12-17T16:59:59Z');
    expect(await nowShowing(before)).toEqual([]);
    expect((await before.get('dune')).today).toBe('2026-12-17');

    const after = at('2026-12-17T17:00:00Z');
    expect(await nowShowing(after)).toEqual(['dune']);
    expect((await after.get('dune')).today).toBe('2026-12-18');
  });
});
