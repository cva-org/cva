import 'reflect-metadata';
import { mkdir, writeFile } from 'node:fs/promises';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '#/app.module.js';
import { SURFACES } from '#/common/openapi/surface.decorator.js';
import { API_PREFIX } from '#/config/constants.js';
import { buildOpenApiDocument } from './document.js';
import { splitBySurface, withoutSurfaces } from './split-document.js';

const OUTPUT = new URL('../../openapi/', import.meta.url);

/** Two DTOs with one name overwrite each other, and Swagger only warns about it. */
class StrictLogger extends ConsoleLogger {
  readonly problems: string[] = [];

  override warn(message: unknown, ...rest: unknown[]) {
    this.problems.push(String(message));
    super.warn(message, ...rest);
  }

  override error(message: unknown, ...rest: unknown[]) {
    this.problems.push(String(message));
    super.error(message, ...rest);
  }
}

// Preview mode creates no provider, so neither the environment nor the database is needed.
const logger = new StrictLogger('openapi', { logLevels: ['warn', 'error'] });
const app = await NestFactory.create(AppModule, { preview: true, logger, abortOnError: false });
app.setGlobalPrefix(API_PREFIX, { exclude: ['health'] });
const document = buildOpenApiDocument(app);
if (logger.problems.some((message) => message.includes('Duplicate DTO'))) process.exit(1);

await mkdir(OUTPUT, { recursive: true });
const write = (name: string, content: unknown) =>
  writeFile(new URL(`${name}.json`, OUTPUT), `${JSON.stringify(content, null, 2)}\n`);
await write('openapi', withoutSurfaces(document));
for (const surface of SURFACES) await write(surface, splitBySurface(document, surface));
console.log(`Wrote ${Object.keys(document.paths).length} paths to ${OUTPUT.pathname}`);
process.exit(0);
