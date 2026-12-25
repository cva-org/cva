import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { databaseNow } from '#/database/clock.js';
import { BatchAuditWriter } from '#/modules/audit-logs/ports/batch-audit-writer.js';
import { ShowtimeBookings } from '#/modules/showtimes/ports/showtime-bookings.js';
import { ShowtimeCancellationService } from '#/modules/showtimes/showtime-cancellation.service.js';
import { createCatalogFixture } from './support/catalog.js';
import { useScheduleApp } from './support/schedule-app.js';

const ctx = useScheduleApp();
const { db } = ctx;
const operator = {
  auth: { userId: randomUUID(), sessionId: randomUUID(), role: 'admin' as const },
  actor: { actorId: randomUUID() },
};
const input = { reason: 'Power cut', note: null };
const START = new Date('2099-01-10T12:00:00Z');
const BEFORE_START = new Date(START.getTime() - 1000);
let id: string;
let service: ShowtimeCancellationService;

beforeEach(async () => {
  service = ctx.get(ShowtimeCancellationService);
  service.clock = () => BEFORE_START;
  vi.spyOn(ctx.get(BatchAuditWriter), 'recordMany').mockResolvedValue(undefined);
  const catalog = await createCatalogFixture(db);
  id = randomUUID();
  await db('showtimes').insert({
    ...catalog.screening,
    id,
    start_at: START,
    end_at: '2099-01-10T13:30:00Z',
    blocked_until: '2099-01-10T13:45:00Z',
    sales_open_at: '2099-01-01T00:00:00Z',
    sales_close_at: '2099-01-10T12:15:00Z',
    status: 'published',
    published_at: new Date(),
  });
});

afterEach(() => {
  service.clock = databaseNow;
  vi.restoreAllMocks();
});

const status = async () => (await db('showtimes').where({ id }).first())?.status;

it('refuses once the screening has started, to the second', async () => {
  service.clock = () => START;
  await expect(service.cancel(id, input, operator)).rejects.toMatchObject({
    code: 'SHOWTIME.ALREADY_STARTED',
  });
  expect(await status()).toBe('published');
  service.clock = () => BEFORE_START;
  await service.cancel(id, input, operator);
  expect(await status()).toBe('cancelled');
});

it('refuses while the booking port reports holds or orders, under the row lock', async () => {
  const unlockedRows: number[] = [];
  let claims = { activeHolds: 0, activeOrders: 0 };
  vi.spyOn(ctx.get(ShowtimeBookings), 'claimsMany').mockImplementation(async (_tx, ids) => {
    // Another connection skips the row only if the cancellation already holds its lock.
    const { rows } = await ctx.pool.query(
      'SELECT 1 FROM api.showtimes WHERE id = $1 FOR UPDATE SKIP LOCKED',
      [ids[0]],
    );
    unlockedRows.push(rows.length);
    return new Map([[ids[0]!, claims]]);
  });
  for (const [activeHolds, activeOrders] of [
    [1, 0],
    [0, 2],
  ] as const) {
    claims = { activeHolds, activeOrders };
    await expect(service.cancel(id, input, operator)).rejects.toMatchObject({
      code: 'SHOWTIME.HAS_BOOKINGS',
    });
  }
  expect(await status()).toBe('published');

  claims = { activeHolds: 0, activeOrders: 0 };
  await service.cancel(id, input, operator);
  expect(unlockedRows).toEqual([0, 0, 0]);
  expect(await status()).toBe('cancelled');
});

it('rolls the cancellation back when the audit log cannot be written', async () => {
  vi.spyOn(ctx.get(BatchAuditWriter), 'recordMany').mockRejectedValue(
    new Error('audit unavailable'),
  );
  await expect(service.cancel(id, input, operator)).rejects.toThrow('audit unavailable');
  expect(await db('showtimes').where({ id }).first()).toMatchObject({
    status: 'published',
    cancel_reason: null,
    cancelled_at: null,
  });
});

it('reads the clock again after the commit for presentation', async () => {
  const afterCommit = new Date(START.getTime() + 1000);
  vi.spyOn(ctx.get(BatchAuditWriter), 'recordMany').mockImplementation(async () => {
    service.clock = () => afterCommit;
  });
  const result = await service.cancel(id, input, operator);
  expect(result.show.cancelledAt).toEqual(result.show.updatedAt);
  expect(result.show.cancelledAt!.getTime()).toBeLessThan(START.getTime());
  expect(result.now).toEqual(afterCommit);
});
