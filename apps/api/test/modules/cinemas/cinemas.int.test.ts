import { useTestDatabase } from '@repo/backend/testing';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Database } from '#/database/database.service.js';
import { CatalogCinemasRepository } from '#/modules/cinemas/catalog-cinemas.repository.js';
import { CinemasRepository } from '#/modules/cinemas/cinemas.repository.js';
import { CinemasService } from '#/modules/cinemas/cinemas.service.js';
import { LayoutsRepository } from '#/modules/cinemas/layouts/layouts.repository.js';
import { LayoutsService } from '#/modules/cinemas/layouts/layouts.service.js';
import type { SeatClaimStatus } from '#/modules/cinemas/ports/order-seat-claims.js';
import { CatalogVenuesReader } from '#/modules/cinemas/readers/catalog-venues.reader.js';
import { CinemaReferencesReader } from '#/modules/cinemas/readers/cinema-references.reader.js';
import { PriceListReferencesReader } from '#/modules/cinemas/readers/price-list-references.reader.js';
import { ScheduleRoomsReader } from '#/modules/cinemas/readers/schedule-rooms.reader.js';
import { RoomsRepository } from '#/modules/cinemas/rooms/rooms.repository.js';
import { RoomsService } from '#/modules/cinemas/rooms/rooms.service.js';
import { SeatTypesRepository } from '#/modules/cinemas/seat-types/seat-types.repository.js';
import { SeatTypesService } from '#/modules/cinemas/seat-types/seat-types.service.js';
import { SeatsRepository } from '#/modules/cinemas/seats/seats.repository.js';
import { SeatsService } from '#/modules/cinemas/seats/seats.service.js';

const test = useTestDatabase('api');
const auth = { userId: randomUUID(), sessionId: randomUUID(), role: 'admin' } as const;
const actor = { actorId: auth.userId };
const operator = { auth, actor };
const NEW_DRAFT = { expectedDraftId: null, expectedUpdatedAt: null };

let db: Database;
beforeAll(() => {
  db = Database.connect(test.url);
});
afterAll(() => db.close());
beforeEach(async () => {
  await test.pool.query(`INSERT INTO api.seat_types (code, name, width, max_occupancy)
    VALUES ('STANDARD', 'Standard', 1, 1), ('COUPLE', 'Couple', 2, 2)`);
});

function setup() {
  const cinemas = new CinemasRepository(db);
  const rooms = new RoomsRepository(db);
  const layouts = new LayoutsRepository(db);
  const seatTypes = new SeatTypesRepository(db);
  const audit = { record: vi.fn(async () => {}) };
  const usage = {
    byCinemaIds: async () => new Map(),
    byRoomIds: async () => new Map(),
    scheduledVersionIds: async () => [],
    lockActiveShowtimeIdsByLayout: async () => [],
    onSaleScreeningDatesByLayout: async () => [],
  };
  const claims = {
    byShowtimeSeats: async () => new Map<string, SeatClaimStatus>(),
    claimedSeatIdsInShowtimes: async () => new Set<string>(),
  };
  const screenings = { findPublicById: vi.fn() };
  return {
    audit,
    screenings,
    layoutsRepo: layouts,
    cinemasRepo: cinemas,
    cinemas: new CinemasService(
      db,
      cinemas,
      usage,
      { assignedCinemaIds: async () => new Set() },
      audit,
    ),
    rooms: new RoomsService(
      db,
      rooms,
      cinemas,
      layouts,
      usage,
      { findVersions: async () => new Map() },
      audit,
    ),
    layouts: new LayoutsService(db, rooms, cinemas, seatTypes, audit, layouts),
    seatTypes: new SeatTypesService(db, seatTypes, audit),
    seats: new SeatsService(
      db,
      new SeatsRepository(db),
      layouts,
      screenings,
      usage,
      claims,
      { ensureSeatTypePriced: async () => true },
      audit,
    ),
  };
}

const newCinema = (slug: string, name = slug) => ({
  name,
  slug,
  streetAddress: '1 Le Loi',
  ward: 'Ben Thanh',
  province: 'Ho Chi Minh',
});
const newRoom = (code = 'p01') => ({
  code,
  name: 'Room 1',
  experiences: ['STANDARD' as const, 'IMAX' as const],
  supports3D: true,
});

