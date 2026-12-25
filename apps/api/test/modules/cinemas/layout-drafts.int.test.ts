import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, expect, it } from 'vitest';
import { CinemasModule } from '#/modules/cinemas/cinemas.module.js';
import { useCatalogApp } from '../movies/support/catalog-app.js';
import { cinemaRow } from '../movies/support/catalog.js';

const { db, app, bearer, adminBearer } = useCatalogApp(CinemasModule);
type Revision = { id: string; updatedAt: string };

const seat = { x: 1, y: 1, seatTypeCode: 'COUPLE' };
const body = {
  expectedDraftId: null,
  expectedUpdatedAt: null,
  gridRows: 3,
  gridCols: 4,
  seats: [seat],
};
const expected = (draft: Revision) => ({
  expectedDraftId: draft.id,
  expectedUpdatedAt: draft.updatedAt,
});

let token: string;
let cinemaId: string;
let roomId: string;
let path: string;

beforeEach(async () => {
  token = await adminBearer();
  cinemaId = randomUUID();
  roomId = randomUUID();
  path = `/api/v1/admin/rooms/${roomId}/layout-draft`;
  await db('cinemas').insert(cinemaRow(cinemaId));
  await db('rooms').insert({ id: roomId, cinema_id: cinemaId, name: 'Room', code: 'A' });
  await db('seat_types').insert({ code: 'COUPLE', width: 2, max_occupancy: 2, name: 'Double' });
});

const get = () => request(app).get(path).set('authorization', token);
const save = (input: object = body) =>
  request(app).put(path).set('authorization', token).send(input);
const publish = (draft: Revision) =>
  request(app).post(`${path}/publish`).set('authorization', token).send(expected(draft));
const copy = (sourceLayoutId: string, target = path) =>
  request(app).post(`${target}/copy`).set('authorization', token).send({ sourceLayoutId });

it('rejects stale edits and publish attempts without overwriting the newest draft', async () => {
  const first = (await save().expect(200)).body.data as Revision;
  const changes = { ...body, ...expected(first), gridRows: 4 };
  const updated = (await save(changes).expect(200)).body.data as Revision;
  expect(updated.id).toBe(first.id);
  expect(updated.updatedAt > first.updatedAt).toBe(true);
  for (const attempt of [
    save(),
    save(changes),
    publish(first),
    publish({ ...updated, id: randomUUID() }),
  ]) {
    expect((await attempt.expect(409)).body.code).toBe('LAYOUT.CHANGED');
  }
  expect((await get()).body.data.draft).toEqual(updated);
  await publish(updated).expect(200);
  await save({ ...body, ...expected(updated) }).expect(409);
  expect((await get()).body.data.draft).toBeNull();
});

it('rejects publishing missing drafts and layouts with no usable seats', async () => {
  const missing = await publish({ id: randomUUID(), updatedAt: new Date().toISOString() });
  expect(missing.status).toBe(404);
  expect(missing.body.code).toBe('LAYOUT.DRAFT_NOT_FOUND');
  const draft = (await save().expect(200)).body.data as Revision;
  await db('seats').where({ layout_id: draft.id }).update({ status: 'inactive' });
  expect((await publish(draft).expect(422)).body.code).toBe('LAYOUT.EMPTY');
  expect(await db('room_layouts').where({ room_id: roomId }).first()).toMatchObject({
    status: 'draft',
  });
});

