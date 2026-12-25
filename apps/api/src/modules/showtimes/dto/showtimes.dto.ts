import {
  ApiHideProperty,
  ApiProperty,
  ApiPropertyOptional,
  ApiSchema,
  type ApiPropertyOptions,
} from '@nestjs/swagger';
import { RejectUnknown, ValidationException } from '@repo/backend';
import { DIMENSIONS, EXPERIENCES, type Dimension, type Experience } from '@repo/contracts';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
import { AtLeastOneOf, MayBeAbsent, NoNulCharacter, Trimmed } from '#/modules/users/dto/fields.js';
import type { CatalogFilm } from '../ports/catalog-films.js';
import type { CatalogVenue } from '../ports/catalog-venues.js';
import {
  isOnSale,
  MAX_PREROLL_MINUTES,
  SCREENING_PHASES,
  screeningPhase,
  type ScreeningPhase,
} from '../schedule.policy.js';
import { SHOWTIME_STATUSES, type Showtime, type ShowtimeStatus } from '../showtimes.model.js';
import { IsBusinessDate, IsInstant, Satisfies, UuidField } from './fields.js';

export const MAX_BULK_SHOWTIMES = 100;
export const MAX_SCHEDULE_DAYS = 31;
const DAY = 86_400_000;

const UUID = { type: String, format: 'uuid' } satisfies ApiPropertyOptions;
const TIMESTAMP = { type: String, format: 'date-time' } satisfies ApiPropertyOptions;
const NULLABLE_TIMESTAMP = { ...TIMESTAMP, nullable: true } satisfies ApiPropertyOptions;
const PREROLL = {
  type: 'integer',
  minimum: 0,
  maximum: MAX_PREROLL_MINUTES,
} satisfies ApiPropertyOptions;

@ApiSchema({ name: 'CreateShowtimeRequest' })
export class CreateShowtimeDto {
  @ApiProperty(UUID)
  @UuidField()
  roomId!: string;

  @ApiProperty(UUID)
  @UuidField()
  movieVersionId!: string;

  @ApiProperty(TIMESTAMP)
  @IsInstant()
  startAt!: string;

  @ApiPropertyOptional(PREROLL)
  @MayBeAbsent()
  @IsInt()
  @Min(0)
  @Max(MAX_PREROLL_MINUTES)
  prerollMinutes?: number;

  @ApiPropertyOptional(NULLABLE_TIMESTAMP)
  @IsOptional()
  @IsInstant()
  salesOpenAt?: string | null;
}

/** Linked IDs and times are derived again; status changes go through publish and cancel. */
@ApiSchema({ name: 'UpdateShowtimeRequest' })
export class UpdateShowtimeDto {
  @ApiPropertyOptional(UUID)
  @MayBeAbsent()
  @UuidField()
  roomId?: string;

  @ApiPropertyOptional(UUID)
  @MayBeAbsent()
  @UuidField()
  movieVersionId?: string;

  @ApiPropertyOptional(TIMESTAMP)
  @MayBeAbsent()
  @IsInstant()
  startAt?: string;

  @ApiPropertyOptional(PREROLL)
  @MayBeAbsent()
  @IsInt()
  @Min(0)
  @Max(MAX_PREROLL_MINUTES)
  prerollMinutes?: number;

  @ApiPropertyOptional(NULLABLE_TIMESTAMP)
  @IsOptional()
  @IsInstant()
  salesOpenAt?: string | null;

  @ApiHideProperty()
  @AtLeastOneOf('roomId', 'movieVersionId', 'startAt', 'prerollMinutes', 'salesOpenAt')
  readonly body?: undefined;
}

@ApiSchema({ name: 'UpdateSalesWindowRequest' })
export class UpdateSalesWindowDto {
  @ApiProperty(NULLABLE_TIMESTAMP)
  @ValidateIf(({ salesOpenAt }: UpdateSalesWindowDto) => salesOpenAt !== null)
  @IsInstant()
  salesOpenAt!: string | null;
}

/** Unknown keys are rejected so a client cannot believe it changed anything else. */
@ApiSchema({ name: 'CancelShowtimeRequest' })
@RejectUnknown()
export class CancelShowtimeDto {
  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: 200,
    description: 'Shown to staff and kept with the screening, for example "Projector failure".',
  })
  @Trimmed()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @NoNulCharacter()
  reason!: string;

  @ApiPropertyOptional({
    type: String,
    maxLength: 2000,
    nullable: true,
    description: 'Internal detail. Blank is stored as null.',
  })
  @IsOptional()
  @Trimmed()
  @IsString()
  @MaxLength(2000)
  @NoNulCharacter()
  note?: string | null;
}

