import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { CinemasModule } from '#/modules/cinemas/cinemas.module.js';
import { useCatalogApp } from '../movies/support/catalog-app.js';

const { db, app, bearer, adminBearer, auditActions } = useCatalogApp(CinemasModule);
const API = '/api/v1';
let admin: string;

beforeEach(async () => {
  admin = await adminBearer();
  await db('seat_types').insert({ code: 'STANDARD', name: 'Standard', width: 1, max_occupancy: 1 });
});

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
function call(method: Method, path: string, body?: object, token: string | undefined = admin) {
  const req = request(app)
    [method](API + path)
    .set('authorization', token);
  return body ? req.send(body) : req;
}

const cinemaBody = (slug = 'cts-nguyen-du') => ({
  name: ' CTS Nguyen Du ',
  slug,
  streetAddress: '116 Nguyen Du',
  ward: 'Ben Thanh',
  province: 'Ho Chi Minh',
});

/** An active cinema and room with a published one-row layout of two seats. */
async function openRoom() {
  const cinema = await call('post', '/admin/cinemas', cinemaBody());
  const cinemaId = cinema.body.data.id as string;
  await call('patch', `/admin/cinemas/${cinemaId}`, { status: 'active' }).expect(200);
  const room = await call('post', `/admin/cinemas/${cinemaId}/rooms`, { code: 'p1', name: 'R1' });
  const roomId = room.body.data.id as string;
  const draft = await call('put', `/admin/rooms/${roomId}/layout-draft`, {
    expectedDraftId: null,
    expectedUpdatedAt: null,
    gridRows: 1,
    gridCols: 2,
    seats: [
      { x: 0, y: 0, seatTypeCode: 'standard' },
      { x: 1, y: 0, seatTypeCode: 'STANDARD' },
    ],
  }).expect(200);
  const layout = await call('post', `/admin/rooms/${roomId}/layout-draft/publish`, {
    expectedDraftId: draft.body.data.id,
    expectedUpdatedAt: draft.body.data.updatedAt,
  }).expect(200);
  await call('patch', `/admin/rooms/${roomId}`, { status: 'active' }).expect(200);
  return { cinemaId, roomId, layout: layout.body.data };
}

describe('cinema routes with Postgres', () => {
  it('answers the envelope, defaults and audit log of a new cinema', async () => {
    const created = await call('post', '/admin/cinemas', { ...cinemaBody(), status: 'active' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      success: true,
      data: { name: 'CTS Nguyen Du', status: 'draft', phone: null },
      timestamp: expect.any(String),
    });
    expect(await auditActions(created.body.data.id as string)).toEqual(['cinema.create']);
    const listed = await call('get', '/admin/cinemas?q=nguyen&sort=name:asc').expect(200);
    expect(listed.body).toMatchObject({ data: [{ slug: 'cts-nguyen-du' }] });
    const taken = await call('post', '/admin/cinemas', cinemaBody()).expect(409);
    expect(taken.body).toMatchObject({ success: false, code: 'CINEMA.SLUG_TAKEN' });
  });

  it('validates bodies and ids', async () => {
    const invalid = await call('post', '/admin/cinemas', { ...cinemaBody(), slug: 'Bad Slug' });
    expect(invalid.status).toBe(400);
    expect(invalid.body).toMatchObject({ code: 'VALIDATION', errors: [{ field: 'slug' }] });
    await call('get', '/admin/cinemas/not-a-uuid').expect(400);
    const missing = await call('get', `/admin/cinemas/${randomUUID()}`).expect(404);
    expect(missing.body.code).toBe('CINEMA.NOT_FOUND');
  });

  it('keeps staff inside their cinema and read-only', async () => {
    const { cinemaId, roomId, layout } = await openRoom();
    const own = await bearer('staff', cinemaId);
    const other = await bearer('staff', randomUUID());
    await call('get', `/admin/rooms/${roomId}`, undefined, own).expect(200);
    await call('get', `/admin/room-layouts/${layout.id}`, undefined, own).expect(200);
    await call('get', `/admin/rooms/${roomId}`, undefined, other).expect(404);
    await call('get', `/admin/room-layouts/${layout.id}`, undefined, other).expect(404);
    await call('patch', `/admin/cinemas/${cinemaId}`, { name: 'x' }, own).expect(403);
    await request(app).get(`${API}/admin/cinemas`).expect(401);
  });

  it('manages drafts and versions over HTTP', async () => {
    const { roomId, layout } = await openRoom();
    expect(layout.seats.map((seat: { seatCode: string }) => seat.seatCode)).toEqual(['A01', 'A02']);
    const draftPath = `/admin/rooms/${roomId}/layout-draft`;
    expect((await call('get', draftPath).expect(200)).body.data).toEqual({ draft: null });
    const copied = await call('post', `${draftPath}/copy`, { sourceLayoutId: layout.id });
    expect(copied.status).toBe(201);
    const { id, updatedAt } = copied.body.data as { id: string; updatedAt: string };
    await call(
      'delete',
      `${draftPath}?expectedDraftId=${id}&expectedUpdatedAt=2026-01-01T00:00:00.000Z`,
    ).expect(409);
    await call(
      'delete',
      `${draftPath}?expectedDraftId=${id}&expectedUpdatedAt=${updatedAt}`,
    ).expect(204);
    const versions = await call('get', `/admin/rooms/${roomId}/layouts`).expect(200);
    expect(versions.body.data).toMatchObject([{ version: 1, status: 'published', seatCount: 2 }]);
  });

  it('changes a seat status and refuses structural edits', async () => {
    const { layout } = await openRoom();
    const path = `/admin/seats/${layout.seats[0].id}/status`;
    await call('patch', path, { status: 'inactive', x: 3 }).expect(400);
    const changed = await call('patch', path, { status: 'inactive' }).expect(200);
    expect(changed.body.data).toMatchObject({ status: 'inactive', seatCode: 'A01' });
  });

  it('manages seat types by code', async () => {
    const body = { code: 'vip', name: 'VIP', width: 1, maxOccupancy: 1 };
    await call('post', '/admin/seat-types', body).expect(201);
    await call('post', '/admin/seat-types', body).expect(409);
    await call('patch', '/admin/seat-types/vip', { width: 2 }).expect(200);
    await call('delete', '/admin/seat-types/VIP').expect(204);
    await call('delete', '/admin/seat-types/VIP').expect(404);
  });

  it('serves the public catalog without operational fields', async () => {
    const { cinemaId } = await openRoom();
    await call('post', '/admin/cinemas', cinemaBody('hidden')).expect(201);
    const list = await request(app).get(`${API}/catalog/cinemas?q=`).expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).not.toHaveProperty('status');
    const detail = await request(app).get(`${API}/catalog/cinemas/cts-nguyen-du`).expect(200);
    expect(detail.body.data.rooms).toMatchObject([{ name: 'R1', experiences: ['STANDARD'] }]);
    for (const slug of ['hidden', 'Bad%20Slug', 'cts-nguyen-du%20'])
      await request(app).get(`${API}/catalog/cinemas/${slug}`).expect(404);
    const concessions = await request(app)
      .get(`${API}/catalog/cinemas/${cinemaId.toUpperCase()}/concessions`)
      .expect(200);
    expect(concessions.body.data).toEqual([]);
  });
});
