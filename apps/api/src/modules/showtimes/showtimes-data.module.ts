import { Module } from '@nestjs/common';
import { CinemasDataModule } from '#/modules/cinemas/cinemas-data.module.js';
import { CinemaShowtimeUsage } from '#/modules/cinemas/ports/cinema-showtime-usage.js';
import { PublicScreeningReader } from '#/modules/cinemas/ports/public-screening-reader.js';
import { RoomShowtimeUsage } from '#/modules/cinemas/ports/room-showtime-usage.js';
import { SeatShowtimeUsage } from '#/modules/cinemas/ports/seat-showtime-usage.js';
import { MoviesDataModule } from '#/modules/movies/movies-data.module.js';
import { MovieShowtimeUsage } from '#/modules/movies/ports/movie-showtime-usage.js';
import { OnSaleScreenings } from '#/modules/pricing/ports/on-sale-screenings.js';
import { CatalogShowtimesRepository } from './catalog-showtimes.repository.js';
import { OnSaleScreeningsReader } from './on-sale-screenings.reader.js';
import { CatalogPublicScreeningReader } from './public-screening.reader.js';
import { ShowtimeUsageReader } from './showtime-usage.reader.js';
import { ShowtimesRepository } from './showtimes.repository.js';

@Module({
  imports: [CinemasDataModule, MoviesDataModule],
  providers: [
    ShowtimesRepository,
    CatalogShowtimesRepository,
    ShowtimeUsageReader,
    { provide: CinemaShowtimeUsage, useExisting: ShowtimeUsageReader },
    { provide: RoomShowtimeUsage, useExisting: ShowtimeUsageReader },
    { provide: SeatShowtimeUsage, useExisting: ShowtimeUsageReader },
    { provide: MovieShowtimeUsage, useExisting: ShowtimeUsageReader },
    { provide: PublicScreeningReader, useClass: CatalogPublicScreeningReader },
    { provide: OnSaleScreenings, useClass: OnSaleScreeningsReader },
  ],
  exports: [
    ShowtimesRepository,
    CatalogShowtimesRepository,
    CinemaShowtimeUsage,
    RoomShowtimeUsage,
    SeatShowtimeUsage,
    MovieShowtimeUsage,
    PublicScreeningReader,
    OnSaleScreenings,
  ],
})
export class ShowtimesDataModule {}
