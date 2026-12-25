import { useTestDatabase } from '@repo/backend/testing';
import { randomInt } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createUsersApp, type UsersApp } from './support/http-app.js';
import { cinemaRow, insertRow, rowsOf, userRow } from './support/rows.js';

const test = useTestDatabase('api');
let api: UsersApp;
let first: ReturnType<typeof userRow>;
let second: ReturnType<typeof userRow>;

beforeAll(async () => {
  api = await createUsersApp(test.url);
}, 60_000);
afterAll(() => api?.app.close());

beforeEach(async () => {
  first = userRow({ role: 'admin' });
  second = userRow({ role: 'admin' });
  await insertRow(test.pool, 'users', first);
  await insertRow(test.pool, 'users', second);
});

const post = (path: string, authorization: string, body: object = {}) =>
  request(api.server)
    .post(`/api/v1/admin/users${path}`)
    .set('authorization', authorization)
    .send(body);

it('keeps one active admin when two admins ban each other at the same time', async () => {
  const firstToken = await api.adminBearer(test.pool, first.id);
  const secondToken = await api.adminBearer(test.pool, second.id);

  const answers = await Promise.all([
    post(`/${second.id}/ban`, firstToken),
    post(`/${first.id}/ban`, secondToken),
  ]);

  expect(answers.filter(({ status }) => status === 200)).toHaveLength(1);
  expect(await rowsOf(test.pool, 'users', { status: 'active' })).toHaveLength(1);
});

it('refuses an old access token on admin routes after a ban', async () => {
  const token = await api.adminBearer(test.pool, second.id);
  const list = () => request(api.server).get('/api/v1/admin/users').set('authorization', token);
  expect((await list()).status).toBe(200);

  const ban = await post(`/${second.id}/ban`, await api.adminBearer(test.pool, first.id));
  expect(ban.status).toBe(200);

  const res = await list();
  expect(res.status).toBe(401);
  expect(res.body.code).toBe('UNAUTHORIZED');
});

it('gives a Google-only employee a password on reset', async () => {
  const cinema = cinemaRow();
  await insertRow(test.pool, 'cinemas', cinema);
  const employee = userRow({
    role: 'staff',
    cinema_id: cinema.id,
    email_verified_at: new Date(),
  });
  await insertRow(test.pool, 'users', employee);
  await insertRow(test.pool, 'auth_identities', {
    user_id: employee.id,
    provider: 'google',
    subject: 'google-sub-1',
  });

  const reset = await post(`/${employee.id}/password`, await api.adminBearer(test.pool, first.id), {
    newPassword: 'second-password',
  });
  expect(reset.status).toBe(204);

  const identities = await rowsOf(test.pool, 'auth_identities', { user_id: employee.id });
  expect(identities.map(({ provider }) => provider).sort()).toEqual(['google', 'password']);
  const login = await request(api.server)
    .post('/api/v1/auth/login')
    .set('x-forwarded-for', `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`)
    .send({ email: employee.email, password: 'second-password' });
  expect(login.status).toBe(200);
});
