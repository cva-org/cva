import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { Paged } from '#/common/responses/index.js';
import { AuditLogsService } from './audit-logs.service.js';
import { AuditLogDto, ListAuditLogsQueryDto } from './dto/audit-logs.dto.js';

@Controller('admin/audit-logs')
@ApiTags('Audit logs')
@ApiSurface('admin')
export class AdminAuditLogsController {
  constructor(private readonly auditLogs: AuditLogsService) {}

  @Get()
  @RequirePermission('audit-logs:read')
  @Operation({
    operationId: 'listAuditLogs',
    summary: 'List employee actions, newest first (admin)',
    response: Paginated(AuditLogDto),
  })
  async list(@Query() query: ListAuditLogsQueryDto) {
    const { items, total } = await this.auditLogs.list(query);
    return Paged.of(
      items.map((log) => AuditLogDto.from(log)),
      total,
      query,
    );
  }
}
