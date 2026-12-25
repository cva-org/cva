import {
  ApiHideProperty,
  ApiProperty,
  ApiPropertyOptional,
  ApiSchema,
  type ApiPropertyOptions,
} from '@nestjs/swagger';
import {
  DIMENSIONS,
  EXPERIENCES,
  WEEKDAYS,
  type Dimension,
  type Experience,
  type Weekday,
} from '@repo/contracts';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '#/common/requests/index.js';
import { SeatTypeCodeField } from '#/modules/cinemas/dto/fields.js';
import { IsBusinessDate, Satisfies, UuidField } from '#/modules/showtimes/dto/fields.js';
import { AtLeastOneOf, MayBeAbsent, NoNulCharacter, Trimmed } from '#/modules/users/dto/fields.js';
import {
  PRICE_COMPONENT_GROUPS,
  PRICE_LIST_FIELDS,
  PRICE_LIST_SCOPES,
  type PriceList,
  type PriceListDetail,
  type PriceListScope,
} from '../price-lists.model.js';

const MAX_AMOUNT = 2_147_483_647;
const MAX_SEAT_PRICES = 100;

/** Whole VND, within PostgreSQL integer. */
class AmountDto {
  @ApiProperty({ type: 'integer', minimum: 0, maximum: MAX_AMOUNT })
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  amount!: number;
}

@ApiSchema({ name: 'SeatPriceInput' })
export class SeatPriceInputDto extends AmountDto {
  @SeatTypeCodeField()
  seatTypeCode!: string;
}

@ApiSchema({ name: 'DimensionSurchargeInput' })
export class DimensionSurchargeInputDto extends AmountDto {
  @ApiProperty({ type: String, enum: DIMENSIONS })
  @IsIn(DIMENSIONS)
  dimension!: Dimension;
}

@ApiSchema({ name: 'ExperienceSurchargeInput' })
export class ExperienceSurchargeInputDto extends AmountDto {
  @ApiProperty({ type: String, enum: EXPERIENCES })
  @IsIn(EXPERIENCES)
  experience!: Experience;
}

@ApiSchema({ name: 'WeekdaySurchargeInput' })
export class WeekdaySurchargeInputDto extends AmountDto {
  @ApiProperty({ type: Number, enum: WEEKDAYS })
  @IsIn(WEEKDAYS)
  weekday!: Weekday;
}

const NAME = { type: String, minLength: 1, maxLength: 200 } satisfies ApiPropertyOptions;
const CINEMA_ID = {
  type: String,
  format: 'uuid',
  nullable: true,
  description: 'null applies to the whole chain.',
} satisfies ApiPropertyOptions;
const VALID_FROM = {
  type: String,
  format: 'date',
  description: 'First business date, inclusive.',
} satisfies ApiPropertyOptions;

const VALID_TO = {
  type: String,
  format: 'date',
  nullable: true,
  description: 'Last business date, inclusive; null never ends.',
} satisfies ApiPropertyOptions;

/** Groups and fields that both bodies may leave out. */
class PriceListOptionalFieldsDto {
  @ApiPropertyOptional({ type: Boolean })
  @MayBeAbsent()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    type: [SeatPriceInputDto],
    maxItems: MAX_SEAT_PRICES,
    description:
      'Base price of each seat type. A cinema list falls back to the chain for the rest.',
  })
  @MayBeAbsent()
  @IsArray()
  @ArrayMaxSize(MAX_SEAT_PRICES)
  @ArrayUnique((row: SeatPriceInputDto) => row?.seatTypeCode, {
    message: 'Must not repeat a seat type',
  })
  @ValidateNested({ each: true })
  @Type(() => SeatPriceInputDto)
  seatPrices?: SeatPriceInputDto[];

  @ApiPropertyOptional({
    type: [DimensionSurchargeInputDto],
    maxItems: DIMENSIONS.length,
    description: 'Per occupant of the seat.',
  })
  @MayBeAbsent()
  @IsArray()
  @ArrayMaxSize(DIMENSIONS.length)
  @ArrayUnique((row: DimensionSurchargeInputDto) => row?.dimension, {
    message: 'Must not repeat a dimension',
  })
  @ValidateNested({ each: true })
  @Type(() => DimensionSurchargeInputDto)
  dimensionSurcharges?: DimensionSurchargeInputDto[];

  @ApiPropertyOptional({
    type: [ExperienceSurchargeInputDto],
    maxItems: EXPERIENCES.length,
    description: 'Per occupant of the seat.',
  })
  @MayBeAbsent()
  @IsArray()
  @ArrayMaxSize(EXPERIENCES.length)
  @ArrayUnique((row: ExperienceSurchargeInputDto) => row?.experience, {
    message: 'Must not repeat an experience',
  })
  @ValidateNested({ each: true })
  @Type(() => ExperienceSurchargeInputDto)
  experienceSurcharges?: ExperienceSurchargeInputDto[];

  @ApiPropertyOptional({
    type: [WeekdaySurchargeInputDto],
    maxItems: WEEKDAYS.length,
    description: 'ISO weekday of the business date, Monday = 1. Added once per seat.',
  })
  @MayBeAbsent()
  @IsArray()
  @ArrayMaxSize(WEEKDAYS.length)
  @ArrayUnique((row: WeekdaySurchargeInputDto) => row?.weekday, {
    message: 'Must not repeat a weekday',
  })
  @ValidateNested({ each: true })
  @Type(() => WeekdaySurchargeInputDto)
  weekdaySurcharges?: WeekdaySurchargeInputDto[];
}