@ApiSchema({ name: 'BulkCreateShowtimesRequest' })
@RejectUnknown()
export class BulkCreateShowtimesDto {
  @ApiProperty({ type: [CreateShowtimeDto], minItems: 1, maxItems: MAX_BULK_SHOWTIMES })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BULK_SHOWTIMES)
  @ValidateNested({ each: true })
  @Type(() => CreateShowtimeDto)
  items!: CreateShowtimeDto[];
}

const IDS = {
  type: 'array',
  items: { type: 'string', format: 'uuid' },
  minItems: 1,
  maxItems: MAX_BULK_SHOWTIMES,
  uniqueItems: true,
} satisfies ApiPropertyOptions;

const lowerCaseItems = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map((id: unknown) => (typeof id === 'string' ? id.toLowerCase() : id))
    : value;

@ApiSchema({ name: 'BulkShowtimeIdsRequest' })
@RejectUnknown()
export class BulkShowtimeIdsDto {
  @ApiProperty(IDS)
  @Transform(lowerCaseItems)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BULK_SHOWTIMES)
  @UuidField({ each: true })
  ids!: string[];
}

@ApiSchema({ name: 'BulkCancelShowtimesRequest' })
@RejectUnknown()
export class BulkCancelShowtimesDto extends CancelShowtimeDto {
  @ApiProperty(IDS)
  @Transform(lowerCaseItems)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BULK_SHOWTIMES)
  @UuidField({ each: true })
  ids!: string[];
}

/** Names every repeated id as `ids.<index>`, which an array rule cannot do. */
export function assertUniqueIds(ids: readonly string[]) {
  const details = ids.flatMap((id, i) =>
    ids.indexOf(id) === i
      ? []
      : [{ field: `ids.${i}`, message: 'Duplicate screening ID.', code: 'custom' }],
  );
  if (details.length) throw new ValidationException({ details });
}

export class ListShowtimesQueryDto extends PageQueryDto {
  @ApiProperty({ type: String, format: 'date', description: 'First business date, inclusive.' })
  @IsBusinessDate()
  from!: string;

  @ApiProperty({
    type: String,
    format: 'date',
    description: 'Last business date, inclusive. At most 31 days after from.',
  })
  @IsBusinessDate()
  @Satisfies<ListShowtimesQueryDto>(({ from, to }) => {
    const days = (Date.parse(to) - Date.parse(from)) / DAY;
    return Number.isNaN(days) || (days >= 0 && days < MAX_SCHEDULE_DAYS);
  }, 'to must be on or after from and within 31 days')
  to!: string;

  @ApiPropertyOptional(UUID)
  @MayBeAbsent()
  @UuidField()
  cinemaId?: string;

  @ApiPropertyOptional(UUID)
  @MayBeAbsent()
  @UuidField()
  roomId?: string;

  @ApiPropertyOptional(UUID)
  @MayBeAbsent()
  @UuidField()
  movieId?: string;

  @ApiPropertyOptional({ type: String, enum: SHOWTIME_STATUSES })
  @MayBeAbsent()
  @IsIn(SHOWTIME_STATUSES)
  status?: ShowtimeStatus;
}

@ApiSchema({ name: 'ShowtimeAdmin' })
export class ShowtimeAdminDto {
  @ApiProperty(UUID)
  id!: string;

  @ApiProperty(UUID)
  cinemaId!: string;

  @ApiProperty(UUID)
  roomId!: string;

  @ApiProperty(UUID)
  layoutId!: string;

  @ApiProperty(UUID)
  movieId!: string;

  @ApiProperty(UUID)
  movieVersionId!: string;

  @ApiProperty({ type: String, enum: SHOWTIME_STATUSES })
  status!: ShowtimeStatus;

  @ApiProperty({ type: String, enum: SCREENING_PHASES })
  phase!: ScreeningPhase;

  @ApiProperty({ type: String, format: 'date' })
  showDate!: string;

  @ApiProperty(TIMESTAMP)
  startAt!: string;

  @ApiProperty({ type: 'integer' })
  prerollMinutes!: number;

  @ApiProperty({ type: 'integer' })
  durationMinutes!: number;

  @ApiProperty(TIMESTAMP)
  endAt!: string;

  @ApiProperty(TIMESTAMP)
  blockedUntil!: string;

  @ApiProperty(NULLABLE_TIMESTAMP)
  salesOpenAt!: string | null;

  @ApiProperty(TIMESTAMP)
  salesCloseAt!: string;

  @ApiProperty({ type: Boolean })
  isOnSale!: boolean;

  @ApiProperty(NULLABLE_TIMESTAMP)
  publishedAt!: string | null;

  @ApiProperty(NULLABLE_TIMESTAMP)
  cancelledAt!: string | null;

  @ApiProperty({ type: String, nullable: true })
  cancelReason!: string | null;

