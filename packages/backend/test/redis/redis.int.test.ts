import { Module } from '@nestjs/common';
// Loaded here, otherwise Nest loads it inside the first test and uses up its time.
import '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppLogger, LoggerModule, RATE_LIMIT_STORE } from '../../src/index.js';
import {
  connectRedis,
  createRedis,
  REDIS,
  type RedisClient,
  RedisModule,
  redisRateLimitStore,
} from '../../src/redis/index.js';

const url = process.env.TEST_REDIS_URL;
if (!url) throw new Error('Set TEST_REDIS_URL to run the Redis tests');

const logger = pino({ level: 'silent' });
const windowMs = 300;

describe('redisRateLimitStore', () => {
  // Two clients stand for two instances of one service.
  let first: RedisClient;
  let second: RedisClient;

  beforeAll(async () => {
    first = createRedis({ REDIS_URL: url }, logger);
    second = createRedis({ REDIS_URL: url }, logger);
    await Promise.all([first.connect(), second.connect()]);
  });
  afterAll(() => Promise.all([first.close(), second.close()]));

  async function open(client: RedisClient, prefix: string, name = 'login') {
    const { store } = redisRateLimitStore(client, prefix, logger)(name);
    await store.init?.({ windowMs } as Parameters<NonNullable<typeof store.init>>[0]);
    return store;
  }

  it('shares a counter between instances and separates names and services', async () => {
    const prefix = randomUUID();
    const a = await open(first, prefix);
    const b = await open(second, prefix);
    expect((await a.increment('ip')).totalHits).toBe(1);
    expect((await b.increment('ip')).totalHits).toBe(2);

    expect((await (await open(first, prefix, 'otp')).increment('ip')).totalHits).toBe(1);
    expect((await (await open(first, randomUUID())).increment('ip')).totalHits).toBe(1);
  });

  it('starts again after the window', async () => {
    const store = await open(first, randomUUID());
    await store.increment('ip');
    expect((await store.increment('ip')).totalHits).toBe(2);
    await setTimeout(windowMs * 2);
    expect((await store.increment('ip')).totalHits).toBe(1);
  });

  it('counts again once Redis is reachable after a failed start', async () => {
    const client = createRedis({ REDIS_URL: url }, logger);
    const { store } = redisRateLimitStore(client, randomUUID(), logger)('login');
    const init = store.init?.({ windowMs } as Parameters<NonNullable<typeof store.init>>[0]);
    await expect(Promise.resolve(init)).rejects.toThrow();
    await expect(Promise.resolve(store.increment('ip'))).rejects.toThrow();

    await connectRedis(client);
    expect((await store.increment('ip')).totalHits).toBe(1);
    await client.close();
  });
});

describe('RedisModule', () => {
  it('connects on start and disconnects on shutdown', async () => {
    class Config {
      readonly redisUrl = url as string;
    }
    @Module({ providers: [Config], exports: [Config] })
    class ConfigModule {}

    const redisModule = RedisModule.forRootAsync({
      service: 'api',
      inject: [Config],
      url: (config: Config) => config.redisUrl,
    });
    const loggerModule = LoggerModule.forRootAsync({
      inject: [],
      create: () => new AppLogger(logger),
    });
    const testing = await Test.createTestingModule({
      imports: [loggerModule, { ...redisModule, imports: [ConfigModule] }],
    }).compile();
    const client = testing.get<RedisClient>(REDIS);
    expect(await client.ping()).toBe('PONG');
    expect(testing.get(RATE_LIMIT_STORE)).toBeTypeOf('function');

    await testing.close();
    expect(client.isOpen).toBe(false);
  });
});
