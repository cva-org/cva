import { Module } from '@nestjs/common';
import { CatalogFilms } from '#/modules/showtimes/ports/catalog-films.js';
import { ScheduleVersions } from '#/modules/showtimes/ports/schedule-versions.js';
import { CatalogFilmsReader } from './catalog-films.reader.js';
import { ScheduleVersionsReader } from './schedule-versions.reader.js';

/** Movie data for other modules. Depends only on the database. */
@Module({
  providers: [
    { provide: CatalogFilms, useClass: CatalogFilmsReader },
    { provide: ScheduleVersions, useClass: ScheduleVersionsReader },
  ],
  exports: [CatalogFilms, ScheduleVersions],
})
export class MoviesDataModule {}
