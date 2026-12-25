import { ConcessionsModule } from '#/modules/concessions/concessions.module.js';
import { useCatalogApp } from '../movies/support/catalog-app.js';
import { ConcessionsRepository } from '#/modules/concessions/concessions.repository.js';
import { cinemaRow } from '../movies/support/catalog.js';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';

const catalogApp = useCatalogApp(ConcessionsModule);
const { db, app, bearer, adminBearer, auditActions } = catalogApp;
const available = async (cinemaId: string) =>
  (
    await new ConcessionsRepository().listAvailableByCinema(catalogApp.database.client, cinemaId, {
      page: 1,
      limit: 20,
    })
  ).items;
const path = '/api/v1/admin/concessions';
let adminToken: string;

beforeEach(async () => {
  adminToken = await adminBearer();
});

const create = (body: object, token = adminToken) =>
  request(app).post(path).set('authorization', token).send(body);
const get = (id: string, token = adminToken) =>
  request(app).get(`${path}/${id}`).set('authorization', token);
const patch = (id: string, body: object, token = adminToken) =>
  request(app).patch(`${path}/${id}`).set('authorization', token).send(body);
const remove = (id: string, token = adminToken) =>
  request(app).delete(`${path}/${id}`).set('authorization', token);
const list = (query = '', token = adminToken) =>
  request(app)
    .get(query ? `${path}?${query}` : path)
    .set('authorization', token);

