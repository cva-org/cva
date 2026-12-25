import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { ShowtimeUsageReader } from '#/modules/showtimes/showtime-usage.reader.js';
import { createCatalogFixture } from './support/catalog.js';
import { useScheduleApp } from './support/schedule-app.js';

const ctx = useScheduleApp();
const { db } = ctx;
const usage = new ShowtimeUsageReader();
const MINUTE = 60_000;

const times = (startsInMinutes: number) => {
  const start = new Date(Date.now() + startsInMinutes * MINUTE);
  const end = new Date(start.getTime() + 90 * MINUTE);
  return { start_at: start, sales_close_at: start, end_at: end, blocked_until: end };
};

it('reads historical, running and future usage for each resource', async () => {
  const { screening, cinemaId, roomId, movieId, versionId } = await createCatalogFixture(db);
  const read = ctx.database.transaction.bind(ctx.database);
  expect(await read((tx) => usage.byMovieIds(tx, []))).toEqual(new Map());
  expect(await read((tx) => usage.byRoomIds(tx, [roomId]))).toEqual(new Map());

  await db('showtimes').insert({
    ...screening,
    ...times(1440),
    status: 'cancelled',
    cancelled_at: new Date(),
    cancel_reason: 'Closed',
  });
  const history = { hasHistory: true, hasRunning: false, hasUpcoming: false };
  expect((await read((tx) => usage.byCinemaIds(tx, [cinemaId]))).get(cinemaId)).toEqual(history);

  const running = { status: 'published', published_at: new Date(), sales_open_at: '2020-01-01' };
  await db('showtimes').insert({ ...screening, ...times(-30), ...running });
  await db('showtimes').insert({ ...screening, ...times(1440) });
  const all = { hasHistory: true, hasRunning: true, hasUpcoming: true };
  expect(await read((tx) => usage.byMovieIds(tx, [movieId, randomUUID()]))).toEqual(
    new Map([[movieId, all]]),
  );
  expect((await read((tx) => usage.byVersionIds(tx, [versionId]))).get(versionId)).toEqual(all);
  expect(await read((tx) => usage.scheduledVersionIds(tx, roomId))).toEqual([versionId]);
  expect(
    await read((tx) => usage.lockActiveShowtimeIdsByLayout(tx, screening.layout_id, new Date())),
  ).toHaveLength(2);
});
