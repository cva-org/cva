import { Body, Controller, Delete, Param, Patch, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { Operation } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { LowercaseIdParamsDto } from '#/common/requests/index.js';
import { auditContext } from '#/modules/audit-logs/audit-context.js';
import { requireAnyField } from './dto/fields.js';
import { MovieVersionDto, UpdateMovieVersionDto } from './dto/movie-versions.dto.js';
import { MovieVersionsService } from './movie-versions.service.js';

@Controller('admin/movie-versions')
@ApiTags('Movie versions')
@ApiSurface('admin')
export class AdminMovieVersionsController {
  constructor(private readonly versions: MovieVersionsService) {}

  @Patch(':id')
  @RequirePermission('movie-versions:manage')
  @Operation({
    operationId: 'updateMovieVersion',
    summary: 'Update a movie version (admin)',
    description:
      'Missing fields are kept; subtitleLanguageCode: null removes the subtitles. ' +
      'Returns 404 MOVIE_VERSION.NOT_FOUND, 409 MOVIE_VERSION.DUPLICATE, ' +
      '409 MOVIE_VERSION.IN_USE when the format or a language changes after any screening referenced the version, cancelled ones included, ' +
      'and 409 MOVIE_VERSION.SCHEDULED when deactivating it while screenings are running or upcoming. ' +
      'Returns 409 MOVIE_VERSION.LAST_ACTIVE if a published movie would lose its last active version.',
    response: MovieVersionDto,
    errors: [404, 409],
  })
  async update(
    @Param() { id }: LowercaseIdParamsDto,
    @Body() body: UpdateMovieVersionDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    requireAnyField(body);
    return MovieVersionDto.from(await this.versions.update(id, body, auditContext(auth, req)));
  }

  @Delete(':id')
  @RequirePermission('movie-versions:manage')
  @Operation({
    operationId: 'deleteMovieVersion',
    summary: 'Delete an unused movie version (admin)',
    description:
      'Returns 404 MOVIE_VERSION.NOT_FOUND or 409 MOVIE_VERSION.IN_USE when any screening references it, cancelled ones included. Deactivate it instead. ' +
      'Returns 409 MOVIE_VERSION.LAST_ACTIVE if a published movie would lose its last active version.',
    status: 204,
    errors: [404, 409],
  })
  async delete(
    @Param() { id }: LowercaseIdParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ): Promise<void> {
    await this.versions.delete(id, auditContext(auth, req));
  }
}
