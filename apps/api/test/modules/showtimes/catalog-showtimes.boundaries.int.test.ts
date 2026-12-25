import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { databaseNow } from '#/database/clock.js';
import { OrderSeatClaims } from '#/modules/cinemas/ports/order-seat-claims.js';
import { SeatsService } from '#/modules/cinemas/seats/seats.service.js';
import { CatalogShowtimesService } from '#/modules/showtimes/catalog-showtimes.service.js';
import { createCatalogFixture, publishable, seat } from './support/catalog.js';
import { useScheduleApp } from './support/schedule-app.js';

const ctx = useScheduleApp();
const { db, app } = ctx;
const path = '/api/v1/catalog/showtimes';
const OPEN = new Date('2099-01-09T00:00:00Z');
const START = new Date('2099-01-10T12:00:00Z');
const CLOSE = new Date('2099-01-10T12:15:00Z');
const before = (instant: Date) => new Date(instant.getTime() - 1);
let id: string;
let layoutId: string;

const setClock = (now: Date) => {
  ctx.get(CatalogShowtimesService).clock = () => now;
  ctx.get(SeatsService).clock = () => now;
};

beforeEach(async () => {
  const catalog = await createCatalogFixture(db);
  layoutId = catalog.layoutId;
  await db('rooms').update({ status: 'active' });
  await db('movies').update(publishable);
  await db('seats').insert(seat(layoutId));
  id = randomUUID();
  await db('showtimes').insert({
    ...catalog.screening,
    id,
    start_at: START,
    end_at: '2099-01-10T13:30:00Z',
    blocked_until: '2099-01-10T13:45:00Z',
    sales_open_at: OPEN,
    sales_close_at: CLOSE,
    status: 'published',
    published_at: new Date(),
  });
});

afterEach(() => {
  ctx.get(CatalogShowtimesService).clock = databaseNow;
  ctx.get(SeatsService).clock = databaseNow;
  vi.restoreAllMocks();
});

it.each([
  ['just before sales open', before(OPEN), false],
  ['when sales open', OPEN, true],
  ['when the screening starts', START, true],
  ['just before sales close', before(CLOSE), true],
])('shows the screening %s', async (_name, now, isOnSale) => {
  setClock(now);
  const { body } = await request(app).get(`${path}/${id}`).expect(200);
  expect(body.data).toMatchObject({ id, isOnSale });
  await request(app).get(`${path}/${id}/seats`).expect(200);
});

it('hides the screening and its seats at the instant sales close', async () => {
  setClock(CLOSE);
  await request(app).get(`${path}/${id}`).expect(404);
  const seats = await request(app).get(`${path}/${id}/seats`).expect(404);
  expect(seats.body.code).toBe('SEAT.SHOWTIME_NOT_FOUND');
});

it('maps held and sold claims onto the seat map and keeps inactive seats unavailable', async () => {
  await db('seats').delete();
  const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as const;
  await db('seats').insert(
    ids.map((seatId, index) => ({
      ...seat(layoutId),
      id: seatId,
      x: index * 2,
      column_number: index + 1,
      status: index === 3 ? 'inactive' : 'active',
    })),
  );
  setClock(START);
  const claims = vi.spyOn(ctx.get(OrderSeatClaims), 'byShowtimeSeats').mockResolvedValue(
    new Map([
      [ids[1], 'held'],
      [ids[2], 'sold'],
    ]),
  );
  const { body } = await request(app).get(`${path}/${id}/seats`).expect(200);
  const seats = body.data.seats as { id: string; availability: string }[];
  expect(new Map(seats.map((item) => [item.id, item.availability]))).toEqual(
    new Map([
      [ids[0], 'available'],
      [ids[1], 'held'],
      [ids[2], 'sold'],
      [ids[3], 'unavailable'],
    ]),
  );
  expect(body.data.capacity).toBe(8);
  const [, showtimeId, seatIds, now] = claims.mock.calls[0]!;
  expect(showtimeId).toBe(id);
  expect([...seatIds].sort()).toEqual([...ids].sort());
  expect(now).toEqual(START);
});
