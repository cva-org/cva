import { Module } from '@nestjs/common';
import { ConfigService } from '#/config/index.js';
import { AuditLogsModule } from '#/modules/audit-logs/audit-logs.module.js';
import { ShowtimesDataModule } from '#/modules/showtimes/showtimes-data.module.js';
import { AdminMovieImportsController } from './admin-movie-imports.controller.js';
import { AdminMovieVersionsController } from './admin-movie-versions.controller.js';
import { AdminMoviesController } from './admin-movies.controller.js';
import { CatalogMoviesController } from './catalog-movies.controller.js';
import { CatalogMoviesRepository } from './catalog-movies.repository.js';
import { CatalogMoviesService } from './catalog-movies.service.js';
import { MovieVersionsOfMovieController } from './movie-versions-of-movie.controller.js';
import { MovieVersionsRepository } from './movie-versions.repository.js';
import { MovieVersionsService } from './movie-versions.service.js';
import { MoviesRepository } from './movies.repository.js';
import { MoviesService } from './movies.service.js';
import { MovieImportsService } from './tmdb/movie-imports.service.js';
import { TmdbClient } from './tmdb/tmdb.client.js';

@Module({
  imports: [AuditLogsModule, ShowtimesDataModule],
  controllers: [
    AdminMoviesController,
    MovieVersionsOfMovieController,
    AdminMovieVersionsController,
    AdminMovieImportsController,
    CatalogMoviesController,
  ],
  providers: [
    MoviesRepository,
    MovieVersionsRepository,
    CatalogMoviesRepository,
    MoviesService,
    MovieVersionsService,
    CatalogMoviesService,
    MovieImportsService,
    {
      provide: TmdbClient,
      inject: [ConfigService],
      useFactory: ({ tmdb }: ConfigService) => new TmdbClient(tmdb),
    },
  ],
})
export class MoviesModule {}
