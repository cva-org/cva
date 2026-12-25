import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppExceptionFilter, RateLimitGuard, RequestValidationPipe } from '@repo/backend';
import { useTestDatabase } from '@repo/backend/testing';
import type { Role } from '@repo/contracts';
import type { Request, RequestHandler, Response } from 'express';
import { afterAll, beforeAll } from 'vitest';
import { AccessTokenService, AuthGuard, SessionChecker } from '#/common/auth/index.js';
import { MODULE_ERROR_HTTP_STATUS } from '#/common/errors/http-status.js';
import { ResponseEnvelopeInterceptor } from '#/common/responses/index.js';
import { ConfigService } from '#/config/index.js';
import { Database } from '#/database/database.service.js';
import { PricingModule } from '#/modules/pricing/pricing.module.js';
import { ShowtimesModule } from '#/modules/showtimes/showtimes.module.js';
import { createTables } from './tables.js';

const config = {
  auth: {
    jwt: {
      secret: 'test-only-jwt-key-with-at-least-32-characters',
      issuer: 'cinema-test',
      audience: 'cinema-test',
    },
  },
} as unknown as ConfigService;

/** Pricing and showtimes over a real database. Tokens are real; every session is current. */
export function useScheduleApp() {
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
      imports: [SharedModule, PricingModule, ShowtimesModule],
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
  }, 60_000);

  afterAll(async () => {
    await nest?.close();
    await database?.close();
  });

  const db = createTables(() => test.pool);
  const app = (req: IncomingMessage, res: ServerResponse) => {
    (nest.getHttpAdapter().getInstance() as RequestHandler)(
      req as Request,
      res as Response,
      () => undefined,
    );
  };
  /** Staff and managers get some other cinema unless one is given. */
  const bearer = async (role: Role, cinemaId?: string, userId: string = randomUUID()) => {
    const scope = role === 'staff' || role === 'manager' ? (cinemaId ?? randomUUID()) : undefined;
    const token = await tokens.issue({ userId, sessionId: randomUUID(), role, cinemaId: scope });
    return `Bearer ${token}`;
  };
  /** Saves the account, so audit entries have an actor. */
  const savedBearer = async (role: Role, cinemaId?: string) => {
    const id = randomUUID();
    await db('users').insert({
      id,
      email: `${id}@example.com`,
      full_name: role,
      role,
      cinema_id: cinemaId ?? null,
    });
    return bearer(role, cinemaId, id);
  };

  return {
    db,
    app,
    bearer,
    savedBearer,
    get: <T>(token: abstract new (...args: never[]) => T): T =>
      nest.get<T>(token as never, { strict: false }),
    raw: (sql: string) => test.pool.query(sql),
    get database() {
      return database;
    },
    get pool() {
      return test.pool;
    },
    async auditActions(targetId: string) {
      return db('audit_logs').where({ target_id: targetId }).orderBy('created_at').pluck('action');
    },
  };
}
