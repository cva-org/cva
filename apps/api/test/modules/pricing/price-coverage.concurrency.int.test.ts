import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditWriter } from '#/modules/audit-logs/ports/audit-writer.js';
import { BatchAuditWriter } from '#/modules/audit-logs/ports/batch-audit-writer.js';
import { PriceListsRepository } from '#/modules/pricing/price-lists.repository.js';
import { PriceListsService } from '#/modules/pricing/price-lists.service.js';
import { calculateSeatPrice } from '#/modules/pricing/pricing.policy.js';
import { ShowtimesService } from '#/modules/showtimes/showtimes.service.js';
import { createCatalogFixture, seat } from '../showtimes/support/catalog.js';
import { useScheduleApp } from '../showtimes/support/schedule-app.js';

const ctx = useScheduleApp();
const { db } = ctx;
const actor = { actorId: randomUUID() };
const admin = { userId: randomUUID(), sessionId: randomUUID(), role: 'admin' as const };
const SHOW_DATE = '2099-01-10';

/** Holds each transaction open before commit. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 300));

let priceLists: PriceListsService;
let showtimes: ShowtimesService;
let catalog: Awaited<ReturnType<typeof createCatalogFixture>>;
let screeningId: string;

afterEach(() => vi.restoreAllMocks());

beforeEach(async () => {
  priceLists = ctx.get(PriceListsService);
  showtimes = ctx.get(ShowtimesService);
  vi.spyOn(ctx.get(AuditWriter), 'record').mockImplementation(pause);
  vi.spyOn(ctx.get(BatchAuditWriter), 'recordMany').mockImplementation(pause);
  catalog = await createCatalogFixture(db);
  await db('rooms').update({ status: 'active' });
  await db('seats').insert(seat(catalog.layoutId));
  await db('movies').update({
    status: 'published',
    duration_minutes: 90,
    release_date: '2026-01-01',
    poster_url: 'https://example.com/a',
    age_rating: 'P',
  });
  screeningId = randomUUID();
  await db('showtimes').insert({
    ...catalog.screening,
    id: screeningId,
    start_at: '2099-01-10T19:00:00+07:00',
    end_at: '2099-01-10T20:30:00+07:00',
    blocked_until: '2099-01-10T20:45:00+07:00',
    sales_close_at: '2099-01-10T19:15:00+07:00',
  });
});

async function priceList(cinemaId: string | null) {
  const id = randomUUID();
  await db('price_lists').insert({
    id,
    name: 'List',
    cinema_id: cinemaId,
    valid_from: '2099-01-01',
  });
  await db('seat_prices').insert({ price_list_id: id, seat_type_code: 'COUPLE', amount: 150000 });
  return id;
}

async function publishDirectly() {
  await db('showtimes')
    .where({ id: screeningId })
    .update({ status: 'published', published_at: new Date(), sales_open_at: '2026-01-01' });
}

/** The invariant under test: a published screening on sale always has a base price. */
async function assertPricedWhenPublished() {
  const show = await db('showtimes').where({ id: screeningId }).first();
  if (show?.status !== 'published') return;
  const lists = await ctx.database.transaction((tx) =>
    ctx.get(PriceListsRepository).findEffective(tx, catalog.cinemaId, SHOW_DATE),
  );
  const price = calculateSeatPrice(
    { cinemaId: catalog.cinemaId, showDate: SHOW_DATE, dimension: '2D', experience: 'STANDARD' },
    { code: 'COUPLE', maxOccupancy: 2 },
    lists,
  );
  expect(price).not.toBeNull();
}

const outcome = (results: PromiseSettledResult<unknown>[]) =>
  results.map((r) =>
    r.status === 'fulfilled' ? 'ok' : ((r.reason as { code?: string }).code ?? String(r.reason)),
  );

describe('price coverage under concurrency', () => {
  it('lets only one of two deletes remove the last fallback price', async () => {
    await publishDirectly();
    const chain = await priceList(null);
    const local = await priceList(catalog.cinemaId);

    const results = await Promise.allSettled([
      priceLists.delete(chain, actor),
      priceLists.delete(local, actor),
    ]);
    expect(outcome(results).sort()).toEqual(['PRICE_LIST.IN_USE', 'ok']);
    expect(await db('seat_prices')).toHaveLength(1);
    await assertPricedWhenPublished();
  });

  it('lets only one of two patches clear the last fallback price', async () => {
    await publishDirectly();
    const chain = await priceList(null);
    const local = await priceList(catalog.cinemaId);

    const results = await Promise.allSettled([
      priceLists.update(chain, { seatPrices: [] }, actor),
      priceLists.update(local, { active: false }, actor),
    ]);
    expect(outcome(results).sort()).toEqual(['PRICE_LIST.IN_USE', 'ok']);
    await assertPricedWhenPublished();
  });

  it.each(['publish first', 'delete first'])(
    'never leaves a published screening without a price when publish races a delete (%s)',
    async (order) => {
      const chain = await priceList(null);
      const publish = () => showtimes.publish(screeningId, { auth: admin, actor });
      const remove = () => priceLists.delete(chain, actor);
      const [first, second] = order === 'publish first' ? [publish, remove] : [remove, publish];

      const running = first();
      await new Promise((resolve) => setTimeout(resolve, 50));
      const results = await Promise.allSettled([running, second()]);

      const codes = outcome(results);
      expect(codes.filter((c) => c === 'ok')).toHaveLength(1);
      expect(codes).toContain(
        order === 'publish first' ? 'PRICE_LIST.IN_USE' : 'SHOWTIME.MISSING_PRICE',
      );
      await assertPricedWhenPublished();
    },
  );
});
