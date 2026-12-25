import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  AppExceptionFilter,
  AppLogger,
  createHttpLogger,
  createLogger,
  RATE_LIMIT_STORE,
  RateLimitGuard,
  type RateLimitStore,
  RequestValidationPipe,
} from '@repo/backend';
import { createRedis, REDIS } from '@repo/backend/redis';
import cookieParser from 'cookie-parser';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import { NotificationClient } from '#/clients/notification.client.js';
import { AccessTokenModule, AuthGuard } from '#/common/auth/index.js';
import { ResponseEnvelopeInterceptor } from '#/common/responses/index.js';
import { ConfigService } from '#/config/config.service.js';
import { loadEnv } from '#/config/env.js';
import { Database } from '#/database/database.service.js';
import { AUTH_ERROR_HTTP_STATUS } from '#/modules/auth/auth.errors.js';
import { AuthModule } from '#/modules/auth/auth.module.js';
import { GoogleIdTokenVerifier } from '#/modules/auth/google-id-token.verifier.js';
import type { AuthEmailInput } from '#/modules/auth/ports/auth-mailer.js';
import { USER_ERROR_HTTP_STATUS } from '#/modules/users/users.errors.js';
import { TEST_OTP_SECRET, TEST_REDIS_URL } from './constants.js';

const servicePrivateKey = generateKeyPairSync('ed25519')
  .privateKey.export({ type: 'pkcs8', format: 'der' })
  .toString('base64');

export function testConfig(databaseUrl = 'postgres://api:api@127.0.0.1:55432/cinema') {
  return new ConfigService(
    loadEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: databaseUrl,
      REDIS_URL: TEST_REDIS_URL,
      JWT_SECRET: 'test-only-jwt-key-with-at-least-32-characters',
      AUTH_OTP_SECRET: TEST_OTP_SECRET,
      SERVICE_PRIVATE_KEY: servicePrivateKey,
      TRUST_PROXY: '1',
    }),
  );
}

/** The auth module over a real database and Redis; only the email and Google calls are faked. */
export async function createAuthApp(databaseUrl: string, rateLimitStore?: RateLimitStore) {
  const config = testConfig(databaseUrl);
  const logger = createLogger({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }, 'test');
  const redis = createRedis({ REDIS_URL: TEST_REDIS_URL }, logger);
  await redis.connect();
  const database = Database.connect(databaseUrl);
  const sent: AuthEmailInput[] = [];
  const send = vi.fn(async (input: AuthEmailInput): Promise<{ id: string } | undefined> => {
    sent.push(input);
    return { id: randomUUID() };
  });
  const verifyGoogle = vi.fn<GoogleIdTokenVerifier['verify']>();

  const shared = [
    { provide: ConfigService, useValue: config },
    { provide: Database, useValue: database },
    { provide: REDIS, useValue: redis },
    { provide: AppLogger, useValue: new AppLogger(logger) },
    ...(rateLimitStore ? [{ provide: RATE_LIMIT_STORE, useValue: rateLimitStore }] : []),
  ];
  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const testing = await Test.createTestingModule({
    imports: [SharedModule, AccessTokenModule, AuthModule],
    providers: [
      { provide: APP_GUARD, useClass: AuthGuard },
      { provide: APP_GUARD, useClass: RateLimitGuard },
      { provide: APP_PIPE, useClass: RequestValidationPipe },
      { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
      {
        provide: APP_FILTER,
        useValue: new AppExceptionFilter({ ...AUTH_ERROR_HTTP_STATUS, ...USER_ERROR_HTTP_STATUS }),
      },
    ],
  })
    .overrideProvider(NotificationClient)
    .useValue({ send })
    .overrideProvider(GoogleIdTokenVerifier)
    .useValue({ verify: verifyGoogle })
    .compile();

  const app = testing.createNestApplication<NestExpressApplication>({ logger: false });
  app.set('trust proxy', config.app.trustProxy);
  app.use(createHttpLogger(logger), cookieParser());
  app.setGlobalPrefix('api/v1');
  await app.init();

  return {
    app,
    server: app.getHttpServer(),
    database,
    redis,
    sent,
    send,
    verifyGoogle,
    close: async () => {
      await app.close();
      if (redis.isOpen) await redis.close();
    },
  };
}

export type AuthApp = Awaited<ReturnType<typeof createAuthApp>>;
