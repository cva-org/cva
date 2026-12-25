import { Module } from '@nestjs/common';
import { AuditLogsModule } from '#/modules/audit-logs/audit-logs.module.js';
import { BookingPlaceholderModule } from '#/modules/booking/booking-placeholder.module.js';
import { CinemasDataModule } from '#/modules/cinemas/cinemas-data.module.js';
import { CinemasModule } from '#/modules/cinemas/cinemas.module.js';
import { MoviesDataModule } from '#/modules/movies/movies-data.module.js';
import { PricingDataModule } from '#/modules/pricing/pricing-data.module.js';
import { AdminShowtimesController } from './admin-showtimes.controller.js';
import { CatalogShowtimesController } from './catalog-showtimes.controller.js';
import { CatalogShowtimesService } from './catalog-showtimes.service.js';
import { ShowtimeCancellationService } from './showtime-cancellation.service.js';
import { ShowtimePricingService } from './showtime-pricing.service.js';
import { ShowtimesDataModule } from './showtimes-data.module.js';
import { ShowtimesService } from './showtimes.service.js';

@Module({
  imports: [
    ShowtimesDataModule,
    CinemasDataModule,
    MoviesDataModule,
    PricingDataModule,
    BookingPlaceholderModule,
    AuditLogsModule,
    // Exports the seat inventory of the public seat map.
    CinemasModule,
  ],
  controllers: [AdminShowtimesController, CatalogShowtimesController],
  providers: [
    ShowtimesService,
    ShowtimeCancellationService,
    ShowtimePricingService,
    CatalogShowtimesService,
  ],
})
export class ShowtimesModule {}
