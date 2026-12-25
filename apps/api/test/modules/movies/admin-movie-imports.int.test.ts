import { Module } from '@nestjs/common';
import axios from 'axios';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AdminMovieImportsController } from '#/modules/movies/admin-movie-imports.controller.js';
import { MoviesModule } from '#/modules/movies/movies.module.js';
import { MovieImportsService } from '#/modules/movies/tmdb/movie-imports.service.js';
import { TmdbClient } from '#/modules/movies/tmdb/tmdb.client.js';
import { useCatalogApp } from './support/catalog-app.js';

const TOKEN = 'route-test-tmdb-token';
const http = axios.create({ timeout: 300, headers: { Authorization: `Bearer ${TOKEN}` } });

/** The import routes with a client that calls the fake TMDB server below. */
@Module({
  controllers: [AdminMovieImportsController],
  providers: [
    MovieImportsService,
    {
      provide: TmdbClient,
      useValue: new TmdbClient({ accessToken: TOKEN, timeoutMs: 300 }, http),
    },
  ],
})
class FakeTmdbImportsModule {}

const { db, app, bearer, adminBearer } = useCatalogApp(FakeTmdbImportsModule);
const unconfigured = useCatalogApp(MoviesModule);
const search = '/api/v1/admin/movie-imports/tmdb';

const dune = {
  id: 438631,
  title: 'Dune',
  original_title: 'Dune',
  overview: 'Paul Atreides travels to Arrakis.',
  runtime: 155,
  release_date: '2021-09-15',
  poster_path: '/poster.jpg',
  backdrop_path: null,
  genres: [{ id: 878, name: 'Science Fiction' }],
  credits: { cast: [{ name: 'Timothée Chalamet', order: 0 }], crew: [] },
  videos: { results: [] },
};

type Reply = { status: number; body: unknown } | 'hang';
let tmdb: Server;
let reply: Reply;
let calls: { url: URL; authorization: string | undefined }[];
let token: string;

