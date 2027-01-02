import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type Logger, pino } from 'pino';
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

describe('AppLogger errors', () => {
  const error = new Error('card declined');

  it('keeps an error given after the message', () => {
    const { logger, last } = capture();
    new AppLogger(logger).error('payment failed', error);
    expect(last()).toMatchObject({
      msg: 'payment failed',
      err: { message: 'card declined', stack: expect.stringContaining('card declined') },
    });
    expect(last()).not.toHaveProperty('context');
  });

  it('keeps an error and a context', () => {
    const { logger, last } = capture();
    new AppLogger(logger).error('payment failed', error, 'Payments');
    expect(last()).toMatchObject({
      msg: 'payment failed',
      context: 'Payments',
      err: { message: 'card declined' },
    });
  });

  it('keeps an error given after fields, with or without a message', () => {
    const { logger, last } = capture();
    const app = new AppLogger(logger);
    app.error({ orderId: 7 }, error);
    expect(last()).toMatchObject({ orderId: 7, err: { message: 'card declined' } });
    app.error({ orderId: 7 }, error, 'payment failed');
    expect(last()).toMatchObject({
      orderId: 7,
      err: { message: 'card declined' },
      msg: 'payment failed',
    });
  });

  it('still reads a stack and a context from Nest', () => {
    const { logger, last } = capture();
    new AppLogger(logger).error('failed', 'Error: at x', 'Router');
    expect(last()).toMatchObject({ msg: 'failed', stack: 'Error: at x', context: 'Router' });
  });
});

describe('createHttpLogger', () => {
  let close = () => {};
  afterEach(() => close());

  async function serve(logger: Logger, respond: (res: ServerResponse) => void) {
    const http = createHttpLogger(logger);
    const server = createServer((req, res) => {
      http(req, res);
      respond(res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    close = () => void server.close();
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/orders`;
  }

  it('hides the address of a redirect', async () => {
    const { logger, lines, last } = capture();
    const url = await serve(logger, (res) =>
      res.writeHead(302, { location: 'http://web.test/cb?token=s3cret' }).end(),
    );
    await fetch(url, { redirect: 'manual' });
    await expect.poll(() => last().res).toMatchObject({ statusCode: 302 });
    expect(lines.join('')).not.toContain('s3cret');
  });

  it('keeps a valid request id, replaces an unsafe one and hides the query', async () => {
    const { logger, lines, last } = capture();
    const url = await serve(logger, (res) => res.end());

    const kept = await fetch(url, { headers: { 'x-request-id': 'req-1' } });
    expect(kept.headers.get('x-request-id')).toBe('req-1');
    await expect.poll(() => last().req).toMatchObject({ id: 'req-1', url: '/orders' });

    const withToken = { headers: { referer: 'http://web.test/reset?token=s3cret' } };
    await fetch(`${url}?token=s3cret`, withToken);
    await expect.poll(() => lines.length).toBe(2);
    expect(last().req).toMatchObject({ url: '/orders' });
    expect(lines.join('')).not.toContain('s3cret');

    const replaced = await fetch(url, { headers: { 'x-request-id': 'bad id!' } });
    expect(replaced.headers.get('x-request-id')).toMatch(/^[\da-f-]{36}$/);
  });
});
