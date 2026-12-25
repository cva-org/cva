import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApi, type TestApi } from './support/api.js';

describe('API', () => {
  let api: TestApi;
  const http = () => request(api.app.getHttpServer());

  beforeAll(async () => {
    api = await createTestApi();
  }, 60_000);
  afterAll(() => api?.close());

  it('answers the health check without the envelope', async () => {
    const { status, body } = await http().get('/health');
    expect([status, body]).toEqual([200, { status: 'ok', service: 'api' }]);
  });

  it('wraps a public list', async () => {
    const { status, body } = await http().get('/api/v1/catalog/cinemas');
    expect(status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      message: 'OK',
      data: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
    });
  });

  it('requires a token on admin routes', async () => {
    const response = await http().get('/api/v1/admin/movies');
    expect([response.status, response.body.code]).toEqual([401, 'UNAUTHORIZED']);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('sends CORS headers to the known webs only', async () => {
    const known = await http().get('/health').set('Origin', 'http://localhost:4001');
    expect(known.headers['access-control-allow-origin']).toBe('http://localhost:4001');
    const other = await http().get('/health').set('Origin', 'http://evil.test');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});
