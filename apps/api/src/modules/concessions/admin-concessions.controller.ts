import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { LowercaseIdParamsDto } from '#/common/requests/index.js';
import { Paged } from '#/common/responses/index.js';
import { auditContext } from '#/modules/audit-logs/audit-context.js';
import { ConcessionsService } from './concessions.service.js';
import {
  ConcessionDto,
  CreateConcessionDto,
  ListConcessionsQueryDto,
  UpdateConcessionDto,
} from './dto/concessions.dto.js';
import { requireAnyField } from './dto/fields.js';

@Controller('admin/concessions')
@ApiTags('Concessions')
@ApiSurface('admin')
export class AdminConcessionsController {
  constructor(private readonly concessions: ConcessionsService) {}

  @Get()
  @RequirePermission('concessions:read')
  @Operation({
    operationId: 'listConcessions',
    summary: 'List concession catalog items (staff)',
    description:
      'Filters by q (code or name), type and status. Sort by createdAt, code, name or price.',
    response: Paginated(ConcessionDto),
  })
  async list(@Query() query: ListConcessionsQueryDto) {
    const { items, total } = await this.concessions.list(query);
    return Paged.of(items.map(ConcessionDto.from), total, query);
  }

  @Post()
  @RequirePermission('concessions:manage')
  @Operation({
    operationId: 'createConcession',
    summary: 'Create a concession catalog item (admin)',
    description:
      'Normalizes `code` to upper case. `type` defaults to `combo`. `price` is a non-negative VND integer and `status` defaults to `active`. ' +
      'Returns 409 CONCESSION.CODE_TAKEN when the code already exists.',
    status: 201,
    response: ConcessionDto,
    errors: [409],
  })
  async create(
    @Body() body: CreateConcessionDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return ConcessionDto.from(await this.concessions.create(body, auditContext(auth, req)));
  }

  @Get(':id')
  @RequirePermission('concessions:read')
  @Operation({
    operationId: 'getConcession',
    summary: 'Read a concession catalog item (staff)',
    description: 'Returns 404 CONCESSION.NOT_FOUND when the concession does not exist.',
    response: ConcessionDto,
    errors: [404],
  })
  async get(@Param() { id }: LowercaseIdParamsDto) {
    return ConcessionDto.from(await this.concessions.get(id));
  }

  @Patch(':id')
  @RequirePermission('concessions:manage')
  @Operation({
    operationId: 'updateConcession',
    summary: 'Update concession catalog details or status (admin)',
    description:
      'Missing fields are kept and null clears description or imageUrl. Setting `status` to `inactive` stops new sales ' +
      'without removing cinema offerings. Returns 404 CONCESSION.NOT_FOUND or 409 CONCESSION.CODE_TAKEN.',
    response: ConcessionDto,
    errors: [404, 409],
  })
  async update(
    @Param() { id }: LowercaseIdParamsDto,
    @Body() body: UpdateConcessionDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    requireAnyField(body);
    return ConcessionDto.from(await this.concessions.update(id, body, auditContext(auth, req)));
  }

  @Delete(':id')
  @RequirePermission('concessions:manage')
  @Operation({
    operationId: 'deleteConcession',
    summary: 'Delete an unreferenced concession catalog item (admin)',
    description:
      'Returns 404 CONCESSION.NOT_FOUND when missing, or 409 CONCESSION.IN_USE when referenced by cinema concession offerings or historical records.',
    status: 204,
    errors: [404, 409],
  })
  async delete(
    @Param() { id }: LowercaseIdParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ): Promise<void> {
    await this.concessions.delete(id, auditContext(auth, req));
  }
}
