import { Module } from '@nestjs/common';
import { AuditLogsModule } from '#/modules/audit-logs/audit-logs.module.js';
import { BookingPlaceholderModule } from '#/modules/booking/booking-placeholder.module.js';
import { ConcessionsModule } from '#/modules/concessions/concessions.module.js';
import { MoviesDataModule } from '#/modules/movies/movies-data.module.js';
import { PricingDataModule } from '#/modules/pricing/pricing-data.module.js';
import { CatalogSeatInventory } from '#/modules/showtimes/ports/catalog-seat-inventory.js';
import { ScheduleVersions } from '#/modules/showtimes/ports/schedule-versions.js';
import { ShowtimesDataModule } from '#/modules/showtimes/showtimes-data.module.js';
import { UsersDataModule } from '#/modules/users/users-data.module.js';
import { AdminCinemasController } from './admin-cinemas.controller.js';
import { CatalogCinemasController } from './catalog-cinemas.controller.js';
import { CatalogCinemasRepository } from './catalog-cinemas.repository.js';
import { CatalogCinemasService } from './catalog-cinemas.service.js';
import { CinemasRepository } from './cinemas.repository.js';
import { CinemasService } from './cinemas.service.js';
import { AdminLayoutsController } from './layouts/admin-layouts.controller.js';
import { LayoutsRepository } from './layouts/layouts.repository.js';
import { LayoutsService } from './layouts/layouts.service.js';
import { RoomVersionReader } from './ports/room-version-reader.js';
import { AdminRoomsController } from './rooms/admin-rooms.controller.js';
import { RoomsRepository } from './rooms/rooms.repository.js';
import { RoomsService } from './rooms/rooms.service.js';
import { AdminSeatTypesController } from './seat-types/admin-seat-types.controller.js';
import { SeatTypesRepository } from './seat-types/seat-types.repository.js';
import { SeatTypesService } from './seat-types/seat-types.service.js';
import { AdminSeatsController } from './seats/admin-seats.controller.js';
import { SeatsRepository } from './seats/seats.repository.js';
import { SeatsService } from './seats/seats.service.js';

@Module({
  imports: [
    AuditLogsModule,
    BookingPlaceholderModule,
    ConcessionsModule,
    MoviesDataModule,
    PricingDataModule,
    ShowtimesDataModule,
    UsersDataModule,
  ],
  controllers: [
    AdminCinemasController,
    AdminRoomsController,
    AdminLayoutsController,
    AdminSeatsController,
    AdminSeatTypesController,
    CatalogCinemasController,
  ],
  providers: [
    CinemasRepository,
    CatalogCinemasRepository,
    RoomsRepository,
    LayoutsRepository,
    SeatsRepository,
    SeatTypesRepository,
    CinemasService,
    CatalogCinemasService,
    RoomsService,
    LayoutsService,
    SeatsService,
    SeatTypesService,
    { provide: RoomVersionReader, useExisting: ScheduleVersions },
    { provide: CatalogSeatInventory, useExisting: SeatsService },
  ],
  exports: [CatalogSeatInventory],
})
export class CinemasModule {}
