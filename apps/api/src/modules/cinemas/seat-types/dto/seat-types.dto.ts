import { applyDecorators } from '@nestjs/common';
import { ApiHideProperty, ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { PageQueryDto, SortField, type SortValue } from '#/common/requests/index.js';
import {
  AtLeastOneOf,
  MayBeAbsent,
  OptionalText,
  RequiredText,
  SEARCH_MAX_LENGTH,
  SeatTypeCodeField,
} from '../../dto/fields.js';
import {
  SEAT_TYPE_MAX_DIMENSION,
  SEAT_TYPE_MIN_DIMENSION,
  SEAT_TYPE_SORT_FIELDS,
  type SeatType,
  type SeatTypeSortField,
} from '../seat-types.model.js';

const NAME_MAX_LENGTH = 100;
const DIMENSION_SCHEMA = {
  type: 'integer',
  minimum: SEAT_TYPE_MIN_DIMENSION,
  maximum: SEAT_TYPE_MAX_DIMENSION,
} as const;
const WIDTH = 'Grid cells occupied by one sellable seat (1–4).';
const MAX_OCCUPANCY = 'Maximum number of guests for one seat (1–4).';

function DimensionRules() {
  return applyDecorators(IsInt(), Min(SEAT_TYPE_MIN_DIMENSION), Max(SEAT_TYPE_MAX_DIMENSION));
}

export class SeatTypeParamsDto {
  @SeatTypeCodeField()
  code!: string;
}

@ApiSchema({ name: 'CreateSeatTypeRequest' })
export class CreateSeatTypeDto {
  @SeatTypeCodeField('Immutable identifier normalized to upper case (e.g. STANDARD, VIP, COUPLE).')
  code!: string;

  @RequiredText(NAME_MAX_LENGTH)
  name!: string;

  @ApiProperty({ ...DIMENSION_SCHEMA, description: WIDTH })
  @DimensionRules()
  width!: number;

  @ApiProperty({ ...DIMENSION_SCHEMA, description: MAX_OCCUPANCY })
  @DimensionRules()
  maxOccupancy!: number;
}

/** `code` is excluded so the primary key stays immutable; unknown keys are stripped. */
@ApiSchema({ name: 'UpdateSeatTypeRequest' })
export class UpdateSeatTypeDto {
  @OptionalText(NAME_MAX_LENGTH)
  name?: string;

  @ApiPropertyOptional({ ...DIMENSION_SCHEMA, description: WIDTH })
  @MayBeAbsent()
  @DimensionRules()
  width?: number;

  @ApiPropertyOptional({ ...DIMENSION_SCHEMA, description: MAX_OCCUPANCY })
  @MayBeAbsent()
  @DimensionRules()
  maxOccupancy?: number;

  @ApiHideProperty()
  @AtLeastOneOf('name', 'width', 'maxOccupancy')
  readonly body?: undefined;
}

export class ListSeatTypesQueryDto extends PageQueryDto {
  @OptionalText(SEARCH_MAX_LENGTH, 'Matches code or name.')
  q?: string;

  @ApiPropertyOptional(DIMENSION_SCHEMA)
  @MayBeAbsent()
  @Type(() => Number)
  @DimensionRules()
  width?: number;

  @ApiPropertyOptional(DIMENSION_SCHEMA)
  @MayBeAbsent()
  @Type(() => Number)
  @DimensionRules()
  maxOccupancy?: number;

  @SortField(SEAT_TYPE_SORT_FIELDS, ['code:asc'])
  sort: SortValue<SeatTypeSortField>[] = ['code:asc'];
}

@ApiSchema({ name: 'SeatType' })
export class SeatTypeDto {
  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: 'integer' })
  width!: number;

  @ApiProperty({ type: 'integer' })
  maxOccupancy!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  /** Whitelists the response fields. */
  static from(seatType: SeatType): SeatTypeDto {
    return {
      code: seatType.code,
      name: seatType.name,
      width: seatType.width,
      maxOccupancy: seatType.maxOccupancy,
      createdAt: seatType.createdAt.toISOString(),
      updatedAt: seatType.updatedAt.toISOString(),
    };
  }
}
