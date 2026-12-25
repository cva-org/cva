import { Module } from '@nestjs/common';
import { AuditLogsModule } from '#/modules/audit-logs/audit-logs.module.js';
import { CinemasDataModule } from '#/modules/cinemas/cinemas-data.module.js';
import { CatalogConcessions } from '#/modules/cinemas/ports/catalog-concessions.js';
import { AdminCinemaConcessionsController } from './admin-cinema-concessions.controller.js';
import { AdminConcessionsController } from './admin-concessions.controller.js';
import { CinemaConcessionsService } from './cinema-concessions.service.js';
import { ConcessionsRepository } from './concessions.repository.js';
import { ConcessionsService } from './concessions.service.js';

@Module({
  imports: [AuditLogsModule, CinemasDataModule],
  controllers: [AdminConcessionsController, AdminCinemaConcessionsController],
  providers: [
    ConcessionsRepository,
    ConcessionsService,
    CinemaConcessionsService,
    { provide: CatalogConcessions, useExisting: CinemaConcessionsService },
  ],
  exports: [CatalogConcessions],
})
export class ConcessionsModule {}
