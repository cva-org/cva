import { Module } from '@nestjs/common';
import { ConcessionCinemas } from '#/modules/concessions/ports/concession-cinemas.js';
import { PriceListReferences } from '#/modules/pricing/ports/price-list-references.js';
import { CatalogVenues } from '#/modules/showtimes/ports/catalog-venues.js';
import { LayoutVersions } from '#/modules/showtimes/ports/layout-versions.js';
import { ScheduleRooms } from '#/modules/showtimes/ports/schedule-rooms.js';
import { AssignmentCinemas } from '#/modules/users/ports/assignment-cinemas.js';
import { CatalogVenuesReader } from './readers/catalog-venues.reader.js';
import { CinemaReferencesReader } from './readers/cinema-references.reader.js';
import { PriceListReferencesReader } from './readers/price-list-references.reader.js';
import { ScheduleRoomsReader } from './readers/schedule-rooms.reader.js';

/** Cinema data other modules read or lock. Depends only on the database. */
@Module({
  providers: [
    CinemaReferencesReader,
    ScheduleRoomsReader,
    { provide: AssignmentCinemas, useExisting: CinemaReferencesReader },
    { provide: ConcessionCinemas, useExisting: CinemaReferencesReader },
    { provide: ScheduleRooms, useExisting: ScheduleRoomsReader },
    { provide: LayoutVersions, useExisting: ScheduleRoomsReader },
    { provide: CatalogVenues, useClass: CatalogVenuesReader },
    { provide: PriceListReferences, useClass: PriceListReferencesReader },
  ],
  exports: [
    AssignmentCinemas,
    ConcessionCinemas,
    ScheduleRooms,
    LayoutVersions,
    CatalogVenues,
    PriceListReferences,
  ],
})
export class CinemasDataModule {}
