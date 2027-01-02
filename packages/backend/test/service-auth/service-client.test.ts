import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  Redirect,
  Res,
  UseGuards,
} from '@nestjs/common';
import { SuccessResponse } from '@repo/contracts';
import { IsOptional, IsString } from 'class-validator';
import type { Response } from 'express';
import { generateKeyPairSync, type KeyObject } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, expectTypeOf, it } from 'vitest';
import {
  ConflictException,
  createServiceClient,
  createServiceTokenSigner,
  GatewayTimeoutException,
  SERVICE_TOKEN_OPTIONS,
  ServiceCallException,
  type ServiceClientOptions,
  type ServiceRequest,
  ServiceScope,
  ServiceTokenGuard,
  ServiceUnavailableException,
} from '../../src/index.js';
import { startApp, type TestApp } from '../support/http-app.js';

class EmailDto {
  @IsString()
  to!: string;

  @IsOptional()
  @IsString()
  requestId?: string;
}

@Controller('api/v1/internal')
@UseGuards(ServiceTokenGuard)
class InternalController {
  @Post('emails')
  @HttpCode(202)
  @ServiceScope('emails:send')
  send(@Body() body: { to: string }, @Headers('x-request-id') requestId?: string) {
    return SuccessResponse.of({ to: body.to, requestId });
  }

  @Get('emails')
  @ServiceScope('emails:send')
  find(@Query() query: Record<string, string>) {
    return SuccessResponse.of({ to: JSON.stringify(query) });
  }

  @Get('conflict')
  @ServiceScope('emails:send')
  conflict() {
    throw new ConflictException({ message: 'Already sent' });
  }

  @Get('slow')
  @ServiceScope('emails:send')
  async slow() {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return SuccessResponse.of({ to: 'late' });
  }

  @Get('wrong-data')
  @ServiceScope('emails:send')
  wrongData() {
    return SuccessResponse.of({ to: 42 });
  }

  @Get('wrong-envelope')
  @ServiceScope('emails:send')
  wrongEnvelope() {
    return { to: 'a@cva.test' };
  }

  @Delete('emails')
  @HttpCode(204)
  @ServiceScope('emails:send')
  remove() {}

  @Get('null-data')
  @ServiceScope('emails:send')
  nullData() {
    return SuccessResponse.of(null);
  }

  @Get('list')
  @ServiceScope('emails:send')
  list() {
    return SuccessResponse.of([{ to: 'a@cva.test' }]);
  }

  @Get('html')
  @ServiceScope('emails:send')
  html(@Res() res: Response) {
    res.status(502).type('html').send('<html>Bad Gateway</html>');
  }

  @Get('moved')
  @ServiceScope('emails:send')
  @Redirect('/api/v1/internal/emails')
  moved() {}

  @Get('no-scope')
  noScope() {
    return SuccessResponse.of({ to: 'never' });
  }
}

const api = generateKeyPairSync('ed25519');
const stranger = generateKeyPairSync('ed25519');

describe('createServiceClient', () => {
  let running: TestApp;
  let baseUrl: string;

  beforeAll(async () => {
    running = await startApp({
      controllers: [InternalController],
      providers: [
        {
          provide: SERVICE_TOKEN_OPTIONS,
          useValue: { audience: 'notification', trustedKeys: { api: api.publicKey } },
        },
      ],
    });
    baseUrl = `${running.baseUrl}/api/v1`;
  });
  afterAll(() => running.app.close());

  const clientFor = (
    options: Partial<ServiceClientOptions> = {},
    key: KeyObject = api.privateKey,
  ) =>
    createServiceClient({
      audience: 'notification',
      baseUrl,
      signToken: createServiceTokenSigner('api', key),
      ...options,
    });
  const get = (path: string): ServiceRequest => ({
    method: 'GET',
    path: `/internal/${path}`,
    scope: 'emails:send',
  });
  const failure = (call: Promise<unknown>) => call.catch((error: unknown) => error);

  it('signs the call, forwards the request id and returns checked data', async () => {
    const data = await clientFor()(EmailDto, {
      method: 'POST',
      path: '/internal/emails',
      scope: 'emails:send',
      body: { to: 'a@cva.test' },
      requestId: 'req-1',
    });
    expect(data).toBeInstanceOf(EmailDto);
    expect(data).toEqual({ to: 'a@cva.test', requestId: 'req-1' });
    expectTypeOf(data).toEqualTypeOf<EmailDto>();
  });

  it('encodes the query and skips undefined values', async () => {
    const query = { q: 'a&b=c', page: 2, status: undefined };
    const data = await clientFor({ baseUrl: `${baseUrl}/` })(EmailDto, { ...get('emails'), query });
    expect(JSON.parse(data.to)).toEqual({ q: 'a&b=c', page: '2' });
  });

  it('throws ServiceCallException with the error envelope', async () => {
    const error = await failure(clientFor()(EmailDto, get('conflict')));
    expect(error).toBeInstanceOf(ServiceCallException);
    expect(error).toMatchObject({
      status: 409,
      body: { code: 'CONFLICT', message: 'Already sent' },
    });
  });

  it.each([
    ['another key', () => clientFor({}, stranger.privateKey), 'emails'],
    ['another audience', () => clientFor({ audience: 'payment' }), 'emails'],
    ['a route that declares no scope', () => clientFor(), 'no-scope'],
  ])('is refused with 401 for %s', async (_name, client, path) => {
    const error = await failure(client()(EmailDto, get(path)));
    expect(error).toMatchObject({ status: 401, body: { code: 'UNAUTHORIZED' } });
  });

  it('is refused without a token and told which scheme to use', async () => {
    const response = await fetch(`${baseUrl}/internal/emails`);
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBe('Bearer');
  });

  it.each([
    ['204', { ...get('emails'), method: 'DELETE' as const }],
    ['null data', get('null-data')],
    ['data it ignores', get('list')],
  ])('accepts %s when no data is expected', async (_name, request) => {
    await expect(clientFor()(null, request)).resolves.toBeUndefined();
  });

  it('still reports an error when no data is expected', async () => {
    const error = await failure(clientFor()(null, get('conflict')));
    expect(error).toMatchObject({ status: 409, body: { code: 'CONFLICT' } });
    expect(await failure(clientFor()(null, get('html')))).toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(await failure(clientFor()(null, get('wrong-envelope')))).toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('explains that a list was returned instead of an object', async () => {
    const error = await failure(clientFor()(EmailDto, get('list')));
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error).toHaveProperty('cause.message', 'Expected an object in `data`, got a list');
  });

  it.each(['wrong-data', 'null-data', 'wrong-envelope', 'html', 'moved'])(
    'throws ServiceUnavailableException for an unexpected answer (%s)',
    async (path) => {
      const error = await failure(clientFor()(EmailDto, get(path)));
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(error).not.toBeInstanceOf(ServiceCallException);
      expect(error).toHaveProperty('cause', expect.any(Error));
    },
  );

  it('throws GatewayTimeoutException on timeout', async () => {
    const error = await failure(clientFor({ timeoutMs: 50 })(EmailDto, get('slow')));
    expect(error).toBeInstanceOf(GatewayTimeoutException);
  });

  it('throws ServiceUnavailableException when the service is unreachable', async () => {
    const error = await failure(
      clientFor({ baseUrl: 'http://127.0.0.1:1' })(EmailDto, get('emails')),
    );
    expect(error).toBeInstanceOf(ServiceUnavailableException);
  });
});
