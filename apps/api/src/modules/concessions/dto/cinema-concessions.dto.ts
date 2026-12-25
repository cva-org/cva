import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { CONCESSION_TYPES, type ConcessionType } from '@repo/contracts';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsUUID, Max, Min } from 'class-validator';
import {
  CONCESSION_MAX_PRICE,
  CONCESSION_STATUSES,
  type CinemaConcessionOffering,
  type ConcessionStatus,
} from '../concessions.model.js';
import { Field } from './fields.js';

/** Lower-cased, to match PostgreSQL UUID keys. */
function UuidParam() {
  return applyDecorators(
    ApiProperty({ type: String, format: 'uuid' }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.toLowerCase() : value,
    ),
    IsUUID(),
  );
}

export class CinemaConcessionParamsDto {
  @UuidParam()
  id!: string;

  @UuidParam()
  concessionId!: string;
}

/** Unknown keys are stripped. PUT replaces both active and priceOverride idempotently. */
@ApiSchema({ name: 'UpsertCinemaConcessionRequest' })
export class UpsertCinemaConcessionDto {
  @Field(
    { type: Boolean },
    { description: 'Whether this concession is available for sale at this cinema.' },
  )
  @IsBoolean()
  active!: boolean;

  @Field(
    { type: 'integer', minimum: 0, maximum: CONCESSION_MAX_PRICE },
    {
      nullable: true,
      description:
        'Cinema-specific price in VND (integer >= 0; 0 is valid; null inherits catalog price).',
    },
  )
  @IsInt()
  @Min(0)
  @Max(CONCESSION_MAX_PRICE)
  priceOverride!: number | null;
}

@ApiSchema({ name: 'CinemaConcession' })
export class CinemaConcessionDto {
  @ApiProperty({ type: String, format: 'uuid' })
  cinemaId!: string;

  @ApiProperty({ type: String, format: 'uuid' })
  concessionId!: string;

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
  catalogPrice!: number;

  @ApiProperty({ type: 'integer', nullable: true })
  priceOverride!: number | null;

  @ApiProperty({ type: 'integer' })
  effectivePrice!: number;

  @ApiProperty({ type: Boolean })
  active!: boolean;

  @ApiProperty({ enum: CONCESSION_STATUSES })
  concessionStatus!: ConcessionStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  /** Whitelists the cinema concession offering response fields. */
  static from(this: void, offering: CinemaConcessionOffering): CinemaConcessionDto {
    return Object.assign(new CinemaConcessionDto(), {
      cinemaId: offering.cinemaId,
      concessionId: offering.concessionId,
      type: offering.type,
      code: offering.code,
      name: offering.name,
      description: offering.description,
      imageUrl: offering.imageUrl,
      catalogPrice: offering.catalogPrice,
      priceOverride: offering.priceOverride,
      effectivePrice: offering.effectivePrice,
      active: offering.active,
      concessionStatus: offering.concessionStatus,
      createdAt: offering.createdAt.toISOString(),
      updatedAt: offering.updatedAt.toISOString(),
    } satisfies CinemaConcessionDto);
  }
}