it('copies a retired layout, and blocks an existing draft or a source from another room', async () => {
  const first = (await save().expect(200)).body.data as Revision;
  await publish(first).expect(200);
  const second = (await save({ ...body, gridRows: 5, gridCols: 6 }).expect(200)).body
    .data as Revision;
  await publish(second).expect(200);
  const header = await db('room_layouts').where({ id: first.id }).first();
  const seats = await db('seats').where({ layout_id: first.id }).rows('id');
  expect(header?.status).toBe('retired');

  const copied = (await copy(first.id).expect(201)).body.data;
  expect(copied).toMatchObject({
    version: 3,
    status: 'draft',
    publishedAt: null,
    gridRows: 3,
    gridCols: 4,
    seatCount: 1,
    capacity: 2,
    seats: [{ ...seat, seatCode: 'A01', width: 2, maxOccupancy: 2 }],
  });
  expect(copied.seats[0].id).not.toBe(seats[0]?.id);
  expect(await db('room_layouts').where({ id: first.id }).first()).toEqual(header);
  expect(await db('seats').where({ layout_id: first.id }).rows('id')).toEqual(seats);
  expect((await copy(first.id).expect(409)).body.code).toBe('LAYOUT.DRAFT_EXISTS');

  const otherRoomId = randomUUID();
  await db('rooms').insert({ id: otherRoomId, cinema_id: cinemaId, name: 'Room B', code: 'B' });
  const crossRoom = await copy(first.id, path.replace(roomId, otherRoomId)).expect(404);
  expect(crossRoom.body).toMatchObject({
    code: 'LAYOUT.NOT_FOUND',
    errors: [{ field: 'sourceLayoutId' }],
  });
});

it('serializes concurrent saves and publishes', async () => {
  const saves = await Promise.all([save(), save()]);
  expect(saves.map((res) => res.status).sort()).toEqual([200, 409]);
  const draft = (await get()).body.data.draft as Revision;
  const results = await Promise.all([publish(draft), publish(draft)]);
  expect(results.map((res) => res.status).sort()).toEqual([200, 404]);
  expect(await db('room_layouts').count()).toBe(1);
});

it('enforces access, the revision pair, seat positions and closed parents', async () => {
  await request(app).get(path).expect(401);
  const manager = await bearer('manager', cinemaId);
  await request(app).get(path).set('authorization', manager).expect(403);
  await save({ ...body, expectedDraftId: randomUUID() }).expect(400);
  await save({ ...body, gridRows: 31 }).expect(400);
  await save({ ...body, gridCols: 51 }).expect(400);
  const unknown = await save({ ...body, seats: [seat, { ...seat, seatTypeCode: 'NOPE' }] });
  expect(unknown.status).toBe(422);
  expect(unknown.body).toMatchObject({
    code: 'LAYOUT.INVALID_SEAT',
    errors: [{ field: 'seats.1.seatTypeCode' }],
  });
  for (const invalid of [{ x: 2 }, { x: 3 }, { y: 3 }]) {
    const res = await save({ ...body, seats: [seat, { ...seat, ...invalid }] }).expect(422);
    expect(res.body).toMatchObject({ code: 'LAYOUT.INVALID_SEAT', errors: [{ field: 'seats.1' }] });
  }
  const draft = (await save().expect(200)).body.data as Revision;
  await db('rooms').where({ id: roomId }).update({ status: 'closed' });
  expect((await save().expect(409)).body.code).toBe('LAYOUT.CLOSED');
  await db('rooms').where({ id: roomId }).update({ status: 'draft' });
  await db('cinemas').where({ id: cinemaId }).update({ status: 'closed' });
  expect((await publish(draft).expect(409)).body.code).toBe('LAYOUT.CLOSED');
});

it('keeps the published version and the draft when the publish audit fails', async () => {
  const first = (await save().expect(200)).body.data as Revision;
  await publish(first).expect(200);
  const next = (await save().expect(200)).body.data as Revision;
  // An actor without a user row breaks the audit foreign key at the end of the transaction.
  const unknownActor = await bearer('admin');
  const failed = await request(app)
    .post(`${path}/publish`)
    .set('authorization', unknownActor)
    .send(expected(next));
  expect(failed.body).toMatchObject({ success: false, code: 'CONFLICT' });
  expect(failed.status).toBe(409);
  const layouts = await db('room_layouts').where({ room_id: roomId }).rows('version');
  expect(layouts.map((layout) => layout.status)).toEqual(['published', 'draft']);
  expect((await get()).body.data.draft).toEqual(next);
});
