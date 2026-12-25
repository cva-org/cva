import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, expect, it } from 'vitest';
import { CinemasModule } from '#/modules/cinemas/cinemas.module.js';
import { useCatalogApp } from '../movies/support/catalog-app.js';
import { cinemaRow, createCatalogFixture, schedule } from '../movies/support/catalog.js';

const { db, app, bearer, adminBearer, auditActions } = useCatalogApp(CinemasModule);
let admin: string;

beforeEach(async () => {
  admin = await adminBearer();
  await db('seat_types').insert({ code: 'STANDARD', name: 'Standard', width: 1, max_occupancy: 1 });
});

const send = (method: 'get' | 'patch' | 'delete', path: string, body?: object, token = admin) =>
  request(app)[method](`/api/v1/admin/${path}`).set('authorization', token).send(body);

async function addSeat(layoutId: string, status = 'active') {
  const id = randomUUID();
  await db('seats').insert({
    id,
    layout_id: layoutId,
    seat_type_code: 'STANDARD',
    x: 0,
    y: 0,
    row_label: 'A',
    column_number: 1,
    status,
  });
  return id;
}

it('moves a cinema through its statuses and treats closed as final', async () => {
  const id = randomUUID();
  await db('cinemas').insert({ ...cinemaRow(id), status: 'draft' });
  const refuse = async (body: object, code: string) =>
    expect((await send('patch', `cinemas/${id}`, body).expect(422)).body.code).toBe(code);

  await refuse({ status: 'closed' }, 'CINEMA.INVALID_STATUS_TRANSITION');
  await send('patch', `cinemas/${id}`, { status: 'active' }).expect(200);
  await refuse({ status: 'closed' }, 'CINEMA.INVALID_STATUS_TRANSITION');
  expect((await send('delete', `cinemas/${id}`).expect(422)).body.code).toBe('CINEMA.NOT_DRAFT');
  for (const status of ['inactive', 'active', 'inactive', 'closed'])
    await send('patch', `cinemas/${id}`, { status }).expect(200);
  await refuse({ name: 'New Name' }, 'CINEMA.CLOSED');
  await refuse({ status: 'active' }, 'CINEMA.CLOSED');
  expect(await auditActions(id)).toEqual(Array(5).fill('cinema.status_change'));
});

it('activates a room only with a published layout that has active seats', async () => {
  const { roomId, layoutId } = await createCatalogFixture(db);
  const activate = () => send('patch', `rooms/${roomId}`, { status: 'active' });
  await db('room_layouts').where({ id: layoutId }).update({ status: 'draft', published_at: null });
  expect((await activate().expect(422)).body.code).toBe('ROOM.NO_PUBLISHED_LAYOUT');
  await db('room_layouts')
    .where({ id: layoutId })
    .update({ status: 'published', published_at: new Date() });
  expect((await activate().expect(422)).body.code).toBe('ROOM.EMPTY_LAYOUT');
  expect(await auditActions(roomId)).toEqual([]);
  await addSeat(layoutId);
  expect((await activate().expect(200)).body.data).toMatchObject({
    status: 'active',
    sellable: true,
    publishedLayout: { layoutId, version: 1, seatCount: 1, capacity: 1 },
  });
  expect(await auditActions(roomId)).toEqual(['room.status_change']);
});

it('blocks closing down a cinema or room with an upcoming screening', async () => {
  const fixture = await createCatalogFixture(db);
  const { cinemaId, roomId } = fixture;
  await db('rooms').where({ id: roomId }).update({ status: 'active' });
  await schedule(db, fixture, 24);
  const cinema = await send('patch', `cinemas/${cinemaId}`, { status: 'inactive' }).expect(409);
  expect(cinema.body.code).toBe('CINEMA.SCHEDULED');
  const room = await send('patch', `rooms/${roomId}`, { status: 'inactive' }).expect(409);
  expect(room.body.code).toBe('ROOM.SCHEDULED');
  expect(await auditActions(roomId)).toEqual([]);
  await db('showtimes').where({ room_id: roomId }).delete();
  await schedule(db, fixture, 24, 'cancelled');
  await send('patch', `rooms/${roomId}`, { status: 'inactive' }).expect(200);
  await send('patch', `cinemas/${cinemaId}`, { status: 'inactive' }).expect(200);
});

it('answers managers and staff only about their own cinema', async () => {
  const { cinemaId, roomId } = await createCatalogFixture(db);
  await db('cinemas').insert(cinemaRow());
  for (const role of ['manager', 'staff'] as const) {
    const own = await bearer(role, cinemaId);
    const other = await bearer(role, randomUUID());
    const list = await send('get', 'cinemas', undefined, own).expect(200);
    expect(list.body.data).toMatchObject([{ id: cinemaId }]);
    const cinema = await send('get', `cinemas/${cinemaId}`, undefined, other).expect(404);
    expect(cinema.body.code).toBe('CINEMA.NOT_FOUND');
    const room = await send('get', `rooms/${roomId}`, undefined, other).expect(404);
    expect(room.body.code).toBe('ROOM.NOT_FOUND');
  }
});

it('protects a seat type in use', async () => {
  const { layoutId } = await createCatalogFixture(db);
  await addSeat(layoutId);
  const resized = await send('patch', 'seat-types/STANDARD', { width: 2 }).expect(409);
  expect(resized.body.code).toBe('SEAT_TYPE.IN_USE');
  const deleted = await send('delete', 'seat-types/STANDARD').expect(409);
  expect(deleted.body.code).toBe('SEAT_TYPE.IN_USE');
});

it('deactivates an unclaimed seat of a published screening, and needs a price to reactivate', async () => {
  const fixture = await createCatalogFixture(db);
  const seatId = await addSeat(fixture.layoutId);
  await schedule(db, fixture, 24);
  await db('showtimes')
    .where({ room_id: fixture.roomId })
    .update({
      status: 'published',
      published_at: new Date(),
      sales_open_at: new Date(Date.now() - 3_600_000),
    });
  const path = `seats/${seatId}/status`;
  await send('patch', path, { status: 'inactive' }).expect(200);
  const rejected = await send('patch', path, { status: 'active' }).expect(409);
  expect(rejected.body.code).toBe('SEAT.MISSING_PRICE');
  expect(await db('seats').where({ id: seatId }).first()).toMatchObject({ status: 'inactive' });
  expect(await auditActions(seatId)).toEqual(['seat.status_change']);
});

it('deletes a draft cinema only when no room or employee uses it', async () => {
  const [withRoom, withStaff, clean] = [randomUUID(), randomUUID(), randomUUID()];
  for (const id of [withRoom, withStaff, clean])
    await db('cinemas').insert({ ...cinemaRow(id), status: 'draft' });
  await db('rooms').insert({ cinema_id: withRoom, code: 'R1', name: 'Room 1' });
  await db('users').insert({
    email: 'staff@example.com',
    full_name: 'Staff',
    role: 'staff',
    cinema_id: withStaff,
  });
  for (const id of [withRoom, withStaff]) {
    const res = await send('delete', `cinemas/${id}`).expect(409);
    expect(res.body.code).toBe('CINEMA.IN_USE');
  }
  await send('delete', `cinemas/${clean}`).expect(204);
  await send('get', `cinemas/${clean}`).expect(404);
  expect(await auditActions(clean)).toEqual(['cinema.delete']);
});
