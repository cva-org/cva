import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppLogger, createLogger, createServiceTokenSigner } from '@repo/backend';
import { generateKeyPairSync } from 'node:crypto';
import { AppModule } from '#/app.module.js';
import { setupApp } from '#/app.setup.js';
import { SERVICE_NAME } from '#/config/constants.js';
import { Env, loadEnv } from '#/config/env.js';
import { Database } from '#/database/database.service.js';
import { Mailer } from '#/mail/mailer.js';
import { EmailsRepository } from '#/modules/emails/emails.repository.js';
import { createFakeEmailsRepository } from './fakes/emails.repository.js';
import { createFakeMailer } from './fakes/mailer.js';

const apiKeys = generateKeyPairSync('ed25519');
export const apiPublicKey = apiKeys.publicKey
  .export({ type: 'spki', format: 'der' })
  .toString('base64');
export const signAsApi = createServiceTokenSigner('api', apiKeys.privateKey);

export const silentLogger = new AppLogger(
  createLogger({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }, SERVICE_NAME),
);

export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgres://notification:notification@localhost:5432/cinema_test',
    API_SERVICE_PUBLIC_KEY: apiPublicKey,
    ...overrides,
  });
}

export type TestAppOptions = {
  env?: Record<string, string>;
  mailer?: Mailer;
  /** With a database the real repository runs; without one, an in-memory fake. */
  database?: Database;
};

export async function createTestApp({
  env,
  mailer = createFakeMailer(),
  database,
}: TestAppOptions = {}): Promise<NestExpressApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Env)
    .useValue(testEnv(env))
    .overrideProvider(Mailer)
    .useValue(mailer)
    .overrideProvider(Database)
    .useValue(database ?? {});
  if (!database) builder.overrideProvider(EmailsRepository).useValue(createFakeEmailsRepository());

  const app = (await builder.compile()).createNestApplication<NestExpressApplication>({
    bodyParser: false,
  });
  setupApp(app);
  await app.init();
  return app;
}
