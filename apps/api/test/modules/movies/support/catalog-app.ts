import { Global, Module, type Type } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppExceptionFilter, RateLimitGuard, RequestValidationPipe } from '@repo/backend';
import { useTestDatabase } from '@repo/backend/testing';
import type { Role } from '@repo/contracts';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { afterAll, beforeAll } from 'vitest';
import { AccessTokenService, AuthGuard, SessionChecker } from '#/common/auth/index.js';
import { MODULE_ERROR_HTTP_STATUS } from '#/common/errors/http-status.js';
import { ResponseEnvelopeInterceptor } from '#/common/responses/index.js';
import { ConfigService } from '#/config/index.js';
import { Database } from '#/database/database.service.js';
import { createTables } from './tables.js';

const config = {
  auth: {
    jwt: {
      secret: 'test-only-jwt-key-with-at-least-32-characters',
      issuer: 'cinema-test',
      audience: 'cinema-test',
    },
  },
  tmdb: { accessToken: undefined, timeoutMs: 1000 },
} as unknown as ConfigService;

/** One module over a real database. Tokens are real; every session counts as current. */
export function useCatalogApp(module: Type<unknown>) {
  const test = useTestDatabase('api');
  const tokens = new AccessTokenService(config);
  let nest: NestExpressApplication;
  let database: Database;

  beforeAll(async () => {
    database = Database.connect(test.url);
    const shared = [
      { provide: ConfigService, useValue: config },
      { provide: Database, useValue: database },
      { provide: AccessTokenService, useValue: tokens },
      { provide: SessionChecker, useValue: { isCurrent: () => Promise.resolve(true) } },
    ];
    @Global()
    @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
    class SharedModule {}

    const testing = await Test.createTestingModule({
      imports: [SharedModule, module],
      providers: [
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: RateLimitGuard },
        { provide: APP_PIPE, useClass: RequestValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
        { provide: APP_FILTER, useValue: new AppExceptionFilter(MODULE_ERROR_HTTP_STATUS) },
      ],
    }).compile();
    nest = testing.createNestApplication<NestExpressApplication>({ logger: false });
    nest.setGlobalPrefix('api/v1');
    await nest.init();
  });

  afterAll(async () => {
    await nest?.close();
    await database?.close();
  });

  const db = createTables(() => test.pool);
  const app = (req: IncomingMessage, res: ServerResponse): void => {
    const handle = nest.getHttpAdapter().getInstance() as (
      req: IncomingMessage,
      res: ServerResponse,
    ) => void;
    handle(req, res);
  };

  const bearer = async (role: Role, cinemaId?: string, userId: string = randomUUID()) =>
    `Bearer ${await tokens.issue({ userId, sessionId: randomUUID(), role, cinemaId })}`;

  return {
    db,
    app,
    bearer,
    get database() {
      return database;
    },
    /** A saved admin, so audit entries have an actor. */
    async adminBearer() {
      const id = randomUUID();
      await db('users').insert({
        id,
        email: `${id}@example.com`,
        full_name: 'Admin',
        role: 'admin',
      });
      return bearer('admin', undefined, id);
    },
    async auditActions(targetId: string) {
      const rows = await db('audit_logs').where({ target_id: targetId }).rows('created_at');
      return rows.map((row) => row.action);
    },
  };
}
