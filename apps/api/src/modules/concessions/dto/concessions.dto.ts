import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { CONCESSION_TYPES, type ConcessionType } from '@repo/contracts';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsString, Max, MaxLength, Min } from 'class-validator';
import { PageQueryDto, SortField, type SortValue } from '#/common/requests/index.js';
import {
  CONCESSION_MAX_PRICE,
  CONCESSION_SORT_FIELDS,
  CONCESSION_STATUSES,
  normalizeConcessionCode,
  type Concession,
  type ConcessionSortField,
  type ConcessionStatus,
} from '../concessions.model.js';
import { Field, HttpUrlField, NoNul, TextField, type FieldOptions } from './fields.js';

const optional = { optional: true } as const;
const clearable = { optional: true, nullable: true } as const;

function CodeField(options: FieldOptions = {}) {
  return applyDecorators(
    Field(
      { type: String, minLength: 1, maxLength: 50 },
      { ...options, description: 'Unique concession code normalized to upper case.' },
    ),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? normalizeConcessionCode(value) : value,
    ),
    IsString(),
    IsNotEmpty(),
    MaxLength(50),
    NoNul(),
  );
}

function PriceField(options: FieldOptions = {}) {
  return applyDecorators(
    Field(
      { type: 'integer', minimum: 0, maximum: CONCESSION_MAX_PRICE },
      { ...options, description: 'Default catalog price in VND (integer >= 0).' },
    ),
    IsInt(),
    Min(0),
    Max(CONCESSION_MAX_PRICE),
  );
}

/** Unknown keys (such as cinemaId or priceOverride) and ids are stripped. Status defaults to active. */
@ApiSchema({ name: 'CreateConcessionRequest' })
export class CreateConcessionDto {
  @CodeField()
  code!: string;

  @Field({ enum: CONCESSION_TYPES }, optional)
  @IsIn(CONCESSION_TYPES)
  type?: ConcessionType;

  @TextField(200)
  name!: string;

  @TextField(2000, clearable)
  description?: string | null;

  @HttpUrlField(clearable)
  imageUrl?: string | null;

  @PriceField()
  price!: number;

  @Field({ enum: CONCESSION_STATUSES }, optional)
  @IsIn(CONCESSION_STATUSES)
  status?: ConcessionStatus;
}

/** Missing fields are kept; null clears description or imageUrl; unknown keys are stripped. */
@ApiSchema({ name: 'UpdateConcessionRequest' })
export class UpdateConcessionDto {
  @CodeField(optional)
  code?: string;

  @Field({ enum: CONCESSION_TYPES }, optional)
  @IsIn(CONCESSION_TYPES)
  type?: ConcessionType;

  @TextField(200, optional)
  name?: string;

  @TextField(2000, clearable)
  description?: string | null;

  @HttpUrlField(clearable)
  imageUrl?: string | null;

  @PriceField(optional)
  price?: number;

  @Field({ enum: CONCESSION_STATUSES }, optional)
  @IsIn(CONCESSION_STATUSES)
  status?: ConcessionStatus;
}

export class ListConcessionsQueryDto extends PageQueryDto {
  @Field({ enum: CONCESSION_TYPES }, optional)
  @IsIn(CONCESSION_TYPES)
  type?: ConcessionType;

  @TextField(100, { ...optional, description: 'Matches concession code or name.' })
  q?: string;

  @Field({ enum: CONCESSION_STATUSES }, optional)
  @IsIn(CONCESSION_STATUSES)
  status?: ConcessionStatus;

  @SortField(CONCESSION_SORT_FIELDS, ['createdAt:desc'])
  sort: SortValue<ConcessionSortField>[] = ['createdAt:desc'];
}

@ApiSchema({ name: 'Concession' })
export class ConcessionDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: CONCESSION_TYPES })
  type!: ConcessionType;

  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: String, nullable: true })
  imageUrl!: string | null;

  @ApiProperty({ type: 'integer' })
  price!: number;

  @ApiProperty({ enum: CONCESSION_STATUSES })
  status!: ConcessionStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  /** Whitelists the response fields. */
  static from(this: void, concession: Concession): ConcessionDto {
    return Object.assign(new ConcessionDto(), {
      id: concession.id,
      type: concession.type,
      code: concession.code,
      name: concession.name,
      description: concession.description,
      imageUrl: concession.imageUrl,
      price: concession.price,
      status: concession.status,
      createdAt: concession.createdAt.toISOString(),
      updatedAt: concession.updatedAt.toISOString(),
    } satisfies ConcessionDto);
  }
}