/** Unknown keys are dropped, so rows cannot name their parent list. */
@ApiSchema({ name: 'CreatePriceListRequest' })
export class CreatePriceListDto extends PriceListOptionalFieldsDto {
  @ApiProperty(NAME)
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME.maxLength)
  @NoNulCharacter()
  name!: string;

  @ApiProperty(CINEMA_ID)
  @ValidateIf(({ cinemaId }: CreatePriceListDto) => cinemaId !== null)
  @UuidField()
  cinemaId!: string | null;

  @ApiProperty(VALID_FROM)
  @IsBusinessDate()
  validFrom!: string;

  @ApiPropertyOptional(VALID_TO)
  @IsOptional()
  @IsBusinessDate()
  @Satisfies<CreatePriceListDto>(
    ({ validFrom, validTo }) => !validTo || validFrom <= validTo,
    'validTo must be on or after validFrom',
  )
  validTo?: string | null;
}

/** A missing field or group is kept; a sent group replaces its rows and [] clears it. */
@ApiSchema({ name: 'UpdatePriceListRequest' })
export class UpdatePriceListDto extends PriceListOptionalFieldsDto {
  @ApiPropertyOptional(NAME)
  @MayBeAbsent()
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME.maxLength)
  @NoNulCharacter()
  name?: string;

  @ApiPropertyOptional(CINEMA_ID)
  @IsOptional()
  @UuidField()
  cinemaId?: string | null;

  @ApiPropertyOptional(VALID_FROM)
  @MayBeAbsent()
  @IsBusinessDate()
  validFrom?: string;

  @ApiPropertyOptional(VALID_TO)
  @IsOptional()
  @IsBusinessDate()
  validTo?: string | null;

  @ApiHideProperty()
  @AtLeastOneOf(...PRICE_LIST_FIELDS, ...PRICE_COMPONENT_GROUPS)
  readonly body?: undefined;
}

export class ListPriceListsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, format: 'uuid', description: 'Lists of one cinema.' })
  @MayBeAbsent()
  @UuidField()
  cinemaId?: string;

  @ApiPropertyOptional({
    type: String,
    enum: PRICE_LIST_SCOPES,
    description: 'chain for chain-wide lists, cinema for every cinema list.',
  })
  @MayBeAbsent()
  @IsIn(PRICE_LIST_SCOPES)
  scope?: PriceListScope;

  @ApiPropertyOptional({ type: Boolean })
  @MayBeAbsent()
  // `Boolean('false')` is true, so only the two exact strings are read.
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description: 'Lists whose range contains this business date.',
  })
  @MayBeAbsent()
  @IsBusinessDate()
  date?: string;
}

/** Whitelists the response fields. */
@ApiSchema({ name: 'PriceList' })
export class PriceListDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  cinemaId!: string | null;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, format: 'date' })
  validFrom!: string;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  validTo!: string | null;

  @ApiProperty({ type: Boolean })
  active!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  static from(list: PriceList): PriceListDto {
    return {
      id: list.id,
      cinemaId: list.cinemaId,
      name: list.name,
      validFrom: list.validFrom,
      validTo: list.validTo,
      active: list.active,
      createdAt: list.createdAt.toISOString(),
      updatedAt: list.updatedAt.toISOString(),
    };
  }
}

@ApiSchema({ name: 'SeatPrice' })
export class SeatPriceDto {
  @ApiProperty({ type: String })
  seatTypeCode!: string;

  @ApiProperty({ type: 'integer' })
  amount!: number;
}

@ApiSchema({ name: 'DimensionSurcharge' })
export class DimensionSurchargeDto {
  @ApiProperty({ type: String, enum: DIMENSIONS })
  dimension!: Dimension;

  @ApiProperty({ type: 'integer' })
  amount!: number;
}

@ApiSchema({ name: 'ExperienceSurcharge' })
export class ExperienceSurchargeDto {
  @ApiProperty({ type: String, enum: EXPERIENCES })
  experience!: Experience;

  @ApiProperty({ type: 'integer' })
  amount!: number;
}

@ApiSchema({ name: 'WeekdaySurcharge' })
export class WeekdaySurchargeDto {
  @ApiProperty({ type: Number, enum: WEEKDAYS })
  weekday!: Weekday;

  @ApiProperty({ type: 'integer' })
  amount!: number;
}

/** Child rows leave out their parent ID; the list is already the parent. */
@ApiSchema({ name: 'PriceListDetail' })
export class PriceListDetailDto extends PriceListDto {
  @ApiProperty({ type: [SeatPriceDto] })
  seatPrices!: SeatPriceDto[];

  @ApiProperty({ type: [DimensionSurchargeDto] })
  dimensionSurcharges!: DimensionSurchargeDto[];

  @ApiProperty({ type: [ExperienceSurchargeDto] })
  experienceSurcharges!: ExperienceSurchargeDto[];

  @ApiProperty({ type: [WeekdaySurchargeDto] })
  weekdaySurcharges!: WeekdaySurchargeDto[];

  static override from(list: PriceListDetail): PriceListDetailDto {
    return {
      ...PriceListDto.from(list),
      seatPrices: list.seatPrices.map(({ seatTypeCode, amount }) => ({ seatTypeCode, amount })),
      dimensionSurcharges: list.dimensionSurcharges.map(({ dimension, amount }) => ({
        dimension,
        amount,
      })),
      experienceSurcharges: list.experienceSurcharges.map(({ experience, amount }) => ({
        experience,
        amount,
      })),
      weekdaySurcharges: list.weekdaySurcharges.map(({ weekday, amount }) => ({
        weekday,
        amount,
      })),
    };
  }
}
