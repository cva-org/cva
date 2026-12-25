import { Body, Controller, Delete, Get, Param, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { LowercaseIdParamsDto, PageQueryDto } from '#/common/requests/index.js';
import { Paged } from '#/common/responses/index.js';
import { operator } from '#/modules/audit-logs/audit-context.js';
import { CinemaConcessionsService } from './cinema-concessions.service.js';
import {
  CinemaConcessionDto,
  CinemaConcessionParamsDto,
  UpsertCinemaConcessionDto,
} from './dto/cinema-concessions.dto.js';

@Controller('admin/cinemas')
@ApiTags('Concessions')
@ApiSurface('admin')
export class AdminCinemaConcessionsController {
  constructor(private readonly offerings: CinemaConcessionsService) {}

  @Get(':id/concessions')
  @RequirePermission('concessions:read')
  @Operation({
    operationId: 'listCinemaConcessions',
    summary: 'List concession offerings of a cinema within caller scope (staff)',
    description:
      'Lists configured concession offerings for the cinema with `priceOverride` and server-computed `effectivePrice`. ' +
      'Returns 404 CONCESSION.NOT_FOUND when the cinema does not exist or is outside the caller cinema scope.',
    response: Paginated(CinemaConcessionDto),
    errors: [404],
  })
  async list(
    @Param() { id }: LowercaseIdParamsDto,
    @Query() query: PageQueryDto,
    @CurrentUser() auth: AuthContext,
  ) {
    const { items, total } = await this.offerings.list(id, query, auth);
    return Paged.of(items.map(CinemaConcessionDto.from), total, query);
  }

  @Get(':id/concessions/:concessionId')
  @RequirePermission('concessions:read')
  @Operation({
    operationId: 'getCinemaConcession',
    summary: 'Read a cinema concession offering within caller scope (staff)',
    description:
      'Returns 404 CONCESSION.NOT_FOUND when the cinema is missing or outside caller scope, or when the offering does not exist.',
    response: CinemaConcessionDto,
    errors: [404],
  })
  async get(
    @Param() { id, concessionId }: CinemaConcessionParamsDto,
    @CurrentUser() auth: AuthContext,
  ) {
    return CinemaConcessionDto.from(await this.offerings.get(id, concessionId, auth));
  }

  @Put(':id/concessions/:concessionId')
  @RequirePermission('concessions:manage')
  @Operation({
    operationId: 'upsertCinemaConcession',
    summary: 'Configure a concession offering at a cinema (admin)',
    description:
      'Idempotently creates or updates the `(cinema, concession)` offering. `priceOverride: null` inherits the catalog price; `0` sets a valid zero price. ' +
      'Returns 404 CONCESSION.NOT_FOUND when the cinema or concession is missing or outside caller scope, or 422 CONCESSION.CINEMA_CLOSED when the cinema is closed.',
    response: CinemaConcessionDto,
    errors: [404, 422],
  })
  async upsert(
    @Param() { id, concessionId }: CinemaConcessionParamsDto,
    @Body() body: UpsertCinemaConcessionDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return CinemaConcessionDto.from(
      await this.offerings.upsert(id, concessionId, body, operator(auth, req)),
    );
  }

  @Delete(':id/concessions/:concessionId')
  @RequirePermission('concessions:manage')
  @Operation({
    operationId: 'deleteCinemaConcession',
    summary: 'Remove a concession offering from a cinema (admin)',
    description:
      'Removes only the cinema offering link without deleting the catalog concession. ' +
      'Returns 404 CONCESSION.NOT_FOUND when missing or outside scope, or 422 CONCESSION.CINEMA_CLOSED when the cinema is closed.',
    status: 204,
    errors: [404, 422],
  })
  async delete(
    @Param() { id, concessionId }: CinemaConcessionParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ): Promise<void> {
    await this.offerings.delete(id, concessionId, operator(auth, req));
  }
}
