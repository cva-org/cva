import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { DIMENSIONS, EXPERIENCES, type Dimension, type Experience } from '@repo/contracts';
import { Transform } from 'class-transformer';
import { IsIn, Matches } from 'class-validator';
import { PageQueryDto } from '#/common/requests/index.js';
import {
  MOVIE_VERSION_STATUSES,
  type MovieVersion,
  type MovieVersionStatus,
} from '../movie-versions.model.js';
import { Field, type FieldOptions } from './fields.js';

const LANGUAGE_CODE_PATTERN = /^[a-z]{2}$/;
const optional = { optional: true } as const;

/** ISO 639-1, two lower-case letters such as vi, en or ko. */
function LanguageCodeField(options: FieldOptions = {}) {
  return applyDecorators(
    Field({ type: String, pattern: LANGUAGE_CODE_PATTERN.source, example: 'vi' }, options),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toLowerCase() : value,
    ),
    Matches(LANGUAGE_CODE_PATTERN, {
      message: 'Use a two-letter ISO 639-1 code such as vi or en',
    }),
  );
}

/** The movie comes from the path; unknown keys are dropped. */
@ApiSchema({ name: 'CreateMovieVersionRequest' })
export class CreateMovieVersionDto {
  @Field({ enum: DIMENSIONS })
  @IsIn(DIMENSIONS)
  dimension!: Dimension;

  @Field({ enum: EXPERIENCES })
  @IsIn(EXPERIENCES)
  experience!: Experience;

  @LanguageCodeField()
  audioLanguageCode!: string;

  @LanguageCodeField({ optional: true, nullable: true, description: 'null for no subtitles.' })
  subtitleLanguageCode?: string | null;

  @Field({ enum: MOVIE_VERSION_STATUSES }, optional)
  @IsIn(MOVIE_VERSION_STATUSES)
  status?: MovieVersionStatus;
}

/** A missing field is kept; subtitleLanguageCode: null removes the subtitles. */
@ApiSchema({ name: 'UpdateMovieVersionRequest' })
export class UpdateMovieVersionDto {
  @Field({ enum: DIMENSIONS }, optional)
  @IsIn(DIMENSIONS)
  dimension?: Dimension;

  @Field({ enum: EXPERIENCES }, optional)
  @IsIn(EXPERIENCES)
  experience?: Experience;

  @LanguageCodeField(optional)
  audioLanguageCode?: string;

  @LanguageCodeField({ optional: true, nullable: true, description: 'null for no subtitles.' })
  subtitleLanguageCode?: string | null;

  @Field({ enum: MOVIE_VERSION_STATUSES }, optional)
  @IsIn(MOVIE_VERSION_STATUSES)
  status?: MovieVersionStatus;
}

export class ListMovieVersionsQueryDto extends PageQueryDto {
  @Field({ enum: MOVIE_VERSION_STATUSES }, optional)
  @IsIn(MOVIE_VERSION_STATUSES)
  status?: MovieVersionStatus;

  @Field({ enum: DIMENSIONS }, optional)
  @IsIn(DIMENSIONS)
  dimension?: Dimension;

  @Field({ enum: EXPERIENCES }, optional)
  @IsIn(EXPERIENCES)
  experience?: Experience;
}

@ApiSchema({ name: 'MovieVersion' })
export class MovieVersionDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'uuid' })
  movieId!: string;

  @ApiProperty({ enum: DIMENSIONS })
  dimension!: Dimension;

  @ApiProperty({ enum: EXPERIENCES })
  experience!: Experience;

  @ApiProperty({ type: String })
  audioLanguageCode!: string;

  @ApiProperty({ type: String, nullable: true })
  subtitleLanguageCode!: string | null;

  @ApiProperty({ enum: MOVIE_VERSION_STATUSES })
  status!: MovieVersionStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  /** Whitelists the response fields. */
  static from(this: void, version: MovieVersion): MovieVersionDto {
    return Object.assign(new MovieVersionDto(), {
      id: version.id,
      movieId: version.movieId,
      dimension: version.dimension,
      experience: version.experience,
      audioLanguageCode: version.audioLanguageCode,
      subtitleLanguageCode: version.subtitleLanguageCode,
      status: version.status,
      createdAt: version.createdAt.toISOString(),
      updatedAt: version.updatedAt.toISOString(),
    } satisfies MovieVersionDto);
  }
}
