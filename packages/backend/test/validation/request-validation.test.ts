import { Type } from 'class-transformer';
import { IsArray, IsInt, IsString, MinLength, ValidateNested } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { RejectUnknown, RequestValidationPipe, ValidationException } from '../../src/index.js';

@RejectUnknown()
class SeatDto {
  @IsInt()
  row!: number;
}

class OrderDto {
  @MinLength(2)
  @IsString()
  name!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeatDto)
  seats!: SeatDto[];
}

const pipe = new RequestValidationPipe();
const transform = (value: unknown) => pipe.transform(value, { type: 'body', metatype: OrderDto });
const detailsOf = async (value: unknown) => {
  const error: unknown = await transform(value).catch((err: unknown) => err);
  expect(error).toBeInstanceOf(ValidationException);
  return (error as ValidationException).details;
};

describe('RequestValidationPipe', () => {
  it('returns a DTO instance without unknown fields', async () => {
    const dto = await transform({ name: 'ab', extra: 1, seats: [{ row: 1 }] });
    expect(dto).toBeInstanceOf(OrderDto);
    expect(dto).toEqual({ name: 'ab', seats: [{ row: 1 }] });
  });

  it('reports one detail per field with a dotted path, type rule first', async () => {
    expect(await detailsOf({ name: 1, seats: [{ row: 1 }, { row: 'x' }] })).toMatchObject([
      { field: 'name', code: 'isString' },
      { field: 'seats.1.row', code: 'isInt' },
    ]);
  });

  it('refuses unknown fields of a nested strict DTO', async () => {
    expect(await detailsOf({ name: 'ab', seats: [{ row: 1, extra: 1 }] })).toEqual([
      { field: 'seats.0.extra', message: 'Unknown field', code: 'unrecognized_keys' },
    ]);
  });

  it('treats a missing body as empty and refuses a non-object', async () => {
    expect(await detailsOf(undefined)).toHaveLength(2);
    expect(await detailsOf([])).toEqual([{ message: 'Expected an object', code: 'invalid_type' }]);
  });

  it.each(['{"x":{"constructor":1}}', '{"name":{"constructor":{}}}'])(
    'refuses a value that cannot be transformed (%s)',
    async (body) => {
      expect(await detailsOf(JSON.parse(body))).toEqual([
        { message: 'Malformed value', code: 'invalid_type' },
      ]);
    },
  );

  // Each step that walks the body overflows the stack at a different depth.
  it('answers any depth of nesting with a DTO or a validation error', async () => {
    for (let depth = 1000; depth <= 10_000; depth += 100) {
      const body = JSON.parse(`${'{"a":'.repeat(depth)}1${'}'.repeat(depth)}`) as unknown;
      expect(await detailsOf(body), `depth ${depth}`).not.toHaveLength(0);
    }
  });

  it('leaves values without a DTO alone', async () => {
    expect(await pipe.transform('5', { type: 'param', metatype: String })).toBe('5');
  });
});
