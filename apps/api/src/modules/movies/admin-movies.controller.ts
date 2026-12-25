import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { LowercaseIdParamsDto } from '#/common/requests/index.js';
import { Paged } from '#/common/responses/index.js';
import { auditContext } from '#/modules/audit-logs/audit-context.js';
import { requireAnyField } from './dto/fields.js';
import {
  CreateMovieDto,
  ListMoviesQueryDto,
  MovieAdminDto,
  UpdateMovieDto,
} from './dto/movies.dto.js';
import { MoviesService } from './movies.service.js';

@Controller('admin/movies')
@ApiTags('Movies')
@ApiSurface('admin')
export class AdminMoviesController {
  constructor(private readonly movies: MoviesService) {}

  @Get()
  @RequirePermission('movies:read')
  @Operation({
    operationId: 'listMovies',
    summary: 'List movies in every status (staff)',
    description:
      'Filters by q (title, original title or slug), status and one genre. Sort by createdAt, title or releaseDate; undated movies come last.',
    response: Paginated(MovieAdminDto),
  })
  async list(@Query() query: ListMoviesQueryDto) {
    const { items, total } = await this.movies.list(query);
    return Paged.of(items.map(MovieAdminDto.from), total, query);
  }

  @Post()
  @RequirePermission('movies:manage')
  @Operation({
    operationId: 'createMovie',
    summary: 'Create a draft movie (admin)',
    description:
      'Only title and slug are required; the rest can wait until publishing. Returns 409 MOVIE.SLUG_TAKEN or MOVIE.TMDB_TAKEN.',
    status: 201,
    response: MovieAdminDto,
    errors: [409],
  })
  async create(
    @Body() body: CreateMovieDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return MovieAdminDto.from(await this.movies.create(body, auditContext(auth, req)));
  }

  @Get(':id')
  @RequirePermission('movies:read')
  @Operation({
    operationId: 'getMovie',
    summary: 'Read a movie in any status (staff)',
    response: MovieAdminDto,
    errors: [404],
  })
  async get(@Param() { id }: LowercaseIdParamsDto) {
    return MovieAdminDto.from(await this.movies.get(id));
  }

  @Patch(':id')
  @RequirePermission('movies:manage')
  @Operation({
    operationId: 'updateMovie',
    summary: 'Update movie details (admin)',
    description:
      'Missing fields are kept and null clears a nullable one. Status changes go through publish and archive. ' +
      'Returns 404 MOVIE.NOT_FOUND, 409 MOVIE.SLUG_TAKEN, MOVIE.TMDB_TAKEN or MOVIE.SCHEDULED when the duration changes while screenings are running or upcoming, ' +
      'and 422 MOVIE.INCOMPLETE when a published movie would lose a field it needs.',
    response: MovieAdminDto,
    errors: [404, 409, 422],
  })
  async update(
    @Param() { id }: LowercaseIdParamsDto,
    @Body() body: UpdateMovieDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    requireAnyField(body);
    return MovieAdminDto.from(await this.movies.update(id, body, auditContext(auth, req)));
  }

  @Post(':id/publish')
  @RequirePermission('movies:manage')
  @Operation({
    operationId: 'publishMovie',
    summary: 'Publish a draft or archived movie (admin)',
    description:
      'No body. Needs durationMinutes, releaseDate, ageRating, posterUrl and at least one active version. ' +
      'Returns 422 MOVIE.INCOMPLETE listing every missing field in errors, with "versions" when no active version exists, or 404 MOVIE.NOT_FOUND. ' +
      'Publishing a published movie returns it unchanged.',
    response: MovieAdminDto,
    errors: [404, 422],
  })
  async publish(
    @Param() { id }: LowercaseIdParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return MovieAdminDto.from(await this.movies.publish(id, auditContext(auth, req)));
  }

  @Post(':id/archive')
  @RequirePermission('movies:manage')
  @Operation({
    operationId: 'archiveMovie',
    summary: 'Archive a published movie (admin)',
    description:
      'No body. Takes the movie off the public catalog without cancelling screenings or deleting versions; publish it again later. ' +
      'Returns 404 MOVIE.NOT_FOUND, 409 MOVIE.SCHEDULED while screenings are running or upcoming, or 422 MOVIE.NOT_PUBLISHED for a draft. ' +
      'Archiving an archived movie returns it unchanged.',
    response: MovieAdminDto,
    errors: [404, 409, 422],
  })
  async archive(
    @Param() { id }: LowercaseIdParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return MovieAdminDto.from(await this.movies.archive(id, auditContext(auth, req)));
  }

  @Delete(':id')
  @RequirePermission('movies:manage')
  @Operation({
    operationId: 'deleteMovie',
    summary: 'Delete a draft movie (admin)',
    description:
      'Returns 404 MOVIE.NOT_FOUND, 409 MOVIE.IN_USE when it has movie versions or any screening references it, cancelled ones included, and 422 MOVIE.NOT_DRAFT for a published or archived movie.',
    status: 204,
    errors: [404, 409, 422],
  })
  async delete(
    @Param() { id }: LowercaseIdParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ): Promise<void> {
    await this.movies.delete(id, auditContext(auth, req));
  }
}
