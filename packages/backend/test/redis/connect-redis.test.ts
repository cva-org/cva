import { type AddressInfo, createServer } from 'node:net';
import { pino } from 'pino';
import { expect, it } from 'vitest';
import { connectRedis, createRedis } from '../../src/redis/index.js';

it('gives up when Redis is down at startup and closes the client', async () => {
  const server = createServer().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));

  const client = createRedis({ REDIS_URL: `redis://127.0.0.1:${port}` }, pino({ level: 'silent' }));
  const error: unknown = await connectRedis(client, 200).catch((err: unknown) => err);
  expect(error).toMatchObject({ message: 'Redis not reachable in 200 ms' });
  expect(error).toHaveProperty('cause.code', 'ECONNREFUSED');
  expect(client.isOpen).toBe(false);
});
