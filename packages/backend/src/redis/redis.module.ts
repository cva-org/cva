import {
  type DynamicModule,
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { AppLogger } from '../logger/app-logger.js';
import { RATE_LIMIT_STORE } from '../rate-limit/rate-limit.guard.js';
import { connectRedis, createRedis, type RedisClient, redisRateLimitStore } from './redis.js';

export const REDIS = Symbol('REDIS');

export type RedisModuleOptions<T> = {
  /** Prefix of every rate-limit key. */
  service: string;
  inject: (new (...args: never[]) => T)[];
  url: (config: T) => string;
  /** Startup fails when Redis is not reachable within this time. Default 10 seconds. */
  connectTimeoutMs?: number;
};

/** Global: exports the connected client as `REDIS` and the shared `RATE_LIMIT_STORE`. */
@Global()
@Module({})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: RedisClient) {}

  static forRootAsync<T>({
    service,
    inject,
    url,
    connectTimeoutMs,
  }: RedisModuleOptions<T>): DynamicModule {
    return {
      module: RedisModule,
      providers: [
        {
          provide: REDIS,
          inject: [AppLogger, ...inject],
          useFactory: async (logger: AppLogger, config: T) => {
            const client = createRedis({ REDIS_URL: url(config) }, logger.pino);
            await connectRedis(client, connectTimeoutMs);
            return client;
          },
        },
        {
          provide: RATE_LIMIT_STORE,
          inject: [REDIS, AppLogger],
          useFactory: (client: RedisClient, logger: AppLogger) =>
            redisRateLimitStore(client, service, logger.pino),
        },
      ],
      exports: [REDIS, RATE_LIMIT_STORE],
    };
  }

  // The last shutdown phase: requests and jobs are done by then.
  async onApplicationShutdown(): Promise<void> {
    if (this.redis.isOpen) await this.redis.close();
  }
}
