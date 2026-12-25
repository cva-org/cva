import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ConcessionsModule } from '#/modules/concessions/concessions.module.js';
import { cinemaRow } from '../movies/support/catalog.js';
import { useCatalogApp } from '../movies/support/catalog-app.js';

const { db, app, bearer, adminBearer } = useCatalogApp(ConcessionsModule);
const cinema = cinemaRow();
const concessionId = randomUUID();
const path = `/api/v1/admin/cinemas/${cinema.id}/concessions`;
let admin: string;

beforeEach(async () => {
  admin = await adminBearer();
  await db('cinemas').insert(cinema);
  await db('concessions').insert({ id: concessionId, code: 'POP', name: 'Popcorn', price: 50_000 });
});

const put = (body: object, token = admin) =>
  request(app).put(`${path}/${concessionId}`).set('authorization', token).send(body);

describe('cinema concession offerings', () => {
  it('inherits the catalog price with null and keeps 0 as a real price', async () => {
    const inherited = await put({ active: true, priceOverride: null }).expect(200);
    expect(inherited.body.data).toMatchObject({ priceOverride: null, effectivePrice: 50_000 });
    const free = await put({ active: true, priceOverride: 0 }).expect(200);
    expect(free.body.data).toMatchObject({ priceOverride: 0, effectivePrice: 0 });

    const list = await request(app).get(path).set('authorization', admin).expect(200);
    expect(list.body).toMatchObject({
      data: [{ concessionId, code: 'POP', effectivePrice: 0 }],
      meta: { total: 1 },
    });
  });

  it('needs both fields', async () => {
    await put({ active: true }).expect(400);
    await put({ priceOverride: null }).expect(400);
  });

  it('hides other cinemas from staff and refuses their writes', async () => {
    await put({ active: true, priceOverride: null }).expect(200);
    const own = await bearer('staff', cinema.id);
    const other = await bearer('staff', randomUUID());
    const read = (token: string) =>
      request(app).get(`${path}/${concessionId}`).set('authorization', token);
    await read(own).expect(200);
    expect((await read(other).expect(404)).body.code).toBe('CONCESSION.NOT_FOUND');
    await put({ active: false, priceOverride: null }, own).expect(403);
  });

  it('refuses a closed cinema and removes only the offering', async () => {
    await put({ active: true, priceOverride: null }).expect(200);
    const remove = () => request(app).delete(`${path}/${concessionId}`).set('authorization', admin);
    await db('cinemas').where({ id: cinema.id }).update({ status: 'closed' });
    expect((await remove().expect(422)).body.code).toBe('CONCESSION.CINEMA_CLOSED');
    await db('cinemas').where({ id: cinema.id }).update({ status: 'active' });
    await remove().expect(204);
    await remove().expect(404);
    expect(await db('concessions').count()).toBe(1);
  });
});
