import { useTestDatabase } from '@repo/backend/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createUsersApp, type UsersApp } from './support/http-app.js';
import { insertRow, rowsOf, userRow } from './support/rows.js';

const test = useTestDatabase('api');
let api: UsersApp;
beforeAll(async () => {
  api = await createUsersApp(test.url);
}, 60_000);
afterAll(() => api.app.close());

const at = '2026-12-01T00:00:00.000Z';
let user: ReturnType<typeof userRow>;
beforeEach(async () => {
  api.emails.length = 0;
  api.mailer.accepts = true;
  user = userRow({
    phone: '0901234567',
    date_of_birth: '2000-02-29',
    email_verified_at: at,
    created_at: at,
    updated_at: at,
  });
  await insertRow(test.pool, 'users', user);
});

async function call(method: 'get' | 'patch' | 'post', path = '', body?: object, id = user.id) {
  const authorization = await api.bearer('customer', id);
  return request(api.server)
    [method](`/api/v1/me${path}`)
    .set('authorization', authorization)
    .send(body);
}

describe('/me', () => {
  it('needs a token of an existing user', async () => {
    expect((await request(api.server).get('/api/v1/me')).status).toBe(401);
    expect((await call('get', '', undefined, '00000000-0000-4000-8000-000000000099')).status).toBe(
      401,
    );
  });

  it('returns the profile without secrets', async () => {
    const res = await call('get');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data).toEqual({
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      phone: '0901234567',
      dateOfBirth: '2000-02-29',
      role: 'customer',
      cinemaId: null,
      emailVerified: true,
      createdAt: at,
    });
  });

  it('updates only the fields sent and ignores role, status and email', async () => {
    const res = await call('patch', '', {
      fullName: '  An  ',
      phone: null,
      role: 'admin',
      status: 'banned',
      email: 'x@a.vn',
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ fullName: 'An', phone: null, email: user.email });
    const [row] = await rowsOf<{ updated_at: Date }>(test.pool, 'users', { id: user.id });
    expect(row).toMatchObject({ full_name: 'An', phone: null, role: 'customer', status: 'active' });
    expect(row?.updated_at.toISOString()).not.toBe(at);
  });

  it('rejects a body without a known field', async () => {
    const res = await call('patch', '', { role: 'admin' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION');
  });
});

describe('/me/email', () => {
  it('changes the email with the code sent to the new address', async () => {
    const newEmail = `new-${user.id}@example.com`;
    const requested = await call('post', '/email', { newEmail: ` ${newEmail.toUpperCase()} ` });
    expect(requested.status).toBe(202);
    expect(requested.text).toBe('');
    expect(api.emails).toMatchObject([{ template: 'email-change', to: newEmail }]);
    const code = api.emails[0]?.data.code;

    const again = await call('post', '/email', { newEmail });
    expect(again.status).toBe(429);
    expect(again.body.code).toBe('AUTH.OTP_RESEND_TOO_SOON');

    const wrong = code === '000000' ? '000001' : '000000';
    const invalid = await call('post', '/email/confirm', { code: wrong });
    expect(invalid.status).toBe(422);
    expect(invalid.body.code).toBe('AUTH.OTP_INVALID');

    const confirmed = await call('post', '/email/confirm', { code });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data).toMatchObject({ email: newEmail, emailVerified: true });
    expect((await call('post', '/email/confirm', { code })).status).toBe(422);
  });

  it('refuses a taken address only when the code is confirmed', async () => {
    const other = userRow();
    await insertRow(test.pool, 'users', other);
    expect((await call('post', '/email', { newEmail: other.email })).status).toBe(202);

    const res = await call('post', '/email/confirm', { code: api.emails[0]?.data.code });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('USER.EMAIL_TAKEN');
  });

  it('answers 422, 403 and 503', async () => {
    const same = await call('post', '/email', { newEmail: user.email });
    expect(same.status).toBe(422);
    expect(same.body.code).toBe('USER.EMAIL_UNCHANGED');

    const staff = await request(api.server)
      .post('/api/v1/me/email')
      .set('authorization', await api.bearer('staff', user.id))
      .send({ newEmail: 'staff-new@example.com' });
    expect(staff.status).toBe(403);

    api.mailer.accepts = false;
    const failed = await call('post', '/email', { newEmail: 'failed@example.com' });
    expect(failed.status).toBe(503);
    expect(failed.body.code).toBe('SERVICE_UNAVAILABLE');
  });
});
