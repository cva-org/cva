import { describe, expect, it } from 'vitest';
import { validateDto } from '@repo/backend';
import { CONCESSION_MAX_PRICE, type Concession } from '#/modules/concessions/concessions.model.js';
import {
  ConcessionDto,
  CreateConcessionDto,
  ListConcessionsQueryDto,
  UpdateConcessionDto,
} from '#/modules/concessions/dto/concessions.dto.js';
import { requireAnyField } from '#/modules/concessions/dto/fields.js';

const parseUpdate = async (body: object) => {
  const dto = await validateDto(UpdateConcessionDto, body);
  requireAnyField(dto);
  return dto;
};

describe('concessions DTO schemas', () => {
  it('validates create payload, normalizes code, allows zero price, and strips cinema-level or unknown fields', async () => {
    const parsed = await validateDto(CreateConcessionDto, {
      code: '  cb-free  ',
      name: '  Free Promo Concession  ',
      description: '  Complimentary voucher concession  ',
      imageUrl: 'https://cdn.example.com/concessions/free.webp',
      price: 0,
      id: '00000000-0000-4000-8000-000000000999',
      cinemaId: '00000000-0000-4000-8000-000000000888',
      priceOverride: 20_000,
      active: true,
    });

    expect(parsed).toEqual({
      code: 'CB-FREE',
      name: 'Free Promo Concession',
      description: 'Complimentary voucher concession',
      imageUrl: 'https://cdn.example.com/concessions/free.webp',
      price: 0,
    });
  });

  it.each([-1, -50_000, 19_999.5, Number.NaN, CONCESSION_MAX_PRICE + 1, '50000'])(
    'rejects invalid VND price %p on create and update',
    async (invalidPrice) => {
      await expect(
        validateDto(CreateConcessionDto, {
          code: 'CB-1',
          name: 'Concession 1',
          price: invalidPrice,
        }),
      ).rejects.toThrow();

      await expect(parseUpdate({ price: invalidPrice })).rejects.toThrow();
    },
  );

  it.each([
    'not-a-url',
    'popcorn.jpg',
    '',
    'ftp://cdn.example.com/concession.png',
    'javascript:alert(1)',
    `https://cdn.example.com/${'a'.repeat(2050)}.png`,
  ])('rejects invalid imageUrl %p while accepting http(s) URLs and null', async (invalidUrl) => {
    await expect(
      validateDto(CreateConcessionDto, {
        code: 'CB-1',
        name: 'Concession 1',
        price: 50_000,
        imageUrl: invalidUrl,
      }),
    ).rejects.toThrow();

    await expect(parseUpdate({ imageUrl: invalidUrl })).rejects.toThrow();
  });

  it('accepts http/https imageUrl and null to clear description or imageUrl on PATCH', async () => {
    expect(
      await parseUpdate({
        description: null,
        imageUrl: 'http://localhost:9000/concessions/a.png',
      }),
    ).toEqual({
      description: null,
      imageUrl: 'http://localhost:9000/concessions/a.png',
    });

    expect(await parseUpdate({ imageUrl: null, status: 'inactive' })).toEqual({
      imageUrl: null,
      status: 'inactive',
    });
  });

  it('rejects empty PATCH body or PATCH body containing only unwhitelisted fields', async () => {
    await expect(parseUpdate({})).rejects.toThrow();
    await expect(
      parseUpdate({
        id: '00000000-0000-4000-8000-000000000111',
        cinemaId: '00000000-0000-4000-8000-000000000222',
        priceOverride: 10_000,
        active: false,
      }),
    ).rejects.toThrow();
  });

  it('parses list query filters and defaults sort to createdAt:desc', async () => {
    expect(
      await validateDto(ListConcessionsQueryDto, { q: '  popcorn  ', status: 'active' }),
    ).toEqual({
      page: 1,
      limit: 20,
      q: 'popcorn',
      status: 'active',
      sort: ['createdAt:desc'],
    });
  });

  it('whitelists response fields in ConcessionDto.from', async () => {
    const date = new Date('2026-12-17T01:00:00.000Z');
    const entity = {
      id: '00000000-0000-4000-8000-000000000101',
      type: 'combo',
      code: 'CB-SOLO',
      name: 'Concession Solo',
      description: null,
      imageUrl: null,
      price: 75_000,
      status: 'active',
      createdAt: date,
      updatedAt: date,
      cinemaId: 'leaked',
      priceOverride: 0,
    } as Concession & { cinemaId: string; priceOverride: number };

    expect(ConcessionDto.from(entity)).toEqual({
      id: '00000000-0000-4000-8000-000000000101',
      type: 'combo',
      code: 'CB-SOLO',
      name: 'Concession Solo',
      description: null,
      imageUrl: null,
      price: 75_000,
      status: 'active',
      createdAt: '2026-12-17T01:00:00.000Z',
      updatedAt: '2026-12-17T01:00:00.000Z',
    });
  });
});
