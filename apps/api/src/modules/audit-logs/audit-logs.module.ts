import { Module } from '@nestjs/common';
import { UsersDataModule } from '../users/users-data.module.js';
import { AdminAuditLogsController } from './admin-audit-logs.controller.js';
import { AuditLogsRepository } from './audit-logs.repository.js';
import { AuditLogsService } from './audit-logs.service.js';
import { AuditWriter } from './ports/audit-writer.js';
import { BatchAuditWriter } from './ports/batch-audit-writer.js';

@Module({
  imports: [UsersDataModule],
  controllers: [AdminAuditLogsController],
  providers: [
    AuditLogsRepository,
    AuditLogsService,
    { provide: AuditWriter, useExisting: AuditLogsService },
    { provide: BatchAuditWriter, useExisting: AuditLogsService },
  ],
  exports: [AuditWriter, BatchAuditWriter],
})
export class AuditLogsModule {}
