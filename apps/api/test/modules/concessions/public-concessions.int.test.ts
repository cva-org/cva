import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { CinemasModule } from '#/modules/cinemas/cinemas.module.js';
import { cinemaRow } from '../movies/support/catalog.js';
import { useCatalogApp } from '../movies/support/catalog-app.js';

const { db, app } = useCatalogApp(CinemasModule);
const cinema = cinemaRow();
const list = (query: object = {}) =>
  request(app).get(`/api/v1/catalog/cinemas/${cinema.id}/concessions`).query(query);

async function offer(code: string, type: string, price: number, override: number | null = null) {
  const id = randomUUID();
  await db('concessions').insert({ id, code, name: code, price, type });
  await db('cinema_concessions').insert({
    cinema_id: cinema.id,
    concession_id: id,
    price_override: override,
  });
  return id;
}

beforeEach(async () => {
  await db('cinemas').insert(cinema);
});

describe('GET /catalog/cinemas/:id/concessions', () => {
  it('filters by type and exposes the effective price without signing in', async () => {
    const drink = await offer('COLA', 'drink', 30_000, 0);
    await offer('CORN', 'food', 45_000);

    expect((await list().expect(200)).body.data).toHaveLength(2);
    const drinks = await list({ type: 'drink', limit: 1 }).expect(200);
    expect(drinks.body.meta).toMatchObject({ total: 1 });
    expect(drinks.body.data).toMatchObject([{ id: drink, type: 'drink', effectivePrice: 0 }]);
    expect((await list({ type: 'food' }).expect(200)).body.data).toMatchObject([
      { effectivePrice: 45_000 },
    ]);
    expect((await list({ type: 'combo' }).expect(200)).body.data).toEqual([]);
    expect((await list({ type: 'other' }).expect(400)).body.code).toBe('VALIDATION');
  });

  it('hides inactive products and inactive offerings', async () => {
    const shown = await offer('SHOWN', 'food', 1000);
    const product = await offer('PRODUCT', 'food', 1000);
    const offering = await offer('OFFERING', 'food', 1000);
    await db('concessions').where({ id: product }).update({ status: 'inactive' });
    await db('cinema_concessions').where({ concession_id: offering }).update({ active: false });

    const res = await list().expect(200);
    expect(res.body.data.map((item: { id: string }) => item.id)).toEqual([shown]);
    expect(res.body.meta).toMatchObject({ total: 1 });
  });

  it('pages without repeating or losing a product', async () => {
    const ids = [
      await offer('A', 'food', 1000),
      await offer('B', 'food', 2000),
      await offer('C', 'food', 3000),
    ];
    const first = await list({ limit: 2, page: 1 }).expect(200);
    const second = await list({ limit: 2, page: 2 }).expect(200);
    expect(first.body.meta).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(first.body.data).toHaveLength(2);
    expect(second.body.data).toHaveLength(1);
    const seen = [...first.body.data, ...second.body.data].map((item: { id: string }) => item.id);
    expect(seen.sort()).toEqual(ids.sort());
  });
});
