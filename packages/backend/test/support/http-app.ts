import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  type INestApplication,
  type ModuleMetadata,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ErrorResponse } from '@repo/contracts';
import type { Response } from 'express';
import type { AddressInfo } from 'node:net';
import { AppException, COMMON_ERROR_HTTP_STATUS } from '../../src/index.js';

/** Minimal stand-in: the real filter belongs to the API skeleton. */
@Catch(AppException)
class EnvelopeFilter implements ExceptionFilter<AppException> {
  catch(error: AppException, host: ArgumentsHost) {
    const statuses: Record<string, number> = COMMON_ERROR_HTTP_STATUS;
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(statuses[error.code] ?? 500)
      .json(new ErrorResponse(error.code, error.message, error.details));
  }
}

export type TestApp = { app: INestApplication; baseUrl: string };

export async function startApp({
  controllers,
  providers = [],
}: Pick<ModuleMetadata, 'controllers' | 'providers'>): Promise<TestApp> {
  const testing = await Test.createTestingModule({
    controllers,
    providers: [...providers, { provide: APP_FILTER, useClass: EnvelopeFilter }],
  }).compile();
  const app = testing.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as AddressInfo;
  return { app, baseUrl: `http://127.0.0.1:${port}` };
}
