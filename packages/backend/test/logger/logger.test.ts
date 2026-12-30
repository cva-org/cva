import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pino } from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { AppLogger, createHttpLogger } from '../../src/logger/index.js';
import { loggerOptions } from '../../src/logger/logger.js';

const env = { NODE_ENV: 'production', LOG_LEVEL: 'info' } as const;

function capture() {
  const lines: string[] = [];
  const logger = pino(loggerOptions(env, 'api'), { write: (line: string) => lines.push(line) });
  return { logger, lines, last: () => JSON.parse(lines.at(-1) ?? '{}') as Record<string, unknown> };
}

describe('createLogger', () => {
  it('hides secrets up to two levels deep', () => {
    const { logger, lines, last } = capture();
    logger.info({
      password: 's3cret',
      user: { otp: 's3cret', email: 'a@cva.test' },
      req: {
        headers: { authorization: 's3cret', cookie: 's3cret' },
        body: { newPassword: 's3cret' },
      },
      job: { result: { refreshToken: 's3cret' } },
    });
    expect(lines.join('')).not.toContain('s3cret');
    expect(last()).toMatchObject({ service: 'api', user: { email: 'a@cva.test' } });
  });

  it('is silent in tests', () => {
    expect(loggerOptions({ ...env, NODE_ENV: 'test' }, 'api').level).toBe('silent');
  });
});

describe('AppLogger', () => {
  it('writes pino fields, Nest context and errors', () => {
    const { logger, last } = capture();
    const app = new AppLogger(logger);

    app.warn({ orderId: 1 }, 'late payment');
    expect(last()).toMatchObject({ level: 40, orderId: 1, msg: 'late payment' });
    app.log('started', 'Bootstrap');
    expect(last()).toMatchObject({ level: 30, context: 'Bootstrap', msg: 'started' });
    app.error(new Error('down'));
    expect(last()).toMatchObject({ level: 50, err: { message: 'down' }, msg: 'down' });
  });
});

describe('createHttpLogger', () => {
  let close = () => {};
  afterEach(() => close());

  it('keeps a valid request id and replaces an unsafe one', async () => {
    const { logger, last } = capture();
    const http = createHttpLogger(logger);
    const server = createServer((req, res) => {
      http(req, res);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    close = () => void server.close();
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/orders`;

    const kept = await fetch(url, { headers: { 'x-request-id': 'req-1' } });
    expect(kept.headers.get('x-request-id')).toBe('req-1');
    await expect.poll(() => last().req).toMatchObject({ id: 'req-1', url: '/orders' });

    const replaced = await fetch(url, { headers: { 'x-request-id': 'bad id!' } });
    expect(replaced.headers.get('x-request-id')).toMatch(/^[\da-f-]{36}$/);
  });
});
