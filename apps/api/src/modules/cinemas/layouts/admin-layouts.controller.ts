import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { ApiSurface, Operation } from '#/common/openapi/index.js';
import { IdParamsDto } from '#/common/requests/index.js';
import { LayoutDto } from './dto/layouts.dto.js';
import { LayoutsService } from './layouts.service.js';

@Controller('admin/room-layouts')
@ApiTags('Room layouts')
@ApiSurface('admin')
export class AdminLayoutsController {
  constructor(private readonly layouts: LayoutsService) {}

  @Get(':id')
  @RequirePermission('layouts:read')
  @Operation({
    operationId: 'getRoomLayout',
    summary: 'Read a room layout version with seats within caller scope (staff)',
    description:
      'Returns layout metadata and full seat list for the viewer. ' +
      'Returns 404 LAYOUT.NOT_FOUND when missing or outside the caller cinema scope.',
    response: LayoutDto,
    errors: [404],
  })
  async get(@Param() { id }: IdParamsDto, @CurrentUser() auth: AuthContext) {
    return LayoutDto.from(await this.layouts.getVersion(id, auth));
  }
}
