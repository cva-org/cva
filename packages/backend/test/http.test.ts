import { Body, Controller, Get, type INestApplication, Post, UseGuards } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsString, ValidateNested } from 'class-validator';
import { generateKeyPairSync } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AppException,
  AppExceptionFilter,
  bodyParserErrorHandler,
  createServiceTokenSigner,
  NoStore,
  RateLimit,
  RateLimitGuard,
  RejectUnknown,
  RequestValidationPipe,
  SERVICE_TOKEN_OPTIONS,
  ServiceScope,
  ServiceTokenGuard,
} from '../src/index.js';

class SeatDto {
  @IsInt()
  row!: number;
}

class LooseDto {
  @IsString()
  name!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeatDto)
  seats!: SeatDto[];
}

@RejectUnknown()
class StrictDto {
  @IsString()
  name!: string;
}

class SeatTakenException extends AppException {
  readonly code = 'SEAT.TAKEN';
}

const databaseFailure = (sqlState: string) =>
  Object.assign(new Error('wrapped'), {
    cause: Object.assign(new Error('secret row value'), { sqlState, constraint: 'seats_pkey' }),
  });

@Controller()
class TestController {
  @Post('loose')
  loose(@Body() body: LooseDto) {
    return body;
  }

  @Post('strict')
  strict(@Body() body: StrictDto) {
    return body;
  }

  @Get('module-error')
  moduleError() {
    throw new SeatTakenException('Seat taken', { retryAfterSeconds: 1.2 });
  }

  @Get('duplicate')
  duplicate() {
    throw databaseFailure('23505');
  }

  @Get('crash')
  crash() {
    throw new Error('secret');
  }

  @Get('limited')
  @NoStore()
  @RateLimit({ name: 'limited', limit: 1 })
  limited() {
    return 'ok';
  }

  @Get('internal')
  @UseGuards(ServiceTokenGuard)
  @ServiceScope('emails:send')
  internal() {
    return 'ok';
  }
}

const { privateKey, publicKey } = generateKeyPairSync('ed25519');

describe('shared HTTP behaviour', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const testing = await Test.createTestingModule({
      controllers: [TestController],
      providers: [
        { provide: APP_GUARD, useClass: RateLimitGuard },
        { provide: APP_PIPE, useClass: RequestValidationPipe },
        { provide: APP_FILTER, useValue: new AppExceptionFilter({ 'SEAT.TAKEN': 409 }) },
        {
          provide: SERVICE_TOKEN_OPTIONS,
          useValue: { audience: 'notification', trustedKeys: { api: publicKey } },
        },
      ],
    }).compile();
    const express = testing.createNestApplication<NestExpressApplication>({ bodyParser: false });
    express.useBodyParser('json', { limit: '1kb' });
    express.use(bodyParserErrorHandler);
    app = await express.init();
  });

  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());

  it('strips unknown fields and reports dotted paths', async () => {
    const ok = await http()
      .post('/loose')
      .send({ name: 'a', extra: 1, seats: [{ row: 1, extra: 1 }] });
    expect(ok.body).toEqual({ name: 'a', seats: [{ row: 1 }] });

    const bad = await http()
      .post('/loose')
      .send({ name: 'a', seats: [{ row: 'x' }] });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({
      success: false,
      code: 'VALIDATION',
      message: 'Validation failed',
      errors: [{ field: 'seats.0.row', code: 'isInt' }],
    });
  });

  it('rejects unknown fields where asked', async () => {
    const { status, body } = await http().post('/strict').send({ name: 'a', extra: 1 });
    expect(status).toBe(400);
    expect(body.errors).toEqual([
      { field: 'extra', message: 'Unknown field', code: 'unrecognized_keys' },
    ]);
  });

  it('treats a missing body as an empty one', async () => {
    const { status, body } = await http().post('/strict');
    expect(status).toBe(400);
    expect(body.errors).toHaveLength(1);
  });

  it.each([
    ['{', 400, 'BAD_REQUEST', 'Malformed JSON body'],
    [JSON.stringify({ name: 'x'.repeat(2000) }), 413, 'PAYLOAD_TOO_LARGE', 'Payload too large'],
  ])('answers body parser errors', async (text, status, code, message) => {
    const response = await http().post('/strict').type('json').send(text);
    expect(response.status).toBe(status);
    expect(response.body).toMatchObject({ code, message });
  });

  it('maps module, database and unknown errors', async () => {
    const taken = await http().get('/module-error');
    expect([taken.status, taken.body.code, taken.headers['retry-after']]).toEqual([
      409,
      'SEAT.TAKEN',
      '2',
    ]);

    const duplicate = await http().get('/duplicate');
    expect([duplicate.status, duplicate.body.message]).toEqual([409, 'Resource already exists']);

    const crash = await http().get('/crash');
    expect([crash.status, crash.body.code]).toEqual([500, 'INTERNAL']);
    expect(crash.text).not.toContain('secret');

    const missing = await http().get('/nowhere');
    expect([missing.status, missing.body.message]).toEqual([404, 'Route not found']);
  });

  it('limits a route and tells when to retry', async () => {
    expect((await http().get('/limited')).status).toBe(200);
    const limited = await http().get('/limited');
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('TOO_MANY_REQUESTS');
    expect(limited.headers['retry-after']).toBe('60');
  });

  it('accepts only a trusted service token', async () => {
    const refused = await http().get('/internal');
    expect([refused.status, refused.headers['www-authenticate']]).toEqual([401, 'Bearer']);

    const token = await createServiceTokenSigner('api', privateKey)('notification', 'emails:send');
    const accepted = await http().get('/internal').set('Authorization', `Bearer ${token}`);
    expect(accepted.status).toBe(200);

    const other = await createServiceTokenSigner('api', privateKey)('api', 'emails:send');
    expect((await http().get('/internal').set('Authorization', `Bearer ${other}`)).status).toBe(
      401,
    );
  });
});
