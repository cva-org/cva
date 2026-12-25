import { Controller, Get } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { createLogger } from '../src/logger/index.js';
import { RATE_LIMIT_STORE, RateLimit, RateLimitGuard } from '../src/rate-limit/index.js';
import { type RedisClient, redisRateLimitStore } from '../src/redis/index.js';

@Controller()
class LimitedController {
  @Get()
  @RateLimit({ name: 'broken', limit: 1 })
  read() {
    return 'ok';
  }
}

it('lets requests through and logs a warning when Redis fails', async () => {
  const failure = new Error('connection lost');
  const broken = { sendCommand: () => Promise.reject(failure) } as unknown as RedisClient;
  const logger = createLogger({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }, 'test');
  const warn = vi.spyOn(logger, 'warn');
  const testing = await Test.createTestingModule({
    controllers: [LimitedController],
    providers: [
      { provide: APP_GUARD, useClass: RateLimitGuard },
      { provide: RATE_LIMIT_STORE, useValue: redisRateLimitStore(broken, 'test', logger) },
    ],
  }).compile();
  const app = testing.createNestApplication({ logger: false });
  await app.init();
  try {
    expect((await request(app.getHttpServer()).get('/')).status).toBe(200);
    expect((await request(app.getHttpServer()).get('/')).status).toBe(200);
    expect(warn).toHaveBeenCalledWith(
      { err: expect.objectContaining({ cause: failure }) as unknown, rateLimit: 'broken' },
      expect.stringContaining('allowing request'),
    );
  } finally {
    await app.close();
  }
});
