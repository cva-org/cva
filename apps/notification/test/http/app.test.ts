import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFakeMailer } from '../fakes/mailer.js';
import { createTestApp, signAsApi } from '../helpers.js';

const mailer = createFakeMailer();
let nest: NestExpressApplication;
let app: ReturnType<NestExpressApplication['getHttpServer']>;

beforeAll(async () => {
  nest = await createTestApp({ mailer });
  app = nest.getHttpServer();
});
afterAll(() => nest.close());

describe('app', () => {
  it('GET /health returns ok', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: 'notification' });
  });

  it('echoes x-request-id', async () => {
    const res = await request(app).get('/health').set('x-request-id', 'abc-123');

    expect(res.headers['x-request-id']).toBe('abc-123');
  });

  it('returns the error contract for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nope').set('x-request-id', 'req-1');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, code: 'NOT_FOUND', requestId: 'req-1' });
  });

  it('requires a service token to post to the email endpoint', async () => {
    const res = await request(app)
      .post('/api/v1/internal/emails')
      .set('x-request-id', 'email-request');

    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
    expect(res.body).toMatchObject({
      success: false,
      code: 'UNAUTHORIZED',
      requestId: 'email-request',
    });
  });

  it('validates body on POST /api/v1/internal/emails when given a valid service token', async () => {
    const token = await signAsApi('notification', 'emails:send');
    const res = await request(app)
      .post('/api/v1/internal/emails')
      .set('authorization', `Bearer ${token}`)
      .send({ template: 'unknown', to: 'bad' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION');
  });

  it('accepts a valid email request with 202 and returns the message id', async () => {
    const token = await signAsApi('notification', 'emails:send');
    const body = {
      template: 'email-verification',
      to: 'user@cinema.local',
      idempotencyKey: 'http-test-1',
      data: { fullName: 'Nguyen Van A', code: '123456', expiresInMinutes: 10 },
    };
    const old = await request(app)
      .post('/api/v1/emails')
      .set('authorization', `Bearer ${token}`)
      .send(body)
      .expect(404);
    expect(old.body.code).toBe('NOT_FOUND');
    const res = await request(app)
      .post('/api/v1/internal/emails')
      .set('authorization', `Bearer ${token}`)
      .send(body);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({
      success: true,
      message: 'OK',
      data: { id: expect.stringMatching(/^[0-9a-f-]{36}$/) },
      timestamp: expect.any(String),
    });
  });

  it('preserves the response for an unknown method on the email path', async () => {
    const res = await request(app).get('/api/v1/internal/emails');

    expect(res.status).toBe(404);
  });

  it('rejects bodies over the limit with 413', async () => {
    const res = await request(app)
      .post('/api/v1/nope')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ data: 'x'.repeat(200_000) }));

    expect(res.status).toBe(413);
    expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

it.each([
  ['api', 'emails:send'],
  ['notification', 'unknown:scope'],
] as const)('rejects mismatched aud=%s scope=%s before parsing', async (aud, scope) => {
  const jwt = await signAsApi(aud, scope as 'emails:send');
  await request(app)
    .post('/api/v1/internal/emails')
    .set('authorization', 'Bearer ' + jwt)
    .send({})
    .expect('WWW-Authenticate', 'Bearer')
    .expect(401);
});

const valid = {
  template: 'password-reset',
  to: 'user@cinema.local',
  idempotencyKey: 'validation',
  data: { fullName: 'Nguyen Van A', code: '123456', expiresInMinutes: 10 },
};

async function post(body: object) {
  const token = await signAsApi('notification', 'emails:send');
  return request(app)
    .post('/api/v1/internal/emails')
    .set('authorization', `Bearer ${token}`)
    .send(body);
}

it.each([
  ['template', { ...valid, template: 'booking-ticket' }],
  ['to', { ...valid, to: 'bad' }],
  ['idempotencyKey', { ...valid, idempotencyKey: '   ' }],
  ['data', { ...valid, data: undefined }],
  ['data.code', { ...valid, data: { ...valid.data, code: '' } }],
  ['data.fullName', { ...valid, data: { ...valid.data, fullName: 'a'.repeat(101) } }],
  ['data.expiresInMinutes', { ...valid, data: { ...valid.data, expiresInMinutes: '10' } }],
  ['data.expiresInMinutes', { ...valid, data: { ...valid.data, expiresInMinutes: 1441 } }],
])('reports invalid %s with its dotted path', async (field, body) => {
  const res = await post(body);
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('VALIDATION');
  expect(res.body.errors.map((error: { field: string }) => error.field)).toContain(field);
});

it('trims fields, lower-cases the recipient and ignores unknown fields', async () => {
  const res = await post({
    ...valid,
    to: '  User@Cinema.Local ',
    idempotencyKey: 'normalized',
    extra: true,
    data: { ...valid.data, fullName: ' An ' },
  });
  expect(res.status).toBe(202);
  expect(mailer.sent.at(-1)).toMatchObject({ to: 'user@cinema.local' });
  expect(mailer.sent.at(-1)?.text).toContain('Hi An,');
});

it('answers 429 with Retry-After over the service-wide limit, but never for /health', async () => {
  const limited = await createTestApp({ env: { RATE_LIMIT_PER_MINUTE: '1' } });
  try {
    const server = limited.getHttpServer();
    await request(server).get('/api/v1/nope').expect(404);
    const res = await request(server).get('/api/v1/nope').expect('Retry-After', '60');
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('TOO_MANY_REQUESTS');
    await request(server).get('/health').expect(200);
  } finally {
    await limited.close();
  }
});