describe('/api/v1/admin/concessions with Postgres', () => {
  it('validates price/imageUrl, normalizes & enforces unique code, strips unwhitelisted fields, and records audit logs', async () => {
    const created = await create({
      code: '  cb-solo  ',
      name: '  Concession Solo  ',
      description: '1 bắp + 1 nước',
      imageUrl: 'https://cdn.example.com/concessions/solo.png',
      price: 79_000,
      cinemaId: randomUUID(),
      priceOverride: 10_000,
    }).expect(201);

    const { id } = (created.body as { data: { id: string } }).data;
    expect(created.body.data).toMatchObject({
      code: 'CB-SOLO',
      name: 'Concession Solo',
      description: '1 bắp + 1 nước',
      imageUrl: 'https://cdn.example.com/concessions/solo.png',
      price: 79_000,
      status: 'active',
    });
    expect(created.body.data).not.toHaveProperty('cinemaId');
    expect(created.body.data).not.toHaveProperty('priceOverride');

    // Duplicate code (case-insensitive after normalization) -> 409 CONCESSION.CODE_TAKEN
    const dup = await create({
      code: 'cb-solo',
      name: 'Duplicate Solo',
      price: 60_000,
    }).expect(409);
    expect(dup.body.code).toBe('CONCESSION.CODE_TAKEN');

    // Invalid price or URL -> 400
    for (const badPrice of [-1, 50_000.5]) {
      await create({ code: 'CB-BAD', name: 'Bad', price: badPrice }).expect(400);
      await patch(id, { price: badPrice }).expect(400);
    }
    for (const badUrl of ['not-a-url', 'ftp://cdn.example.com/x.png']) {
      await create({ code: 'CB-BAD', name: 'Bad', price: 10_000, imageUrl: badUrl }).expect(400);
      await patch(id, { imageUrl: badUrl }).expect(400);
    }

    // PATCH with only unwhitelisted fields -> 400
    await patch(id, { cinemaId: randomUUID(), priceOverride: 0 }).expect(400);

    // PATCH updates allowed fields, clears nullable ones, and strips unwhitelisted fields
    const updated = await patch(id, {
      name: 'Concession Solo Lớn',
      description: null,
      price: 89_000,
      cinemaId: randomUUID(),
    }).expect(200);
    expect(updated.body.data).toMatchObject({
      id,
      code: 'CB-SOLO',
      name: 'Concession Solo Lớn',
      description: null,
      price: 89_000,
    });

    const fetched = await get(id).expect(200);
    expect(fetched.body.data.name).toBe('Concession Solo Lớn');
    expect(await auditActions(id)).toEqual(['concession.create', 'concession.update']);
  });

  it('stops new sales when deactivated while preserving cinema offerings, and blocks deletion while referenced', async () => {
    const created = await create({
      code: 'CB-COUPLE',
      name: 'Concession Couple',
      price: 129_000,
    }).expect(201);
    const { id } = (created.body as { data: { id: string } }).data;

    const cinema = cinemaRow();
    await db('cinemas').insert(cinema);
    await db('cinema_concessions').insert({
      cinema_id: cinema.id,
      concession_id: id,
      active: true,
      price_override: 119_000,
    });

    expect(await available(cinema.id)).toMatchObject([
      { id, code: 'CB-COUPLE', effectivePrice: 119_000 },
    ]);

    // Deactivating catalog concession stops new sales without losing cinema_concessions configuration
    const deactivated = await patch(id, { status: 'inactive' }).expect(200);
    expect(deactivated.body.data.status).toBe('inactive');
    expect(await available(cinema.id)).toEqual([]);
    expect(
      await db('cinema_concessions').where({ cinema_id: cinema.id, concession_id: id }).first(),
    ).toMatchObject({
      active: true,
      price_override: 119_000,
    });

    // Deleting while referenced by cinema_concessions -> 409 CONCESSION.IN_USE (no cascade loss)
    const blocked = await remove(id).expect(409);
    expect(blocked.body.code).toBe('CONCESSION.IN_USE');
    expect(await db('cinema_concessions').where({ concession_id: id }).rows()).toHaveLength(1);

    // Removing cinema_concessions reference allows deletion and records concession.delete
    await db('cinema_concessions').where({ concession_id: id }).delete();
    await remove(id).expect(204);
    await get(id).expect(404);
    expect(await auditActions(id)).toEqual([
      'concession.create',
      'concession.status_change',
      'concession.delete',
    ]);
  });

  it('supports filtering (q, status), sorting, paging, and enforces admin vs staff/manager/customer permissions', async () => {
    await create({ code: 'CB-100', name: 'Concession 100% Bắp', price: 60_000 }).expect(201);
    const second = await create({
      code: 'CB-VIP',
      name: 'Concession VIP',
      price: 150_000,
      status: 'inactive',
    }).expect(201);
    await create({ code: 'CB-FAMILY', name: 'Concession Gia Đình', price: 199_000 }).expect(201);

    const activeOnly = await list('status=active&sort=price:desc').expect(200);
    expect(activeOnly.body.data.map((c: { code: string }) => c.code)).toEqual([
      'CB-FAMILY',
      'CB-100',
    ]);

    const literalPercent = await list('q=100%25').expect(200);
    expect(literalPercent.body.data.map((c: { code: string }) => c.code)).toEqual(['CB-100']);

    const paged = await list('sort=price:asc&limit=2&page=1').expect(200);
    expect(paged.body.meta).toMatchObject({ page: 1, limit: 2, total: 3 });
    expect(paged.body.data.map((c: { code: string }) => c.code)).toEqual(['CB-100', 'CB-VIP']);

    // Permissions: unauthenticated -> 401; customer -> 403; staff/manager -> 200 on GET, 403 on write
    await request(app).get(path).expect(401);

    const customerToken = await bearer('customer');
    await list('', customerToken).expect(403);
    await get(second.body.data.id, customerToken).expect(403);
    await create({ code: 'CB-CUST', name: 'Cust', price: 10_000 }, customerToken).expect(403);

    const cinema = cinemaRow();
    await db('cinemas').insert(cinema);
    const staffToken = await bearer('staff', cinema.id);
    const managerToken = await bearer('manager', cinema.id);

    await list('', staffToken).expect(200);
    await get(second.body.data.id, managerToken).expect(200);

    for (const token of [staffToken, managerToken]) {
      await create({ code: 'CB-NOPE', name: 'Nope', price: 10_000 }, token).expect(403);
      await patch(second.body.data.id, { name: 'Nope' }, token).expect(403);
      await remove(second.body.data.id, token).expect(403);
    }
  });
});
