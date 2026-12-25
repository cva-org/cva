import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { LowercaseIdParamsDto } from '#/common/requests/index.js';
import { Paged } from '#/common/responses/index.js';
import { auditContext } from '#/modules/audit-logs/audit-context.js';
import {
  CreateMovieVersionDto,
  ListMovieVersionsQueryDto,
  MovieVersionDto,
} from './dto/movie-versions.dto.js';
import { MovieVersionsService } from './movie-versions.service.js';

/** The versions of one movie; a single version is changed under `/admin/movie-versions`. */
@Controller('admin/movies')
@ApiTags('Movie versions')
@ApiSurface('admin')
export class MovieVersionsOfMovieController {
  constructor(private readonly versions: MovieVersionsService) {}

  @Get(':id/versions')
  @RequirePermission('movie-versions:read')
  @Operation({
    operationId: 'listMovieVersions',
    summary: 'List the versions of a movie (staff)',
    description:
      'Oldest first. Filter by status, dimension or experience, for example status=active for a screening form. Returns 404 MOVIE.NOT_FOUND.',
    response: Paginated(MovieVersionDto),
    errors: [404],
  })
  async list(@Param() { id }: LowercaseIdParamsDto, @Query() query: ListMovieVersionsQueryDto) {
    const { items, total } = await this.versions.list(id, query);
    return Paged.of(items.map(MovieVersionDto.from), total, query);
  }

  @Post(':id/versions')
  @RequirePermission('movie-versions:manage')
  @Operation({
    operationId: 'createMovieVersion',
    summary: 'Add a version to a movie (admin)',
    description:
      'Works for a draft movie too. Status defaults to active and subtitleLanguageCode to null. ' +
      'Returns 404 MOVIE.NOT_FOUND or 409 MOVIE_VERSION.DUPLICATE when the movie already has the same dimension, experience, audio and subtitle, two missing subtitles included.',
    status: 201,
    response: MovieVersionDto,
    errors: [404, 409],
  })
  async create(
    @Param() { id }: LowercaseIdParamsDto,
    @Body() body: CreateMovieVersionDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return MovieVersionDto.from(await this.versions.create(id, body, auditContext(auth, req)));
  }
}
