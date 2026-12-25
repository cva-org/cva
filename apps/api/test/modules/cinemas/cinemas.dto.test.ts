import { validateDto } from '@repo/backend';
import type { ClassConstructor } from 'class-transformer';
import { describe, expect, it } from 'vitest';
import {
  CreateCinemaDto,
  ListCinemasQueryDto,
  UpdateCinemaDto,
} from '#/modules/cinemas/dto/cinemas.dto.js';
import { ListCatalogCinemasQueryDto } from '#/modules/cinemas/dto/catalog-cinemas.dto.js';
import { SaveLayoutDraftDto } from '#/modules/cinemas/layouts/dto/layouts.dto.js';
import {
  CreateRoomDto,
  ListRoomsQueryDto,
  UpdateRoomDto,
} from '#/modules/cinemas/rooms/dto/rooms.dto.js';
import {
  CreateSeatTypeDto,
  ListSeatTypesQueryDto,
  SeatTypeParamsDto,
  UpdateSeatTypeDto,
} from '#/modules/cinemas/seat-types/dto/seat-types.dto.js';
import { UpdateSeatStatusDto } from '#/modules/cinemas/seats/dto/seats.dto.js';

/** Absent optional fields are the same as undefined ones for the services. */
async function parse<T extends object>(dto: ClassConstructor<T>, value: object) {
  return JSON.parse(JSON.stringify(await validateDto(dto, value))) as unknown;
}

async function problems<T extends object>(dto: ClassConstructor<T>, value: object) {
  const error: unknown = await validateDto(dto, value).catch((err: unknown) => err);
  return (error as { details?: { field?: string }[] }).details?.map(({ field }) => field) ?? [];
}

const cinema = {
  name: '  CTS Nguyen Du  ',
  slug: 'cts-nguyen-du',
  streetAddress: '116 Nguyen Du',
  ward: 'Ben Thanh',
  province: 'Ho Chi Minh',
};

describe('cinema DTOs', () => {
  it('trims fields, drops unknown keys and keeps a null phone', async () => {
    expect(
      await parse(CreateCinemaDto, { ...cinema, phone: null, status: 'active', id: 'x' }),
    ).toEqual({ ...cinema, name: 'CTS Nguyen Du', phone: null });
  });

  it.each(['Upper-Case', 'double--hyphen', '-start', ''])('rejects slug %j', async (slug) => {
    expect(await problems(CreateCinemaDto, { ...cinema, slug })).toEqual(['slug']);
  });

  it('needs at least one known field to update', async () => {
    expect(await problems(UpdateCinemaDto, {})).not.toEqual([]);
    expect(await problems(UpdateCinemaDto, { unknown: 'x' })).not.toEqual([]);
    expect(await parse(UpdateCinemaDto, { phone: null, status: 'active' })).toEqual({
      phone: null,
      status: 'active',
    });
    expect(await problems(UpdateCinemaDto, { name: null })).toEqual(['name']);
  });

  it('applies list defaults and refuses bad sort and NUL', async () => {
    expect(await parse(ListCinemasQueryDto, {})).toEqual({
      page: 1,
      limit: 20,
      sort: ['createdAt:desc'],
    });
    expect(await parse(ListCinemasQueryDto, { sort: 'name:asc', page: '2' })).toMatchObject({
      page: 2,
      sort: ['name:asc'],
    });
    expect(await problems(ListCinemasQueryDto, { sort: 'unknown:asc' })).toEqual(['sort']);
    expect(await problems(ListCinemasQueryDto, { q: 'bad\0char' })).toEqual(['q']);
    expect(await problems(ListCinemasQueryDto, { q: '  ' })).toEqual(['q']);
    expect(await parse(ListCatalogCinemasQueryDto, { q: '  ' })).toMatchObject({ q: '' });
  });
});

describe('room DTOs', () => {
  it('applies defaults and refuses duplicate experiences', async () => {
    expect(await parse(CreateRoomDto, { code: ' p01 ', name: 'Room', cinemaId: 'x' })).toEqual({
      code: 'p01',
      name: 'Room',
      experiences: ['STANDARD'],
      supports3D: false,
    });
    expect(
      await problems(CreateRoomDto, { code: 'P1', name: 'R', experiences: ['IMAX', 'IMAX'] }),
    ).toEqual(['experiences']);
    expect(await problems(UpdateRoomDto, { cinemaId: 'x' })).not.toEqual([]);
  });

  it('reads supports3D from the two exact strings', async () => {
    expect(await parse(ListRoomsQueryDto, { supports3D: 'false' })).toMatchObject({
      supports3D: false,
    });
    expect(await problems(ListRoomsQueryDto, { supports3D: '1' })).toEqual(['supports3D']);
  });
});

describe('seat type DTOs', () => {
  it('normalizes the code and checks both dimensions', async () => {
    const body = { code: '  sofa_vip  ', name: 'Sofa', width: 2, maxOccupancy: 3 };
    expect(await parse(CreateSeatTypeDto, body)).toEqual({ ...body, code: 'SOFA_VIP' });
    for (const width of [0, 5, 1.5, '2'])
      expect(await problems(CreateSeatTypeDto, { ...body, width })).toEqual(['width']);
  });

  it.each(['', '1BAD', 'BAD-CODE', 'A'.repeat(33)])('rejects code %j', async (code) => {
    expect(await problems(SeatTypeParamsDto, { code })).toEqual(['code']);
  });

  it('never updates the code and coerces list filters', async () => {
    expect(await problems(UpdateSeatTypeDto, { code: 'NEW' })).not.toEqual([]);
    expect(await parse(UpdateSeatTypeDto, { code: 'NEW', name: 'x' })).toEqual({ name: 'x' });
    expect(await parse(ListSeatTypesQueryDto, { width: '2' })).toMatchObject({ width: 2 });
    expect(await problems(ListSeatTypesQueryDto, { maxOccupancy: '5' })).toEqual(['maxOccupancy']);
  });
});

describe('layout and seat DTOs', () => {
  const draft = {
    expectedDraftId: null,
    expectedUpdatedAt: null,
    gridRows: 2,
    gridCols: 2,
    seats: [{ x: 0, y: 0, seatTypeCode: 'vip' }],
  };

  it('normalizes seat types and reports a bad seat by its path', async () => {
    expect(await parse(SaveLayoutDraftDto, draft)).toEqual({
      ...draft,
      seats: [{ x: 0, y: 0, seatTypeCode: 'VIP' }],
    });
    expect(
      await problems(SaveLayoutDraftDto, {
        ...draft,
        seats: [...draft.seats, { x: 50, y: 0, seatTypeCode: 'VIP' }],
      }),
    ).toEqual(['seats.1.x']);
    expect(await problems(SaveLayoutDraftDto, { ...draft, seats: [null] })).not.toEqual([]);
  });

  it('needs both expected fields or neither', async () => {
    const expectedUpdatedAt = '2026-12-16T00:00:00.000Z';
    expect(await problems(SaveLayoutDraftDto, { ...draft, expectedUpdatedAt })).toEqual([
      'expectedUpdatedAt',
    ]);
    const { expectedDraftId: _id, expectedUpdatedAt: _at, ...missing } = draft;
    expect(await problems(SaveLayoutDraftDto, missing)).toEqual(
      expect.arrayContaining(['expectedDraftId', 'expectedUpdatedAt']),
    );
  });

  it('rejects structural seat edits', async () => {
    expect(await parse(UpdateSeatStatusDto, { status: 'inactive' })).toEqual({
      status: 'inactive',
    });
    expect(await problems(UpdateSeatStatusDto, { status: 'active', x: 1 })).toEqual(['x']);
  });
});
