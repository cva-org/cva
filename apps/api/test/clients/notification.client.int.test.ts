import { AppLogger, verifyServiceToken } from '@repo/backend';
import { ErrorResponse, REQUEST_ID_HEADER, SuccessResponse } from '@repo/contracts';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationClient } from '#/clients/notification.client.js';
import type { ConfigService } from '#/config/config.service.js';

type Behavior = 'ok' | 'slow' | 'validation-error' | 'bad-gateway';

const keys = generateKeyPairSync('ed25519');
const servicePrivateKey = keys.privateKey
  .export({ type: 'pkcs8', format: 'der' })
  .toString('base64');
const logger = new AppLogger(pino({ level: 'silent' }));
const responseId = randomUUID();
const captured: {
  url: string;
  body: unknown;
  requestId: string | undefined;
  token: string | undefined;
}[] = [];
const email = {
  template: 'email-verification',
  to: 'an@cinema.local',
  data: { fullName: 'An', code: '482910', expiresInMinutes: 10 },
  idempotencyKey: 'verify-1',
} as const;

let server: Server;
let baseUrl = '';
let behavior: Behavior = 'ok';

async function answer(req: IncomingMessage, res: ServerResponse) {
  const requestId = req.headers[REQUEST_ID_HEADER];
  captured.push({
    url: `${req.method} ${req.url}`,
    body: JSON.parse(await text(req)),
    requestId: typeof requestId === 'string' ? requestId : undefined,
    token: req.headers.authorization?.replace(/^Bearer /, ''),
  });
  const send = (status: number, body: string, type = 'application/json') =>
    res.writeHead(status, { 'content-type': type }).end(body);

  if (behavior === 'slow') await new Promise((resolve) => setTimeout(resolve, 200));
  if (behavior === 'validation-error')
    return send(400, JSON.stringify(new ErrorResponse('VALIDATION', 'Validation failed')));
  if (behavior === 'bad-gateway') return send(502, '<html>Bad Gateway</html>', 'text/html');
  return send(202, JSON.stringify(SuccessResponse.of({ id: responseId })));
}

beforeAll(async () => {
  server = createServer((req, res) => void answer(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  behavior = 'ok';
  captured.length = 0;
});

function client(overrides: { baseUrl?: string; timeoutMs?: number } = {}) {
  const notification = { baseUrl, timeoutMs: 3000, servicePrivateKey, ...overrides };
  return new NotificationClient({ notification } as ConfigService, logger);
}

describe('NotificationClient', () => {
  it('posts the email with a valid service token and the request id', async () => {
    await expect(client().send({ ...email, requestId: 'req-abc' })).resolves.toEqual({
      id: responseId,
    });
    expect(captured).toMatchObject([
      { url: 'POST /api/v1/internal/emails', requestId: 'req-abc', body: email },
    ]);
    await expect(
      verifyServiceToken(captured[0]!.token ?? '', {
        audience: 'notification',
        scope: 'emails:send',
        trustedKeys: { api: keys.publicKey },
      }),
    ).resolves.toBe(true);
  });

  it.each(['slow', 'validation-error', 'bad-gateway', 'unreachable'] as const)(
    'returns undefined and never logs the code when the service is %s',
    async (mode) => {
      if (mode !== 'unreachable') behavior = mode;
      const error = vi.spyOn(logger.pino, 'error');
      const target = client(
        mode === 'unreachable' ? { baseUrl: 'http://127.0.0.1:1/api/v1' } : { timeoutMs: 100 },
      );

      await expect(target.send(email)).resolves.toBeUndefined();

      expect(error).toHaveBeenCalledOnce();
      expect(JSON.stringify(error.mock.calls)).not.toContain(email.data.code);
      error.mockRestore();
    },
  );
});
