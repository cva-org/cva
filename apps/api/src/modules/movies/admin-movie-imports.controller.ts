import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { clientIpKey, RateLimit } from '@repo/backend';
import { RequirePermission } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { Paged } from '#/common/responses/index.js';
import {
  SearchTmdbMoviesQueryDto,
  TmdbMovieDraftDto,
  TmdbMovieParamsDto,
  TmdbMovieQueryDto,
  TmdbMovieSummaryDto,
} from './dto/movie-imports.dto.js';
import { MovieImportsService } from './tmdb/movie-imports.service.js';

const UPSTREAM_ERRORS =
  'Returns 503 MOVIE_IMPORT.NOT_CONFIGURED without a TMDB token, 503 MOVIE_IMPORT.UNAVAILABLE when TMDB is rate-limiting or unreachable, ' +
  '502 MOVIE_IMPORT.BAD_GATEWAY when TMDB fails or answers in another shape, and 504 MOVIE_IMPORT.TIMEOUT when it is too slow. ' +
  'Nothing is saved: review the values, then create the movie with POST /admin/movies.';

@Controller('admin/movie-imports')
@ApiTags('Movies')
@ApiSurface('admin')
// Shared by both routes, per admin, so one person cannot use up the TMDB quota of the key.
@RateLimit({
  name: 'movie-imports-tmdb',
  limit: 60,
  windowMs: 60_000,
  key: (req) => req.auth?.userId ?? clientIpKey(req),
})
export class AdminMovieImportsController {
  constructor(private readonly imports: MovieImportsService) {}

  @Get('tmdb')
  @RequirePermission('movies:manage')
  @Operation({
    operationId: 'searchTmdbMovies',
    summary: 'Search TMDB movies to prefill the movie form (admin)',
    description: `Pages of 20 in TMDB relevance order. Adult titles are excluded. ${UPSTREAM_ERRORS}`,
    response: Paginated(TmdbMovieSummaryDto),
    errors: [502, 503, 504],
  })
  async search(@Query() query: SearchTmdbMoviesQueryDto) {
    const { items, total, page, limit } = await this.imports.search(query);
    return Paged.of(items.map(TmdbMovieSummaryDto.from), total, { page, limit });
  }

  @Get('tmdb/:tmdbId')
  @RequirePermission('movies:manage')
  @Operation({
    operationId: 'getTmdbMovie',
    summary: 'Read one TMDB movie as movie form values (admin)',
    description:
      'Genres are mapped to MOVIE_GENRES (Science Fiction becomes Sci-Fi); the others come back in unmatchedGenres. ' +
      'ageRating is never filled because TMDB ratings are not Vietnamese ratings. ' +
      `Returns 404 MOVIE_IMPORT.NOT_FOUND for an unknown id. ${UPSTREAM_ERRORS}`,
    response: TmdbMovieDraftDto,
    errors: [404, 502, 503, 504],
  })
  async get(@Param() { tmdbId }: TmdbMovieParamsDto, @Query() { language }: TmdbMovieQueryDto) {
    return TmdbMovieDraftDto.draft(await this.imports.get(tmdbId, language));
  }
}