  @ApiProperty({ type: String, nullable: true })
  cancelNote!: string | null;

  @ApiProperty(TIMESTAMP)
  createdAt!: string;

  @ApiProperty(TIMESTAMP)
  updatedAt!: string;

  static from(s: Showtime, now: Date): ShowtimeAdminDto {
    return {
      id: s.id,
      cinemaId: s.cinemaId,
      roomId: s.roomId,
      layoutId: s.layoutId,
      movieId: s.movieId,
      movieVersionId: s.movieVersionId,
      status: s.status,
      phase: screeningPhase(s, now),
      showDate: s.showDate,
      startAt: s.startAt.toISOString(),
      prerollMinutes: s.prerollMinutes,
      durationMinutes: s.durationMinutes,
      endAt: s.endAt.toISOString(),
      blockedUntil: s.blockedUntil.toISOString(),
      salesOpenAt: s.salesOpenAt?.toISOString() ?? null,
      salesCloseAt: s.salesCloseAt.toISOString(),
      isOnSale: isOnSale(s, now),
      publishedAt: s.publishedAt?.toISOString() ?? null,
      cancelledAt: s.cancelledAt?.toISOString() ?? null,
      cancelReason: s.cancelReason,
      cancelNote: s.cancelNote,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    };
  }
}

@ApiSchema({ name: 'ShowtimeScheduleCinema' })
export class ShowtimeScheduleCinemaDto {
  @ApiProperty(UUID)
  id!: string;

  @ApiProperty({ type: String })
  name!: string;
}

@ApiSchema({ name: 'ShowtimeScheduleRoom' })
export class ShowtimeScheduleRoomDto {
  @ApiProperty(UUID)
  id!: string;

  @ApiProperty({ type: String })
  name!: string;
}

@ApiSchema({ name: 'ShowtimeScheduleMovie' })
export class ShowtimeScheduleMovieDto {
  @ApiProperty(UUID)
  id!: string;

  @ApiProperty({ type: String })
  title!: string;

  @ApiProperty({ type: String })
  slug!: string;

  @ApiProperty({ type: String, nullable: true })
  posterUrl!: string | null;
}

@ApiSchema({ name: 'ShowtimeScheduleVersion' })
export class ShowtimeScheduleVersionDto {
  @ApiProperty(UUID)
  id!: string;

  @ApiProperty({ type: String, enum: DIMENSIONS })
  dimension!: Dimension;

  @ApiProperty({ type: String, enum: EXPERIENCES })
  experience!: Experience;

  @ApiProperty({ type: String })
  audioLanguageCode!: string;

  @ApiProperty({ type: String, nullable: true })
  subtitleLanguageCode!: string | null;
}

export type ScheduledShowtime = {
  show: Showtime;
  venue: CatalogVenue;
  film: CatalogFilm;
  layoutVersion: number;
};

/** Whitelists the names shown next to a screening. */
@ApiSchema({ name: 'ShowtimeSchedule' })
export class ShowtimeScheduleDto extends ShowtimeAdminDto {
  @ApiProperty({ type: ShowtimeScheduleCinemaDto })
  cinema!: ShowtimeScheduleCinemaDto;

  @ApiProperty({ type: ShowtimeScheduleRoomDto })
  room!: ShowtimeScheduleRoomDto;

  @ApiProperty({ type: ShowtimeScheduleMovieDto })
  movie!: ShowtimeScheduleMovieDto;

  @ApiProperty({ type: ShowtimeScheduleVersionDto })
  version!: ShowtimeScheduleVersionDto;

  @ApiProperty({
    type: 'integer',
    description: 'Version of the room layout the screening uses.',
  })
  layoutVersion!: number;

  static fromScheduled(
    { show, venue, film, layoutVersion }: ScheduledShowtime,
    now: Date,
  ): ShowtimeScheduleDto {
    return {
      ...ShowtimeAdminDto.from(show, now),
      cinema: { id: venue.cinema.id, name: venue.cinema.name },
      room: { id: venue.room.id, name: venue.room.name },
      movie: {
        id: film.movie.id,
        title: film.movie.title,
        slug: film.movie.slug,
        posterUrl: film.movie.posterUrl,
      },
      version: {
        id: film.version.id,
        dimension: film.version.dimension,
        experience: film.version.experience,
        audioLanguageCode: film.version.audioLanguageCode,
        subtitleLanguageCode: film.version.subtitleLanguageCode,
      },
      layoutVersion,
    };
  }
}

@ApiSchema({ name: 'BulkShowtimesResult' })
export class BulkShowtimesResultDto {
  @ApiProperty(IDS)
  ids!: string[];

  static from(shows: { id: string }[]): BulkShowtimesResultDto {
    return { ids: shows.map((show) => show.id) };
  }
}
