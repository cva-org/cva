import { useTestDatabase } from '@repo/backend/testing';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type AuthApp, createAuthApp } from './support/auth-app.js';

const db = useTestDatabase('api');
let auth: AuthApp;

beforeAll(async () => {
  auth = await createAuthApp(db.url);
});
afterAll(() => auth?.close());

const post = (path: string) =>
  request(auth.server).post(`/api/v1/auth${path}`).set('origin', 'http://localhost:4000');

function google(email: string) {
  auth.verifyGoogle.mockResolvedValue({ subject: 'google-1', email, name: 'An' });
  return post('/google').send({ credential: 'token' });
}

it('does not refresh a session after its absolute expiry', async () => {
  const signedIn = await google('expired@example.com');
  expect(signedIn.status).toBe(200);
  const cookie = (signedIn.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
  await db.pool.query(
    'UPDATE auth_sessions SET idle_expires_at = now(), absolute_expires_at = now()',
  );

  const res = await post('/refresh').set('cookie', cookie);

  expect(res.status).toBe(401);
  expect(res.body.code).toBe('AUTH.INVALID_REFRESH_TOKEN');
  const { rows } = await db.pool.query('SELECT 1 FROM auth_refresh_tokens');
  expect(rows).toHaveLength(1);
});

it('refuses a banned user who signs in with a linked Google account', async () => {
  expect((await google('later-banned@example.com')).status).toBe(200);
  await db.pool.query(`UPDATE users SET status = 'banned'`);

  const res = await google('later-banned@example.com');

  expect(res.status).toBe(403);
  expect(res.body.code).toBe('AUTH.ACCOUNT_BANNED');
  const { rows } = await db.pool.query('SELECT 1 FROM auth_sessions');
  expect(rows).toHaveLength(1);
});
