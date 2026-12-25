import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import { Client, Pool } from 'pg';
import type { Contract } from '../contract.js';
import contractJson from '../contract.json' with { type: 'json' };

const server =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5442/cinema_nest_test';

const name = `cinema_baseline_${randomUUID().replaceAll('-', '')}`;
const urlOf = (database: string) =>
  Object.assign(new URL(server), { pathname: `/${database}` }).href;
const root = fileURLToPath(new URL('..', import.meta.url));
const contract = contractFromJson<Contract>(contractJson);

const pool = new Pool({ connectionString: urlOf(name) });
const db = postgres({ contract, pg: pool });

async function admin(sql: string) {
  const client = new Client({ connectionString: urlOf('postgres') });
  await client.connect();
  await client.query(sql).finally(() => client.end());
}

const prisma = (...args: string[]) =>
  execFileSync(`${root}/node_modules/.bin/prisma`, [...args, '--db', urlOf(name)], {
    cwd: root,
    stdio: 'pipe',
    env: { ...process.env, DO_NOT_TRACK: '1' },
  });

const ids = {
  cinema: randomUUID(),
  room: randomUUID(),
  layout: randomUUID(),
  movie: randomUUID(),
  version: randomUUID(),
};
const at = (minutes: number) => new Date(Date.UTC(2027, 0, 1, 20) + minutes * 60_000);

const showtime = (start: number) => ({
  cinemaId: ids.cinema,
  roomId: ids.room,
  layoutId: ids.layout,
  movieId: ids.movie,
  movieVersionId: ids.version,
  startAt: at(start),
  durationMinutes: 100,
  prerollMinutes: 10,
  endAt: at(start + 110),
  blockedUntil: at(start + 125),
  salesCloseAt: at(start + 15),
});

const violates = (sqlState: string, constraint: string) => (error: unknown) => {
  const found = error as { kind?: string; sqlState?: string; constraint?: string };
  assert.deepEqual(
    { kind: found.kind, sqlState: found.sqlState, constraint: found.constraint },
    { kind: 'sql_query', sqlState, constraint },
  );
  return true;
};

before(async () => {
  await admin(`CREATE DATABASE ${name}`);
  prisma('db', 'migrate', '--no-advance-ref');
  await pool.query(
    `INSERT INTO api.cinemas (id, name, slug, street_address, ward, province)
     VALUES ('${ids.cinema}', 'A', 'a', 'S', 'W', 'P');
     INSERT INTO api.rooms (id, cinema_id, code, name) VALUES ('${ids.room}', '${ids.cinema}', 'A', 'A');
     INSERT INTO api.room_layouts (id, room_id, version, grid_rows, grid_cols)
     VALUES ('${ids.layout}', '${ids.room}', 1, 5, 5);
     INSERT INTO api.movies (id, title, slug) VALUES ('${ids.movie}', 'M', 'm');
     INSERT INTO api.movie_versions (id, movie_id, dimension, experience, audio_language_code)
     VALUES ('${ids.version}', '${ids.movie}', '2D', 'STANDARD', 'vi')`,
  );
});

after(async () => {
  await db.close();
  await pool.end();
  await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
});

test('the database matches the combined contract', () => {
  prisma('db', 'verify');
});

test('an overlapping showtime fails on showtimes_room_overlap, a later one does not', async () => {
  const first = await db.orm.api.Showtime.create(showtime(0));
  // 20:00 UTC is 03:00 in Vietnam, which still belongs to the cinema day before.
  assert.equal(first.showDate, '2027-01-01');
  await assert.rejects(
    async () => db.orm.api.Showtime.create(showtime(60)),
    violates('23P01', 'showtimes_room_overlap'),
  );
  await db.orm.api.Showtime.create(showtime(125));
});

test('active price lists of the chain, and of one cinema, cannot overlap', async () => {
  const list = (cinemaId: string | null, validFrom: string) =>
    db.orm.api.PriceList.create({ name: 'P', cinemaId, validFrom });
  await list(null, '2027-01-01');
  await list(ids.cinema, '2027-01-01');
  await assert.rejects(
    async () => list(null, '2027-02-01'),
    violates('23P01', 'price_lists_global_overlap'),
  );
  await assert.rejects(
    async () => list(ids.cinema, '2027-02-01'),
    violates('23P01', 'price_lists_cinema_overlap'),
  );
});

test('unique violations expose the constraint or index name', async () => {
  await assert.rejects(
    async () =>
      db.orm.api.Cinema.create({
        name: 'B',
        slug: 'a',
        streetAddress: 'S',
        ward: 'W',
        province: 'P',
      }),
    violates('23505', 'cinemas_slug_key'),
  );
  await assert.rejects(
    async () => db.orm.api.Room.create({ cinemaId: ids.cinema, code: 'A', name: 'B' }),
    violates('23505', 'rooms_open_code_idx'),
  );
  // NULLS NOT DISTINCT: two versions without subtitles are the same version.
  await assert.rejects(
    async () =>
      db.orm.api.MovieVersion.create({
        movieId: ids.movie,
        dimension: '2D',
        experience: 'STANDARD',
        audioLanguageCode: 'vi',
      }),
    violates('23505', 'movie_versions_movie_id_dimension_experience_audio_language_key'),
  );
});

test('forUpdate with skipLocked leaves out rows another transaction holds', async () => {
  for (const key of ['1', '2'])
    await db.orm.notification.OutboxMessage.create({
      type: 'test',
      recipient: 'a@b.c',
      payload: {},
      idempotencyKey: key,
    });
  await db.transaction(async (one) => {
    const claimed = await one.orm.notification.OutboxMessage.where({ status: 'pending' })
      .orderBy((row) => row.idempotencyKey.asc())
      .forUpdate({ skipLocked: true })
      .first();
    assert.equal(claimed?.idempotencyKey, '1');
    await db.transaction(async (two) => {
      const rest = await two.orm.notification.OutboxMessage.where({ status: 'pending' })
        .forUpdate({ skipLocked: true })
        .all();
      assert.deepEqual(
        rest.map((row) => row.idempotencyKey),
        ['2'],
      );
    });
  });
});

test('the base seat types exist', async () => {
  const types = await db.orm.api.SeatType.orderBy((row) => row.code.asc()).all();
  assert.deepEqual(
    types.map((row) => row.code),
    ['COUPLE', 'STANDARD', 'VIP'],
  );
});
