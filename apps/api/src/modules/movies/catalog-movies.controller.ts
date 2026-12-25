import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { Paged } from '#/common/responses/index.js';
import { CatalogMoviesService } from './catalog-movies.service.js';
import {
  CatalogMovieSuggestionsQueryDto,
  ListCatalogMoviesQueryDto,
  MovieCardDto,
  MovieDetailDto,
  MovieSlugParamsDto,
  MovieSuggestionDto,
} from './dto/catalog-movies.dto.js';
import { isMovieSlug } from './movie-slug.js';
import { MovieException } from './movies.errors.js';

const VISIBILITY = 'Only published movies, chain-wide; drafts and archived movies never appear. ';

@Controller('catalog/movies')
@ApiTags('Movies')
@ApiSurface('user')
export class CatalogMoviesController {
  constructor(private readonly movies: CatalogMoviesService) {}

  @Get()
  @Public()
  @Operation({
    operationId: 'listCatalogMovies',
    summary: 'List public movies',
    description:
      VISIBILITY +
      'status splits them by release date in Vietnam: now_showing on and after it, coming_soon before it, with or without screenings. ' +
      'Filters apply before counting. Sort by releaseDate or title.',
    response: Paginated(MovieCardDto),
  })
  async list(@Query() query: ListCatalogMoviesQueryDto) {
    const { items, total, today } = await this.movies.list({ ...query, q: query.q || undefined });
    return Paged.of(
      items.map((movie) => MovieCardDto.from(movie, today)),
      total,
      query,
    );
  }

  // Declared before :slug so "suggestions" is never read as a slug.
  @Get('suggestions')
  @Public()
  @Operation({
    operationId: 'suggestCatalogMovies',
    summary: 'Suggest public movies for a search box',
    description:
      VISIBILITY + 'Titles that start with q come first. A blank q returns an empty list.',
    response: [MovieSuggestionDto],
  })
  async suggestions(@Query() { q, limit }: CatalogMovieSuggestionsQueryDto) {
    return (await this.movies.suggestions(q, limit)).map(MovieSuggestionDto.from);
  }

  @Get(':slug')
  @Public()
  @Operation({
    operationId: 'getCatalogMovie',
    summary: 'Get a public movie by slug',
    description:
      VISIBILITY +
      'A coming-soon movie has a page before any screening. Returns 404 MOVIE.NOT_FOUND for a hidden or unknown slug.',
    response: MovieDetailDto,
    errors: [404],
  })
  async get(@Param() { slug }: MovieSlugParamsDto) {
    // The same 404 for malformed and hidden slugs.
    if (!isMovieSlug(slug)) throw new MovieException('MOVIE.NOT_FOUND', 'Movie not found');
    const { movie, formats, today } = await this.movies.get(slug);
    return MovieDetailDto.detail(movie, formats, today);
  }
}
