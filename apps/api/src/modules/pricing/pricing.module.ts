import { Module } from '@nestjs/common';
import { AuditLogsModule } from '#/modules/audit-logs/audit-logs.module.js';
import { CinemasDataModule } from '#/modules/cinemas/cinemas-data.module.js';
import { ShowtimesDataModule } from '#/modules/showtimes/showtimes-data.module.js';
import { AdminPriceListsController } from './admin-price-lists.controller.js';
import { PriceListsService } from './price-lists.service.js';
import { PricingDataModule } from './pricing-data.module.js';

@Module({
  imports: [PricingDataModule, CinemasDataModule, ShowtimesDataModule, AuditLogsModule],
  controllers: [AdminPriceListsController],
  providers: [PriceListsService],
})
export class PricingModule {}