async function openRoom(s: ReturnType<typeof setup>, slug = 'cinema-a') {
  const cinema = await s.cinemas.create(newCinema(slug), actor);
  await s.cinemas.update(cinema.id, { status: 'active' }, actor);
  const room = await s.rooms.create(cinema.id, newRoom(), operator);
  const draft = await s.layouts.save(
    room.id,
    {
      ...NEW_DRAFT,
      gridRows: 2,
      gridCols: 4,
      seats: [
        { x: 1, y: 0, seatTypeCode: 'COUPLE' },
        { x: 0, y: 0, seatTypeCode: 'STANDARD' },
        { x: 0, y: 1, seatTypeCode: 'STANDARD' },
      ],
    },
    actor,
  );
  const layout = await s.layouts.publish(
    room.id,
    { expectedDraftId: draft.id, expectedUpdatedAt: draft.updatedAt.toISOString() },
    actor,
  );
  await s.rooms.update(room.id, { status: 'active' }, operator);
  return { cinema, room, layout };
}

describe('cinemas', () => {
  it('writes, filters and pages cinemas, and escapes wildcards in the search', async () => {
    const s = setup();
    const first = await s.cinemas.create(newCinema('a', '100% Cinema'), actor);
    await s.cinemas.create(newCinema('b', '1000 Cinema'), actor);
    expect(first).toMatchObject({ status: 'draft', phone: null, createdAt: expect.any(Date) });

    const query = { page: 1, limit: 1, sort: ['name:desc' as const] };
    expect(await s.cinemas.list(query, auth)).toMatchObject({
      total: 2,
      items: [{ slug: 'b' }],
    });
    const found = await s.cinemas.list({ ...query, q: '100%' }, auth);
    expect(found.items.map((item) => item.slug)).toEqual(['a']);
    expect(found.total).toBe(1);

    const updated = await s.cinemas.update(first.id, { phone: '19001234' }, actor);
    expect(updated).toMatchObject({ phone: '19001234', name: '100% Cinema' });
    expect((await s.cinemas.update(first.id, { phone: null }, actor)).phone).toBeNull();
  });

  it('maps constraint names to module errors', async () => {
    const s = setup();
    const { cinema, room } = await openRoom(s);
    await expect(s.cinemas.create(newCinema('cinema-a'), actor)).rejects.toMatchObject({
      code: 'CINEMA.SLUG_TAKEN',
    });
    await expect(s.rooms.create(cinema.id, newRoom(), operator)).rejects.toMatchObject({
      code: 'ROOM.CODE_TAKEN',
    });
    await expect(s.seatTypes.delete('COUPLE', actor)).rejects.toMatchObject({
      code: 'SEAT_TYPE.IN_USE',
    });
    await expect(
      s.seatTypes.create({ code: 'COUPLE', name: 'x', width: 1, maxOccupancy: 1 }, actor),
    ).rejects.toMatchObject({ code: 'SEAT_TYPE.CODE_TAKEN' });

    const draftCinema = await s.cinemas.create(newCinema('draft'), actor);
    const draftRoom = await s.rooms.create(draftCinema.id, newRoom(), operator);
    await expect(s.cinemas.delete(draftCinema.id, actor)).rejects.toMatchObject({
      code: 'CINEMA.IN_USE',
    });
    await s.layouts.save(
      draftRoom.id,
      { ...NEW_DRAFT, gridRows: 1, gridCols: 1, seats: [] },
      actor,
    );
    await expect(s.rooms.delete(draftRoom.id, operator)).rejects.toMatchObject({
      code: 'ROOM.IN_USE',
    });
    expect(room.code).toBe('P01');
  });

  it('rolls back the write when the audit log fails', async () => {
    const s = setup();
    s.audit.record.mockRejectedValueOnce(new Error('audit down'));
    await expect(s.cinemas.create(newCinema('a'), actor)).rejects.toThrow('audit down');
    expect((await s.cinemas.list({ page: 1, limit: 20, sort: [] }, auth)).total).toBe(0);
  });

  it('shows only active cinemas and rooms to the public', async () => {
    const s = setup();
    const { cinema, room } = await openRoom(s);
    await s.cinemas.create(newCinema('hidden'), actor);
    await s.rooms.create(cinema.id, newRoom('p02'), operator);
    const catalog = new CatalogCinemasRepository(db);
    const page = await catalog.list({ page: 1, limit: 20, sort: ['name:asc'], q: 'LE LOI' });
    expect(page).toMatchObject({ total: 1, items: [{ slug: 'cinema-a' }] });
    expect(await catalog.findBySlug('hidden')).toBeUndefined();
    expect(await catalog.activeRooms(cinema.id)).toEqual([
      { id: room.id, name: 'Room 1', experiences: ['STANDARD', 'IMAX'], supports3D: true },
    ]);
  });
});

