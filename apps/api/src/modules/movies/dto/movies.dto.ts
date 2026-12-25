import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { MOVIE_GENRES, type MovieGenre } from '@repo/contracts';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  NotEquals,
} from 'class-validator';
import { PageQueryDto, SortField, type SortValue } from '#/common/requests/index.js';
import { MOVIE_SLUG_MAX_LENGTH, MOVIE_SLUG_PATTERN, RESERVED_MOVIE_SLUG } from '../movie-slug.js';
import {
  MOVIE_SORT_FIELDS,
  MOVIE_STATUSES,
  type Movie,
  type MovieSortField,
  type MovieStatus,
} from '../movies.model.js';
import { DateField, Field, HttpUrlField, NamesField, TextField, Trim } from './fields.js';

const TMDB_ID_MAX = 2_147_483_647;
const DURATION_MAX_MINUTES = 600;

function SlugField(optional = false) {
  return applyDecorators(
    Field(
      { type: String, maxLength: MOVIE_SLUG_MAX_LENGTH, pattern: MOVIE_SLUG_PATTERN.source },
      { optional, description: 'Lower-case movie slug. The value "suggestions" is reserved.' },
    ),
    Trim(),
    IsString(),
    MaxLength(MOVIE_SLUG_MAX_LENGTH),
    Matches(MOVIE_SLUG_PATTERN, { message: 'Use lower-case letters, digits and single hyphens' }),
    NotEquals(RESERVED_MOVIE_SLUG, { message: 'This slug is reserved for movie suggestions' }),
  );
}

const optional = { optional: true } as const;
const clearable = { optional: true, nullable: true } as const;

/** Every field but title and slug. A missing field is kept; null clears a nullable one. */
class MovieDetailsDto {
  @Field({ type: 'integer', minimum: 1, maximum: TMDB_ID_MAX }, clearable)
  @IsInt()
  @Min(1)
  @Max(TMDB_ID_MAX)
  tmdbId?: number | null;

  @TextField(200, clearable)
  originalTitle?: string | null;

  @TextField(5000, clearable)
  synopsis?: string | null;

  @Field({ type: 'integer', minimum: 1, maximum: DURATION_MAX_MINUTES }, clearable)
  @IsInt()
  @Min(1)
  @Max(DURATION_MAX_MINUTES)
  durationMinutes?: number | null;

  @DateField(clearable)
  releaseDate?: string | null;

  @TextField(20, { ...clearable, description: 'For example P, K, T13, T16, T18 or C.' })
  ageRating?: string | null;

  @HttpUrlField(clearable)
  posterUrl?: string | null;

  @HttpUrlField(clearable)
  backdropUrl?: string | null;

  @HttpUrlField(clearable)
  trailerUrl?: string | null;

  @Field(
    { enum: MOVIE_GENRES, isArray: true, maxItems: MOVIE_GENRES.length },
    { ...optional, description: 'Names from MOVIE_GENRES. Order is kept; [] clears them.' },
  )
  @IsArray()
  @ArrayMaxSize(MOVIE_GENRES.length)
  @ArrayUnique({ message: 'Must not repeat a genre' })
  @IsIn(MOVIE_GENRES, { each: true })
  genres?: MovieGenre[];

  @NamesField()
  directorNames?: string[];

  @NamesField()
  castNames?: string[];

  @Field({ type: Boolean }, optional)
  @IsBoolean()
  isFeatured?: boolean;
}

@ApiSchema({ name: 'CreateMovieRequest' })
export class CreateMovieDto extends MovieDetailsDto {
  @TextField(200)
  title!: string;

  @SlugField()
  slug!: string;
}

@ApiSchema({ name: 'UpdateMovieRequest' })
export class UpdateMovieDto extends MovieDetailsDto {
  @TextField(200, optional)
  title?: string;

  @SlugField(true)
  slug?: string;
}

export class ListMoviesQueryDto extends PageQueryDto {
  @TextField(100, { ...optional, description: 'Matches title, original title or slug.' })
  q?: string;

  @Field({ enum: MOVIE_STATUSES }, optional)
  @IsIn(MOVIE_STATUSES)
  status?: MovieStatus;

  @Field(
    { enum: MOVIE_GENRES },
    { ...optional, description: 'One genre name. Omit to list every genre.' },
  )
  @IsIn(MOVIE_GENRES)
  genre?: MovieGenre;

  @SortField(MOVIE_SORT_FIELDS, ['createdAt:desc'])
  sort: SortValue<MovieSortField>[] = ['createdAt:desc'];
}

@ApiSchema({ name: 'MovieAdmin' })
export class MovieAdminDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: 'integer', nullable: true })
  tmdbId!: number | null;

  @ApiProperty({ type: String })
  title!: string;

  @ApiProperty({ type: String })
  slug!: string;

  @ApiProperty({ type: String, nullable: true })
  originalTitle!: string | null;

  @ApiProperty({ type: String, nullable: true })
  synopsis!: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  durationMinutes!: number | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  releaseDate!: string | null;

  @ApiProperty({ type: String, nullable: true })
  ageRating!: string | null;

  @ApiProperty({ type: String, nullable: true })
  posterUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  backdropUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  trailerUrl!: string | null;

  @ApiProperty({ enum: MOVIE_GENRES, isArray: true })
  genres!: MovieGenre[];

  @ApiProperty({ type: [String] })
  directorNames!: string[];

  @ApiProperty({ type: [String] })
  castNames!: string[];

  @ApiProperty({ type: Boolean })
  isFeatured!: boolean;

  @ApiProperty({ enum: MOVIE_STATUSES })
  status!: MovieStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  /** Whitelists the response fields. */
  static from(this: void, movie: Movie): MovieAdminDto {
    return Object.assign(new MovieAdminDto(), {
      id: movie.id,
      tmdbId: movie.tmdbId,
      title: movie.title,
      slug: movie.slug,
      originalTitle: movie.originalTitle,
      synopsis: movie.synopsis,
      durationMinutes: movie.durationMinutes,
      releaseDate: movie.releaseDate,
      ageRating: movie.ageRating,
      posterUrl: movie.posterUrl,
      backdropUrl: movie.backdropUrl,
      trailerUrl: movie.trailerUrl,
      genres: movie.genres,
      directorNames: movie.directorNames,
      castNames: movie.castNames,
      isFeatured: movie.isFeatured,
      status: movie.status,
      createdAt: movie.createdAt.toISOString(),
      updatedAt: movie.updatedAt.toISOString(),
    } satisfies MovieAdminDto);
  }
}
