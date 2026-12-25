import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  AppExceptionFilter,
  AppLogger,
  createLogger,
  LoggerModule,
  RateLimitGuard,
  RequestValidationPipe,
} from '@repo/backend';
import { RedisModule } from '@repo/backend/redis';
import { isCinemaRole, type Role } from '@repo/contracts';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { setupHttp } from '#/bootstrap/setup-http.js';
import { NotificationClient } from '#/clients/notification.client.js';
import { AccessTokenModule, AccessTokenService, AuthGuard } from '#/common/auth/index.js';
import { MODULE_ERROR_HTTP_STATUS } from '#/common/errors/http-status.js';
import { ResponseEnvelopeInterceptor } from '#/common/responses/index.js';
import { ConfigModule, ConfigService, loadEnv, SERVICE_NAME } from '#/config/index.js';
import { DatabaseModule } from '#/database/database.module.js';
import { AuditLogsModule } from '#/modules/audit-logs/audit-logs.module.js';
import { AuthModule } from '#/modules/auth/auth.module.js';
import { UsersModule } from '#/modules/users/users.module.js';
import { insertRow } from './rows.js';

export const WEB_ORIGIN = 'http://localhost:4000';

export type SentEmail = { template: string; to: string; data: { code: string } };

/** The API with only the modules users and audit logs need. */
export async function createUsersApp(databaseUrl: string) {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: databaseUrl,
    REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6389/1',
    JWT_SECRET: 'test-only-jwt-key-with-at-least-32-characters',
    AUTH_OTP_SECRET: 'test-only-otp-key-with-at-least-32-characters',
    SERVICE_PRIVATE_KEY: generateKeyPairSync('ed25519')
      .privateKey.export({ type: 'pkcs8', format: 'der' })
      .toString('base64'),
    RATE_LIMIT_PER_MINUTE: '10000',
    TRUST_PROXY: '1',
  });
  const emails: SentEmail[] = [];
  const mailer = { accepts: true };

  const testing = await Test.createTestingModule({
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
    ],
    providers: [
      { provide: APP_GUARD, useClass: AuthGuard },
      { provide: APP_GUARD, useClass: RateLimitGuard },
      { provide: APP_PIPE, useClass: RequestValidationPipe },
      { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
      { provide: APP_FILTER, useValue: new AppExceptionFilter(MODULE_ERROR_HTTP_STATUS) },
    ],
  })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService(loadEnv()))
    .overrideProvider(NotificationClient)
    .useValue({
      send: async (email: SentEmail) => {
        emails.push(email);
        return mailer.accepts ? { id: randomUUID() } : undefined;
      },
    })
    .compile();

  const app = testing.createNestApplication<NestExpressApplication>({
    bodyParser: false,
    logger: false,
  });
  setupHttp(app);
  await app.init();

  const tokens = app.get(AccessTokenService);
  /** A token whose session does not exist: enough for routes without a permission. */
  const bearer = async (role: Role, userId: string = randomUUID()) =>
    `Bearer ${await tokens.issue({
      userId,
      sessionId: randomUUID(),
      role,
      cinemaId: isCinemaRole(role) ? randomUUID() : undefined,
    })}`;
  const adminBearer = async (pool: Pool, userId: string) => {
    const sessionId = randomUUID();
    const later = new Date(Date.now() + 600_000);
    await insertRow(pool, 'auth_sessions', {
      id: sessionId,
      user_id: userId,
      remember: false,
      last_refreshed_at: new Date(),
      idle_expires_at: later,
      absolute_expires_at: later,
    });
    return `Bearer ${await tokens.issue({ userId, sessionId, role: 'admin' })}`;
  };
  return { app, server: app.getHttpServer(), emails, mailer, bearer, adminBearer };
}

export type UsersApp = Awaited<ReturnType<typeof createUsersApp>>;