describe('rooms and layouts', () => {
  it('filters rooms and rewrites their capabilities', async () => {
    const s = setup();
    const { cinema, room } = await openRoom(s);
    const query = { page: 1, limit: 20, sort: [] };
    expect(
      await s.rooms.list(cinema.id, { ...query, experience: 'IMAX', supports3D: true }, auth),
    ).toMatchObject({
      total: 1,
      items: [{ sellable: true, publishedLayout: { version: 1, seatCount: 3, capacity: 4 } }],
    });
    expect((await s.rooms.list(cinema.id, { ...query, experience: '4DX' }, auth)).total).toBe(0);
    const updated = await s.rooms.update(
      room.id,
      { experiences: ['4DX', 'SCREENX'], supports3D: false, code: 'x9' },
      operator,
    );
    expect(updated).toMatchObject({
      code: 'X9',
      experiences: ['4DX', 'SCREENX'],
      supports3D: false,
    });
  });

  it('labels seats, bumps the revision, copies and retires versions', async () => {
    const s = setup();
    const { room, layout } = await openRoom(s);
    expect(layout.seats.map((seat) => seat.rowLabel + seat.columnNumber)).toEqual([
      'A1',
      'A2',
      'B1',
    ]);

    const copy = await s.layouts.copyDraft(room.id, layout.id, actor);
    expect(copy).toMatchObject({ version: 2, status: 'draft', seatCount: 3 });
    await expect(s.layouts.copyDraft(room.id, layout.id, actor)).rejects.toMatchObject({
      code: 'LAYOUT.DRAFT_EXISTS',
    });
    const expected = {
      expectedDraftId: copy.id,
      expectedUpdatedAt: copy.updatedAt.toISOString(),
    };
    const seats = [{ x: 0, y: 0, seatTypeCode: 'STANDARD' }];
    const saved = await s.layouts.save(
      room.id,
      { ...expected, gridRows: 1, gridCols: 1, seats },
      actor,
    );
    expect(saved.updatedAt.getTime()).toBeGreaterThan(copy.updatedAt.getTime());
    await expect(s.layouts.publish(room.id, expected, actor)).rejects.toMatchObject({
      code: 'LAYOUT.CHANGED',
    });
    await s.layouts.publish(
      room.id,
      { expectedDraftId: saved.id, expectedUpdatedAt: saved.updatedAt.toISOString() },
      actor,
    );
    const versions = await s.layouts.listVersions(room.id, { page: 1, limit: 20 }, auth);
    expect(versions.items.map(({ version, status }) => [version, status])).toEqual([
      [2, 'published'],
      [1, 'retired'],
    ]);
  });

  it('deletes only the draft', async () => {
    const s = setup();
    const { room, layout } = await openRoom(s);
    const copy = await s.layouts.copyDraft(room.id, layout.id, actor);
    await s.layouts.deleteDraft(
      room.id,
      { expectedDraftId: copy.id, expectedUpdatedAt: copy.updatedAt.toISOString() },
      actor,
    );
    expect(await s.layouts.readDraft(room.id)).toBeNull();
    expect((await s.layouts.getVersion(layout.id, auth)).seats).toHaveLength(3);
  });

  it('creates one draft when two saves race', async () => {
    const s = setup();
    const { room } = await openRoom(s);
    const input = { ...NEW_DRAFT, gridRows: 1, gridCols: 1, seats: [] };
    const results = await Promise.allSettled([
      s.layouts.save(room.id, input, actor),
      s.layouts.save(room.id, input, actor),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { code: 'LAYOUT.CHANGED' },
    });
  });

  it('makes writers wait for a locked cinema', async () => {
    const s = setup();
    const { cinema, room } = await openRoom(s);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked = () => {};
    const isLocked = new Promise<void>((resolve) => (locked = resolve));
    const holder = db.transaction(async (tx) => {
      await s.cinemasRepo.with(tx).lockById(cinema.id, 'update');
      locked();
      await held;
    });
    await isLocked;
    let done = false;
    const update = s.rooms.update(room.id, { name: 'Waited' }, operator).then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(done).toBe(false);
    release();
    await Promise.all([holder, update]);
    expect(done).toBe(true);
  });
});

