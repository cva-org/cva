import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { MOVIE_GENRES, type MovieGenre } from '@repo/contracts';
import { Type } from 'class-transformer';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import type { TmdbMovieDraft, TmdbMovieSummary } from '../tmdb/movie-imports.service.js';
import { TMDB_LANGUAGES, TMDB_MAX_PAGE, type TmdbLanguage } from '../tmdb/tmdb.client.js';
import { Field, TextField } from './fields.js';

const TMDB_ID_MAX = 2_147_483_647;

function LanguageField() {
  return applyDecorators(
    Field(
      { enum: TMDB_LANGUAGES, default: 'vi-VN' },
      {
        optional: true,
        description:
          'Language of titles and the synopsis. TMDB falls back to the original when missing.',
      },
    ),
    IsIn(TMDB_LANGUAGES),
  );
}

export class SearchTmdbMoviesQueryDto {
  @TextField(100, { description: 'Search text, sent to TMDB as a query parameter.' })
  q!: string;

  @Field({ type: 'integer', minimum: 1, maximum: TMDB_MAX_PAGE, default: 1 }, { optional: true })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(TMDB_MAX_PAGE)
  page: number = 1;

  @LanguageField()
  language: TmdbLanguage = 'vi-VN';
}

export class TmdbMovieQueryDto {
  @LanguageField()
  language: TmdbLanguage = 'vi-VN';
}

export class TmdbMovieParamsDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: TMDB_ID_MAX })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(TMDB_ID_MAX)
  tmdbId!: number;
}

@ApiSchema({ name: 'TmdbMovieSummary' })
export class TmdbMovieSummaryDto implements TmdbMovieSummary {
  @ApiProperty({ type: 'integer' })
  tmdbId!: number;

  @ApiProperty({ type: String })
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  originalTitle!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  releaseDate!: string | null;

  @ApiProperty({ type: String, nullable: true })
  posterUrl!: string | null;

  /** Whitelists the response fields. */
  static from(this: void, movie: TmdbMovieSummary): TmdbMovieSummaryDto {
    return Object.assign(new TmdbMovieSummaryDto(), summaryFields(movie));
  }
}

@ApiSchema({ name: 'TmdbMovieDraft' })
export class TmdbMovieDraftDto extends TmdbMovieSummaryDto implements TmdbMovieDraft {
  @ApiProperty({ type: String, nullable: true })
  synopsis!: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  durationMinutes!: number | null;

  @ApiProperty({ type: String, nullable: true })
  backdropUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  trailerUrl!: string | null;

  @ApiProperty({ enum: MOVIE_GENRES, isArray: true })
  genres!: MovieGenre[];

  @ApiProperty({
    type: [String],
    description: 'TMDB genres with no MOVIE_GENRES match, shown for the admin to check.',
  })
  unmatchedGenres!: string[];

  @ApiProperty({ type: [String] })
  directorNames!: string[];

  @ApiProperty({ type: [String], description: 'At most 20, in billing order.' })
  castNames!: string[];

  static draft(this: void, movie: TmdbMovieDraft): TmdbMovieDraftDto {
    return Object.assign(new TmdbMovieDraftDto(), {
      ...summaryFields(movie),
      synopsis: movie.synopsis,
      durationMinutes: movie.durationMinutes,
      backdropUrl: movie.backdropUrl,
      trailerUrl: movie.trailerUrl,
      genres: movie.genres,
      unmatchedGenres: movie.unmatchedGenres,
      directorNames: movie.directorNames,
      castNames: movie.castNames,
    } satisfies TmdbMovieDraft);
  }
}

function summaryFields(movie: TmdbMovieSummary): TmdbMovieSummary {
  return {
    tmdbId: movie.tmdbId,
    title: movie.title,
    originalTitle: movie.originalTitle,
    releaseDate: movie.releaseDate,
    posterUrl: movie.posterUrl,
  };
}