beforeAll(async () => {
  tmdb = createServer((req, res) => {
    calls.push({
      url: new URL(req.url ?? '/', 'http://tmdb.test'),
      authorization: req.headers.authorization,
    });
    if (reply === 'hang') return;
    res.writeHead(reply.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => tmdb.listen(0, '127.0.0.1', resolve));
  http.defaults.baseURL = `http://127.0.0.1:${(tmdb.address() as AddressInfo).port}`;
});

afterAll(async () => {
  tmdb.closeAllConnections();
  await new Promise((resolve) => tmdb.close(resolve));
});

beforeEach(async () => {
  calls = [];
  reply = { status: 200, body: dune };
  token = await adminBearer();
});

const get = (path: string) => request(app).get(path).set('authorization', token);
const rowCounts = () =>
  Promise.all([db('movies').count(), db('movie_versions').count(), db('audit_logs').count()]);

describe('access', () => {
  it('requires a signed-in admin with movies:manage', async () => {
    await request(app).get(`${search}?q=dune`).expect(401);
    for (const role of ['customer', 'staff', 'manager'] as const) {
      const res = await request(app)
        .get(`${search}/1`)
        .set('authorization', await bearer(role, role === 'customer' ? undefined : randomUUID()))
        .expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
    expect(calls).toEqual([]);
  });
});

describe('GET /admin/movie-imports/tmdb', () => {
  it('returns a page of TMDB results without writing to the database', async () => {
    const before = await rowCounts();
    reply = {
      status: 200,
      body: {
        page: 2,
        total_results: 21,
        results: [{ id: 1, title: 'Dune', release_date: '', poster_path: '/a.jpg' }],
      },
    };

    const res = await get(`${search}?q=%20dune%20&page=2`).expect(200);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.authorization).toBe(`Bearer ${TOKEN}`);
    expect(calls[0]?.url.pathname).toBe('/search/movie');
    expect(Object.fromEntries(calls[0]?.url.searchParams ?? [])).toEqual({
      query: 'dune',
      page: '2',
      language: 'vi-VN',
      include_adult: 'false',
    });
    expect(res.body.data).toEqual([
      {
        tmdbId: 1,
        title: 'Dune',
        originalTitle: null,
        releaseDate: null,
        posterUrl: 'https://image.tmdb.org/t/p/w500/a.jpg',
      },
    ]);
    expect(res.body.meta).toMatchObject({ page: 2, limit: 20, total: 21, totalPages: 2 });
    expect(await rowCounts()).toEqual(before);
  });

  it.each([
    ['', 'q'],
    ['?q=%20%20', 'q'],
    [`?q=${'x'.repeat(101)}`, 'q'],
    ['?q=dune&page=0', 'page'],
    ['?q=dune&page=501', 'page'],
    ['?q=dune&language=fr-FR', 'language'],
  ])('rejects %s with 400 before calling TMDB', async (query, field) => {
    const res = await get(search + query).expect(400);
    expect(res.body.code).toBe('VALIDATION');
    expect(res.body.errors).toEqual([expect.objectContaining({ field })]);
    expect(calls).toEqual([]);
  });

  it('answers 503 MOVIE_IMPORT.NOT_CONFIGURED when no token is set', async () => {
    const res = await request(unconfigured.app)
      .get(`${search}?q=dune`)
      .set('authorization', await unconfigured.bearer('admin'))
      .expect(503);
    expect(res.body.code).toBe('MOVIE_IMPORT.NOT_CONFIGURED');
  });
});

describe('GET /admin/movie-imports/tmdb/:tmdbId', () => {
  it('returns form values without writing to the database', async () => {
    const before = await rowCounts();

    const res = await get(`${search}/438631?language=en-US`).expect(200);

    expect(calls[0]?.url.pathname).toBe('/movie/438631');
    expect(calls[0]?.url.searchParams.get('language')).toBe('en-US');
    expect(res.body.data).toMatchObject({
      tmdbId: 438631,
      title: 'Dune',
      durationMinutes: 155,
      genres: ['Sci-Fi'],
      unmatchedGenres: [],
      castNames: ['Timothée Chalamet'],
      backdropUrl: null,
    });
    expect(res.body.data).not.toHaveProperty('ageRating');
    expect(await rowCounts()).toEqual(before);
  });

  it.each(['0', 'abc', '1.5', '2147483648'])('rejects tmdbId %s with 400', async (id) => {
    const res = await get(`${search}/${id}`).expect(400);
    expect(res.body.code).toBe('VALIDATION');
    expect(calls).toEqual([]);
  });

  it.each<[string, Reply, string, number]>([
    ['404', { status: 404, body: {} }, 'MOVIE_IMPORT.NOT_FOUND', 404],
    ['429', { status: 429, body: {} }, 'MOVIE_IMPORT.UNAVAILABLE', 503],
    ['401', { status: 401, body: {} }, 'MOVIE_IMPORT.BAD_GATEWAY', 502],
    ['500', { status: 500, body: {} }, 'MOVIE_IMPORT.BAD_GATEWAY', 502],
    ['another shape', { status: 200, body: { id: 'x' } }, 'MOVIE_IMPORT.BAD_GATEWAY', 502],
    ['no answer', 'hang', 'MOVIE_IMPORT.TIMEOUT', 504],
  ])('maps TMDB %s to the error envelope', async (_name, upstream, code, status) => {
    reply = upstream;
    const res = await get(`${search}/1`).expect(status);
    expect(res.body).toMatchObject({ success: false, code });
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);
  });
});

describe('rate limit', () => {
  it('limits each admin to 60 TMDB lookups a minute across both routes', async () => {
    for (let i = 0; i < 60; i++) await get(`${search}/1`).expect(200);
    const res = await get(`${search}?q=dune`).expect(429);
    expect(res.body.code).toBe('TOO_MANY_REQUESTS');
    expect(calls).toHaveLength(60);

    token = await adminBearer();
    await get(`${search}/1`).expect(200);
  });
});
