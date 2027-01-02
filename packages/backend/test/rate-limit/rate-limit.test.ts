import { Controller, Get, type Provider } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { Request } from 'express';
import { pino } from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clientIpKey, RATE_LIMIT_STORE, RateLimit, RateLimitGuard } from '../../src/index.js';
import { type RedisClient, redisRateLimitStore } from '../../src/redis/index.js';
import { startApp, type TestApp } from '../support/http-app.js';

@Controller()
class LimitedController {
  @Get('login')
  @RateLimit({ name: 'login', limit: 1 })
  login() {
    return 'ok';
  }

  @Get('by-user')
  @RateLimit({ name: 'by-user', limit: 1, key: (req) => String(req.headers['x-user']) })
  byUser() {
    return 'ok';
  }

  @Get('open')
  open() {
    return 'ok';
  }
}

let running: TestApp | undefined;
afterEach(async () => {
  await running?.app.close();
  running = undefined;
});

async function start(...providers: Provider[]) {
  running = await startApp({
    controllers: [LimitedController],
    providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }, ...providers],
  });
  const { baseUrl } = running;
  return (path: string, headers?: Record<string, string>) => fetch(baseUrl + path, { headers });
}

describe('RateLimitGuard', () => {
  it('answers 429 over the limit and tells when to retry', async () => {
    const get = await start();
    expect((await get('/login')).status).toBe(200);

    const limited = await get('/login');
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toMatch(/^\d+$/);
    expect(await limited.json()).toMatchObject({ success: false, code: 'TOO_MANY_REQUESTS' });
  });

  it('counts each route and key on its own, and leaves other routes alone', async () => {
    const get = await start();
    const statuses = [
      await get('/login'),
      await get('/by-user', { 'x-user': 'a' }),
      await get('/by-user', { 'x-user': 'b' }),
      await get('/by-user', { 'x-user': 'a' }),
      await get('/open'),
      await get('/open'),
    ].map((response) => response.status);
    expect(statuses).toEqual([200, 200, 200, 429, 200, 200]);
  });

  it('lets requests through and logs a warning when Redis fails', async () => {
    const failure = new Error('connection lost');
    const broken = { sendCommand: () => Promise.reject(failure) } as unknown as RedisClient;
    const logger = pino({ level: 'silent' });
    const warn = vi.spyOn(logger, 'warn');
    const get = await start({
      provide: RATE_LIMIT_STORE,
      useValue: redisRateLimitStore(broken, 'test', logger),
    });

    expect((await get('/login')).status).toBe(200);
    expect((await get('/login')).status).toBe(200);
    expect(warn).toHaveBeenCalledWith(
      { err: expect.objectContaining({ cause: failure }) as unknown, rateLimit: 'login' },
      expect.stringContaining('allowing request'),
    );
  });
});

it('gives one IPv6 subnet a single key', () => {
  const key = (ip: string) => clientIpKey({ ip } as Request);
  expect(key('2001:db8:1:1::1')).toBe(key('2001:db8:1:2::9'));
  expect(key('10.0.0.1')).not.toBe(key('10.0.0.2'));
});
