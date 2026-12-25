import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import {
  DIMENSIONS,
  EXPERIENCES,
  MOVIE_GENRES,
  type Dimension,
  type Experience,
  type MovieGenre,
} from '@repo/contracts';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import { PageQueryDto, SortField, type SortValue } from '#/common/requests/index.js';
import {
  CATALOG_MOVIE_SORT_FIELDS,
  CATALOG_MOVIE_STATUSES,
  type CatalogMovieCard,
  type CatalogMovieDetail,
  type CatalogMovieFormat,
  type CatalogMovieSortField,
  type CatalogMovieStatus,
  type CatalogMovieSuggestion,
} from '../catalog-movies.model.js';
import { catalogStatus } from '../catalog-movies.policy.js';
import { Field, NoNul, Trim, type FieldOptions } from './fields.js';

const optional = { optional: true } as const;

/** Blank is allowed, unlike the admin search. */
function SearchField(options: FieldOptions) {
  return applyDecorators(
    Field({ type: String, maxLength: 100 }, options),
    Trim(),
    IsString(),
    MaxLength(100),
    NoNul(),
  );
}

export class ListCatalogMoviesQueryDto extends PageQueryDto {
  @SearchField({
    ...optional,
    description: 'Matches title or original title. Blank lists every movie.',
  })
  q?: string;

  @Field(
    { enum: MOVIE_GENRES },
    { ...optional, description: 'One genre name. Omit to list every genre.' },
  )
  @IsIn(MOVIE_GENRES)
  genre?: MovieGenre;

  @Field(
    { enum: CATALOG_MOVIE_STATUSES },
    {
      ...optional,
      description:
        'now_showing from the release date in Vietnam, coming_soon before it. Omit for both.',
    },
  )
  @IsIn(CATALOG_MOVIE_STATUSES)
  status?: CatalogMovieStatus;

  @Field({ type: Boolean }, { ...optional, description: 'true lists the carousel movies.' })
  // Not @Type(() => Boolean): it reads the string 'false' as true.
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({
    description: 'Defaults to releaseDate:asc for coming_soon and releaseDate:desc otherwise.',
  })
  @SortField(CATALOG_MOVIE_SORT_FIELDS, [])
  sort: SortValue<CatalogMovieSortField>[] = [];
}

export class CatalogMovieSuggestionsQueryDto {
  @SearchField({ description: 'Matches title or original title. Blank returns an empty list.' })
  q!: string;

  @Field({ type: 'integer', minimum: 1, maximum: 10, default: 5 }, optional)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  limit: number = 5;
}

export class MovieSlugParamsDto {
  @ApiProperty({ type: String, maxLength: 200 })
  @IsString()
  @MaxLength(200)
  slug!: string;
}

@ApiSchema({ name: 'MovieFormat' })
export class MovieFormatDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: DIMENSIONS })
  dimension!: Dimension;

  @ApiProperty({ enum: EXPERIENCES })
  experience!: Experience;

  @ApiProperty({ type: String })
  audioLanguageCode!: string;

  @ApiProperty({ type: String, nullable: true })
  subtitleLanguageCode!: string | null;

  static from(this: void, format: CatalogMovieFormat): MovieFormatDto {
    return Object.assign(new MovieFormatDto(), {
      id: format.id,
      dimension: format.dimension,
      experience: format.experience,
      audioLanguageCode: format.audioLanguageCode,
      subtitleLanguageCode: format.subtitleLanguageCode,
    } satisfies MovieFormatDto);
  }
}

@ApiSchema({ name: 'MovieCard' })
export class MovieCardDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String })
  slug!: string;

  @ApiProperty({ type: String })
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  synopsis!: string | null;

  @ApiProperty({ type: String, nullable: true })
  posterUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  backdropUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  ageRating!: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  durationMinutes!: number | null;

  @ApiProperty({ type: String, format: 'date' })
  releaseDate!: string;

  @ApiProperty({ enum: MOVIE_GENRES, isArray: true })
  genres!: MovieGenre[];

  @ApiProperty({ type: Boolean })
  isFeatured!: boolean;

  @ApiProperty({ enum: CATALOG_MOVIE_STATUSES })
  status!: CatalogMovieStatus;

  /** Whitelists the card fields; `today` is the Vietnam date the status is read against. */
  static from(this: void, movie: CatalogMovieCard, today: string): MovieCardDto {
    return Object.assign(new MovieCardDto(), cardFields(movie, today));
  }
}

@ApiSchema({ name: 'MovieDetail' })
export class MovieDetailDto extends MovieCardDto {
  @ApiProperty({ type: String, nullable: true })
  originalTitle!: string | null;

  @ApiProperty({ type: String, nullable: true })
  trailerUrl!: string | null;

  @ApiProperty({ type: [String] })
  directorNames!: string[];

  @ApiProperty({ type: [String] })
  castNames!: string[];

  @ApiProperty({
    type: [MovieFormatDto],
    description: 'Active versions in the order they were added.',
  })
  formats!: MovieFormatDto[];

  static detail(
    this: void,
    movie: CatalogMovieDetail,
    formats: CatalogMovieFormat[],
    today: string,
  ): MovieDetailDto {
    return Object.assign(new MovieDetailDto(), {
      ...cardFields(movie, today),
      originalTitle: movie.originalTitle,
      trailerUrl: movie.trailerUrl,
      directorNames: movie.directorNames,
      castNames: movie.castNames,
      formats: formats.map(MovieFormatDto.from),
    } satisfies MovieDetailDto);
  }
}

@ApiSchema({ name: 'MovieSuggestion' })
export class MovieSuggestionDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String })
  slug!: string;

  @ApiProperty({ type: String })
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  posterUrl!: string | null;

  static from(this: void, movie: CatalogMovieSuggestion): MovieSuggestionDto {
    return Object.assign(new MovieSuggestionDto(), {
      id: movie.id,
      slug: movie.slug,
      title: movie.title,
      posterUrl: movie.posterUrl,
    } satisfies MovieSuggestionDto);
  }
}

function cardFields(movie: CatalogMovieCard, today: string): MovieCardDto {
  return {
    id: movie.id,
    slug: movie.slug,
    title: movie.title,
    synopsis: movie.synopsis,
    posterUrl: movie.posterUrl,
    backdropUrl: movie.backdropUrl,
    ageRating: movie.ageRating,
    durationMinutes: movie.durationMinutes,
    releaseDate: movie.releaseDate,
    genres: movie.genres,
    isFeatured: movie.isFeatured,
    status: catalogStatus(movie.releaseDate, today),
  };
}
