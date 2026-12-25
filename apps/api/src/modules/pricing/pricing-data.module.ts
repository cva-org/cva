import { Module } from '@nestjs/common';
import { SeatPricingCoverage } from '#/modules/cinemas/ports/seat-pricing-coverage.js';
import { SchedulePricing } from '#/modules/showtimes/ports/schedule-pricing.js';
import { PriceListsRepository } from './price-lists.repository.js';
import { SchedulePricingReader } from './schedule-pricing.reader.js';

@Module({
  providers: [
    PriceListsRepository,
    SchedulePricingReader,
    { provide: SchedulePricing, useExisting: SchedulePricingReader },
    { provide: SeatPricingCoverage, useExisting: SchedulePricingReader },
  ],
  exports: [PriceListsRepository, SchedulePricing, SeatPricingCoverage],
})
export class PricingDataModule {}
