import { ErrorResponse, SuccessResponse } from '@repo/contracts';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, expectTypeOf, it } from 'vitest';
import { IsString } from 'class-validator';
import { GatewayTimeoutException, ServiceUnavailableException } from '../src/errors/index.js';
import { createServiceClient, ServiceCallException } from '../src/service-auth/index.js';

let server: Server;
let baseUrl: string;
let lastHeaders: IncomingHttpHeaders = {};

class PathDto {
  @IsString()
  path!: string;
}

beforeAll(async () => {
  server = createServer((req, res) => {
    lastHeaders = req.headers;
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    switch (req.url) {
      case '/slow':
        return void setTimeout(() => json(200, SuccessResponse.of({ path: '/slow' })), 200);
      case '/missing':
        return json(404, new ErrorResponse('USER_NOT_FOUND', 'User not found'));
      case '/wrong-data':
        return json(200, SuccessResponse.of({ path: 42 }));
      case '/wrong-envelope':
        return json(200, { path: '/wrong-envelope' });
      case '/bad-gateway':
        res.writeHead(502, { 'content-type': 'text/html' });
        return void res.end('<html>Bad Gateway</html>');
      default:
        return json(200, SuccessResponse.of({ path: req.url }));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

describe('createServiceClient', () => {
  it('returns the checked data and forwards the request id and default headers', async () => {
    const call = createServiceClient({ baseUrl, headers: { 'x-api-key': 'key' } });
    const data = await call(PathDto, { url: '/orders', requestId: 'req-1' });

    expect(data).toEqual({ path: '/orders' });
    expectTypeOf(data).toEqualTypeOf<PathDto>();
    expect(lastHeaders['x-request-id']).toBe('req-1');
    expect(lastHeaders['x-api-key']).toBe('key');
  });

  it('throws ServiceCallException with the error envelope', async () => {
    const error = await createServiceClient({ baseUrl })(PathDto, { url: '/missing' }).catch(
      (err: unknown) => err,
    );

    expect(error).toBeInstanceOf(ServiceCallException);
    expect(error).toMatchObject({ status: 404, body: { code: 'USER_NOT_FOUND' } });
  });

  it.each(['/wrong-data', '/wrong-envelope', '/bad-gateway'])(
    'throws ServiceUnavailableException for an unexpected answer (%s)',
    async (url) => {
      const call = createServiceClient({ baseUrl });
      const error = await call(PathDto, { url }).catch((err: unknown) => err);

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(error).not.toBeInstanceOf(ServiceCallException);
    },
  );

  it('throws GatewayTimeoutException on timeout', async () => {
    const call = createServiceClient({ baseUrl, timeoutMs: 50 });
    await expect(call(PathDto, { url: '/slow' })).rejects.toBeInstanceOf(GatewayTimeoutException);
  });

  it('throws ServiceUnavailableException when the service is unreachable', async () => {
    const call = createServiceClient({ baseUrl: 'http://127.0.0.1:1' });
    await expect(call(PathDto, { url: '/' })).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
