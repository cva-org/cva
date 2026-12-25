import {
  ApiProperty,
  ApiPropertyOptional,
  ApiSchema,
  type ApiPropertyOptions,
} from '@nestjs/swagger';
import { DIMENSIONS, EXPERIENCES, type Dimension, type Experience } from '@repo/contracts';
import { IsIn, Matches } from 'class-validator';
import { orderCreationDeadline } from '#/common/booking-time.js';
import { PageQueryDto } from '#/common/requests/index.js';
import { MayBeAbsent } from '#/modules/users/dto/fields.js';
import type { CatalogShowtime } from '../catalog-showtimes.service.js';
import {
  businessMinute,
  isOnSale,
  SCREENING_PHASES,
  screeningPhase,
  type ScreeningPhase,
} from '../schedule.policy.js';
import { IsBusinessDate, Satisfies, UuidField } from './fields.js';
import { ShowtimeScheduleVersionDto } from './showtimes.dto.js';

const LOCAL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = { type: String, format: 'uuid' } satisfies ApiPropertyOptions;
const TIMESTAMP = { type: String, format: 'date-time' } satisfies ApiPropertyOptions;
const TIME = {
  type: String,
  pattern: LOCAL_TIME.source,
  example: '18:00',
} satisfies ApiPropertyOptions;

export class ListCatalogShowtimesQueryDto extends PageQueryDto {
  @ApiPropertyOptional(UUID)
  @MayBeAbsent()
  @UuidField()
  movieId?: string;

  @ApiPropertyOptional(UUID)
  @MayBeAbsent()
  @UuidField()
  cinemaId?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description:
      'Business date in Vietnam, year 0001 or later. A day runs 05:00 to 05:00, so 00:30 belongs to the day before.',
  })
  @MayBeAbsent()
  @IsBusinessDate()
  showDate?: string;

  @ApiPropertyOptional({ type: String, enum: DIMENSIONS })
  @MayBeAbsent()
  @IsIn(DIMENSIONS)
  dimension?: Dimension;

  @ApiPropertyOptional({ type: String, enum: EXPERIENCES })
  @MayBeAbsent()
  @IsIn(EXPERIENCES)
  experience?: Experience;

  @ApiPropertyOptional({
    ...TIME,
    description:
      'Start time from, inclusive. Counted within the business day, so 22:00–02:00 works.',
  })
  @MayBeAbsent()
  @Matches(LOCAL_TIME, { message: 'Use HH:MM in Vietnam time' })
  timeFrom?: string;

  @ApiPropertyOptional({
    ...TIME,
    description: 'Start time before, exclusive. 05:00 means the end of the day.',
  })
  @MayBeAbsent()
  @Matches(LOCAL_TIME, { message: 'Use HH:MM in Vietnam time' })
  @Satisfies<ListCatalogShowtimesQueryDto>(
    ({ timeFrom, timeTo }) =>
      !isLocalTime(timeFrom) ||
      !isLocalTime(timeTo) ||
      businessMinute(timeFrom) < businessMinute(timeTo, true),
    'timeFrom must come before timeTo within the business day',
  )
  timeTo?: string;
}

function isLocalTime(value: unknown): value is string {
  return typeof value === 'string' && LOCAL_TIME.test(value);
}

@ApiSchema({ name: 'ShowtimePublicCinema' })
export class ShowtimePublicCinemaDto {
  @ApiProperty(UUID)
  id!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String })
  slug!: string;

  @ApiProperty({ type: String })
  province!: string;
}

@ApiSchema({ name: 'ShowtimePublicRoom' })
export class ShowtimePublicRoomDto {
  @ApiProperty(UUID)
  id!: string;

  @ApiProperty({ type: String })
  name!: string;
}

@ApiSchema({ name: 'ShowtimePublicMovie' })
export class ShowtimePublicMovieDto {
  @ApiProperty(UUID)
  id!: string;

  @ApiProperty({ type: String })
  title!: string;

  @ApiProperty({ type: String })
  slug!: string;

  @ApiProperty({ type: String, nullable: true })
  posterUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  ageRating!: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  durationMinutes!: number | null;
}

@ApiSchema({ name: 'ShowtimePublicVersion' })
export class ShowtimePublicVersionDto extends ShowtimeScheduleVersionDto {}

@ApiSchema({ name: 'ShowtimePublic' })
export class ShowtimePublicDto {
  @ApiProperty(UUID)
  id!: string;

  @ApiProperty({ type: String, format: 'date' })
  showDate!: string;

  @ApiProperty(TIMESTAMP)
  startAt!: string;

  @ApiProperty(TIMESTAMP)
  endAt!: string;

  @ApiProperty({ ...TIMESTAMP, nullable: true })
  salesOpenAt!: string | null;

  @ApiProperty(TIMESTAMP)
  salesCloseAt!: string;

  @ApiProperty({
    ...TIMESTAMP,
    description: 'Exclusive cutoff for new online orders. Existing orders keep their deadlines.',
  })
  orderCreationDeadline!: string;

  @ApiProperty({
    type: Boolean,
    description: 'salesOpenAt <= now < salesCloseAt. Holding seats rechecks it.',
  })
  isOnSale!: boolean;

  @ApiProperty({
    type: String,
    enum: SCREENING_PHASES,
    description: 'scheduled before startAt, started after.',
  })
  phase!: ScreeningPhase;

  @ApiProperty({ type: ShowtimePublicCinemaDto })
  cinema!: ShowtimePublicCinemaDto;

  @ApiProperty({ type: ShowtimePublicRoomDto })
  room!: ShowtimePublicRoomDto;

  @ApiProperty({ type: ShowtimePublicMovieDto })
  movie!: ShowtimePublicMovieDto;

  @ApiProperty({ type: ShowtimePublicVersionDto })
  version!: ShowtimePublicVersionDto;

  /** Whitelists the fields guests see; `now` is the clock the visibility filter used. */
  static from(s: CatalogShowtime, now: Date): ShowtimePublicDto {
    return {
      id: s.id,
      showDate: s.showDate,
      startAt: s.startAt.toISOString(),
      endAt: s.endAt.toISOString(),
      salesOpenAt: s.salesOpenAt?.toISOString() ?? null,
      salesCloseAt: s.salesCloseAt.toISOString(),
      orderCreationDeadline: orderCreationDeadline(s.salesCloseAt).toISOString(),
      isOnSale: isOnSale(s, now),
      phase: screeningPhase(s, now),
      cinema: s.cinema,
      room: s.room,
      movie: s.movie,
      version: s.version,
    };
  }
}
