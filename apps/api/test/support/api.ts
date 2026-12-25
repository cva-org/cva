import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createTestDatabase } from '@repo/backend/testing';
import { generateKeyPairSync } from 'node:crypto';
import { vi } from 'vitest';
import { setupHttp } from '#/bootstrap/setup-http.js';
import { NotificationClient } from '#/clients/notification.client.js';
import { ConfigService, loadEnv } from '#/config/index.js';

export type TestApi = {
  app: NestExpressApplication;
  /** Emails the API tried to send. */
  sendEmail: ReturnType<typeof vi.fn>;
  close: () => Promise<void>;
};

/** The whole API on a database of its own. Needs `pnpm docker:infra`. */
export async function createTestApi(): Promise<TestApi> {
  const redisUrl = process.env.TEST_REDIS_URL ?? 'redis://localhost:6389/1';
  const database = await createTestDatabase();
  const servicePrivateKey = generateKeyPairSync('ed25519')
    .privateKey.export({ type: 'pkcs8', format: 'der' })
    .toString('base64');
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: database.url,
    REDIS_URL: redisUrl,
    JWT_SECRET: 'test-jwt-secret-of-at-least-32-characters',
    AUTH_OTP_SECRET: 'test-otp-secret-of-at-least-32-characters',
    SERVICE_PRIVATE_KEY: servicePrivateKey,
  });

  // The database module reads its URL from the environment.
  vi.stubEnv('DATABASE_URL', database.url);
  const { AppModule } = await import('#/app.module.js');
  const sendEmail = vi.fn(async () => undefined);
  const testing = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService(env))
    .overrideProvider(NotificationClient)
    .useValue({ send: sendEmail })
    .compile();
  const app = testing.createNestApplication<NestExpressApplication>({ bodyParser: false });
  setupHttp(app);
  await app.init();

  return {
    app,
    sendEmail,
    close: async () => {
      await app.close();
      await database.drop();
      vi.unstubAllEnvs();
    },
  };
}