describe('seats and seat types', () => {
  it('changes a seat status and keeps the inventory capacity', async () => {
    const s = setup();
    const { layout } = await openRoom(s);
    const [seat] = layout.seats;
    const changed = await s.seats.updateStatus(seat!.id, { status: 'inactive' }, operator);
    expect(changed).toMatchObject({ status: 'inactive', width: 1 });
    const showtimeId = randomUUID();
    s.screenings.findPublicById.mockResolvedValue({ id: showtimeId, layoutId: layout.id });
    const inventory = await s.seats.getScreeningInventory(showtimeId);
    expect(inventory.capacity).toBe(4);
    expect(inventory.seats.map((item) => item.availability)).toEqual([
      'unavailable',
      'available',
      'available',
    ]);
  });

  it('renames a seat type in use but keeps its size', async () => {
    const s = setup();
    await openRoom(s);
    expect((await s.seatTypes.update('COUPLE', { name: 'Sofa' }, actor)).name).toBe('Sofa');
    await expect(s.seatTypes.update('COUPLE', { width: 1 }, actor)).rejects.toMatchObject({
      code: 'SEAT_TYPE.IN_USE',
    });
    await s.seatTypes.create({ code: 'VIP', name: 'VIP', width: 1, maxOccupancy: 1 }, actor);
    const resized = await s.seatTypes.update('VIP', { width: 2, maxOccupancy: 3 }, actor);
    expect(resized).toMatchObject({ width: 2, maxOccupancy: 3 });
    const page = await s.seatTypes.list({ page: 1, limit: 20, sort: ['width:desc'], width: 2 });
    expect(page).toMatchObject({ total: 2, items: [{ code: 'COUPLE' }, { code: 'VIP' }] });
  });
});

describe('readers for other modules', () => {
  it('reads and locks what schedules, prices, users and concessions reference', async () => {
    const s = setup();
    const { cinema, room, layout } = await openRoom(s);
    const closed = randomUUID();
    const rooms = new ScheduleRoomsReader();
    const prices = new PriceListReferencesReader();
    const references = new CinemaReferencesReader(db);
    await db.transaction(async (tx) => {
      expect((await rooms.lockRooms(tx, [room.id])).get(room.id)).toEqual({
        cinemaId: cinema.id,
        active: true,
        supports3D: true,
        experiences: ['STANDARD', 'IMAX'],
        layoutId: layout.id,
        seatTypes: [
          { code: 'COUPLE', maxOccupancy: 2 },
          { code: 'STANDARD', maxOccupancy: 1 },
        ],
      });
      expect((await rooms.lockRooms(tx, [room.id], randomUUID())).size).toBe(0);
      expect((await rooms.seatTypesByLayout(tx, [layout.id], true)).get(layout.id)).toHaveLength(2);
      expect(await prices.lockCinemas(tx, [cinema.id, closed])).toEqual(new Set([cinema.id]));
      expect(await prices.lockSeatTypeCodes(tx, ['COUPLE', 'NONE'])).toEqual(new Set(['COUPLE']));
      expect(await references.lockAssignable(tx, [cinema.id, closed])).toEqual(
        new Set([cinema.id]),
      );
      expect(await references.lockById(tx, cinema.id, 'share')).toMatchObject({ id: cinema.id });
    });
    expect(await rooms.layoutVersions(db.client, [layout.id])).toEqual(new Map([[layout.id, 1]]));
    const venues = new CatalogVenuesReader();
    expect((await venues.venues(db.client, [room.id])).get(room.id)).toMatchObject({
      cinema: { slug: 'cinema-a' },
      room: { name: 'Room 1' },
    });
    const visible = await db.client.query(
      db.client.raw
        .sql`SELECT id FROM api.room_layouts WHERE id IN (${venues.publicLayoutIds(db.client)})`
        .returnsRow({ id: 'pg/uuid@1' })
        .build(),
    );
    expect(visible).toEqual([{ id: layout.id }]);
  });
});
