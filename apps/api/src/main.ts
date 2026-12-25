import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import { AppLogger } from '@repo/backend';
import { AppModule } from './app.module.js';
import { handleProcessSignals } from './bootstrap/process-lifecycle.js';
import { setupHttp } from './bootstrap/setup-http.js';
import { ConfigService, SERVICE_NAME } from './config/index.js';
import { Database } from './database/database.service.js';
import { buildOpenApiDocument } from './openapi/document.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  bodyParser: false,
  bufferLogs: true,
});
const logger = app.get(AppLogger);
app.useLogger(logger);
handleProcessSignals(app, logger);

await app.get(Database).check();
setupHttp(app);
SwaggerModule.setup('docs', app, buildOpenApiDocument(app), {
  jsonDocumentUrl: 'docs/openapi.json',
});

const { port } = app.get(ConfigService).app;
await app.listen(port);
logger.pino.info(`${SERVICE_NAME} listening on port ${port}`);
