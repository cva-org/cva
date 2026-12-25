import { ApiHideProperty, ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import { IsIn, ValidateIf } from 'class-validator';
import { PageQueryDto, SortField, type SortValue } from '#/common/requests/index.js';
import {
  CINEMA_SORT_FIELDS,
  CINEMA_STATUSES,
  type Cinema,
  type CinemaSortField,
  type CinemaStatus,
} from '../cinemas.model.js';
import {
  AtLeastOneOf,
  CINEMA_SLUG_PATTERN,
  MayBeAbsent,
  OptionalText,
  RequiredText,
  SEARCH_MAX_LENGTH,
  SLUG_MAX_LENGTH,
  SlugRules,
  TextRules,
} from './fields.js';

const NAME_MAX_LENGTH = 200;
const STREET_ADDRESS_MAX_LENGTH = 300;
const AREA_MAX_LENGTH = 100;
const PHONE_MAX_LENGTH = 30;

/** Unknown keys, status and ids are dropped. New cinemas always start in draft. */
@ApiSchema({ name: 'CreateCinemaRequest' })
export class CreateCinemaDto {
  @RequiredText(NAME_MAX_LENGTH)
  name!: string;

  @ApiProperty({ type: String, maxLength: SLUG_MAX_LENGTH, pattern: CINEMA_SLUG_PATTERN.source })
  @SlugRules()
  slug!: string;

  @RequiredText(STREET_ADDRESS_MAX_LENGTH)
  streetAddress!: string;

  @RequiredText(AREA_MAX_LENGTH)
  ward!: string;

  @RequiredText(AREA_MAX_LENGTH)
  province!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: PHONE_MAX_LENGTH,
  })
  @ValidateIf((_body, value) => value !== undefined && value !== null)
  @TextRules(PHONE_MAX_LENGTH)
  phone?: string | null;
}

/** Missing fields are kept; null clears phone; status follows allowed transitions. */
@ApiSchema({ name: 'UpdateCinemaRequest' })
export class UpdateCinemaDto {
  @OptionalText(NAME_MAX_LENGTH)
  name?: string;

  @ApiPropertyOptional({
    type: String,
    maxLength: SLUG_MAX_LENGTH,
    pattern: CINEMA_SLUG_PATTERN.source,
  })
  @MayBeAbsent()
  @SlugRules()
  slug?: string;

  @OptionalText(STREET_ADDRESS_MAX_LENGTH)
  streetAddress?: string;

  @OptionalText(AREA_MAX_LENGTH)
  ward?: string;

  @OptionalText(AREA_MAX_LENGTH)
  province?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: PHONE_MAX_LENGTH,
  })
  @ValidateIf((_body, value) => value !== undefined && value !== null)
  @TextRules(PHONE_MAX_LENGTH)
  phone?: string | null;

  @ApiPropertyOptional({ type: String, enum: CINEMA_STATUSES })
  @MayBeAbsent()
  @IsIn(CINEMA_STATUSES)
  status?: CinemaStatus;

  @ApiHideProperty()
  @AtLeastOneOf('name', 'slug', 'streetAddress', 'ward', 'province', 'phone', 'status')
  readonly body?: undefined;
}

export class ListCinemasQueryDto extends PageQueryDto {
  @OptionalText(SEARCH_MAX_LENGTH, 'Matches name, slug, street address, ward or province.')
  q?: string;

  @ApiPropertyOptional({ type: String, enum: CINEMA_STATUSES })
  @MayBeAbsent()
  @IsIn(CINEMA_STATUSES)
  status?: CinemaStatus;

  @OptionalText(AREA_MAX_LENGTH, 'Exact province match.')
  province?: string;

  @SortField(CINEMA_SORT_FIELDS, ['createdAt:desc'])
  sort: SortValue<CinemaSortField>[] = ['createdAt:desc'];
}

@ApiSchema({ name: 'CinemaAdmin' })
export class CinemaAdminDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String })
  slug!: string;

  @ApiProperty({ type: String })
  streetAddress!: string;

  @ApiProperty({ type: String })
  ward!: string;

  @ApiProperty({ type: String })
  province!: string;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;

  @ApiProperty({ type: String, enum: CINEMA_STATUSES })
  status!: CinemaStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  /** Whitelists the response fields. */
  static from(cinema: Cinema): CinemaAdminDto {
    return {
      id: cinema.id,
      name: cinema.name,
      slug: cinema.slug,
      streetAddress: cinema.streetAddress,
      ward: cinema.ward,
      province: cinema.province,
      phone: cinema.phone,
      status: cinema.status,
      createdAt: cinema.createdAt.toISOString(),
      updatedAt: cinema.updatedAt.toISOString(),
    };
  }
}
