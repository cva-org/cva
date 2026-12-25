import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import {
  AppExceptionFilter,
  AppLogger,
  createLogger,
  LoggerModule,
  RateLimitGuard,
  RequestValidationPipe,
} from '@repo/backend';
import { RedisModule } from '@repo/backend/redis';
import { AccessTokenModule, AuthGuard } from '#/common/auth/index.js';
import { MODULE_ERROR_HTTP_STATUS } from '#/common/errors/http-status.js';
import { ResponseEnvelopeInterceptor } from '#/common/responses/index.js';
import { ConfigModule, ConfigService, SERVICE_NAME } from '#/config/index.js';
import { DatabaseModule } from '#/database/database.module.js';
import { HealthController } from '#/health/health.controller.js';
import { AuditLogsModule } from '#/modules/audit-logs/audit-logs.module.js';
import { AuthModule } from '#/modules/auth/auth.module.js';
import { CinemasModule } from '#/modules/cinemas/cinemas.module.js';
import { ConcessionsModule } from '#/modules/concessions/concessions.module.js';
import { MoviesModule } from '#/modules/movies/movies.module.js';
import { PricingModule } from '#/modules/pricing/pricing.module.js';
import { ShowtimesModule } from '#/modules/showtimes/showtimes.module.js';
import { UsersModule } from '#/modules/users/users.module.js';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      create: ({ env }) => new AppLogger(createLogger(env, SERVICE_NAME)),
    }),
    DatabaseModule,
    RedisModule.forRootAsync({
      service: SERVICE_NAME,
      inject: [ConfigService],
      url: ({ env }) => env.REDIS_URL,
    }),
    AccessTokenModule,
    AuditLogsModule,
    AuthModule,
    UsersModule,
    CinemasModule,
    ConcessionsModule,
    MoviesModule,
    PricingModule,
    ShowtimesModule,
  ],
  controllers: [HealthController],
  providers: [
    // Order matters: access first, then the per-route limits that key on the caller.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_PIPE, useClass: RequestValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_FILTER, useValue: new AppExceptionFilter(MODULE_ERROR_HTTP_STATUS) },
  ],
})
export class AppModule {}
