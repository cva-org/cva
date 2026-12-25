import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppLogger } from '@repo/backend';
import { AppModule } from './app.module.js';
import { setupApp } from './app.setup.js';
import { SERVICE_NAME } from './config/constants.js';
import { Env } from './config/env.js';
import { Database } from './database/database.service.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  bodyParser: false,
  bufferLogs: true,
});
setupApp(app);
app.enableShutdownHooks(undefined, { useProcessExit: true });
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
  });
}

await app.get(Database).check();
const { PORT } = app.get(Env);
await app.listen(PORT);
app.get(AppLogger).log(`${SERVICE_NAME} listening on port ${PORT}`);
