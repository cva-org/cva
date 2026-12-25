import { useTestDatabase } from '@repo/backend/testing';
import { redisRateLimitStore } from '@repo/backend/redis';
import { createLogger } from '@repo/backend';
import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccessTokenService } from '#/common/auth/index.js';
import { ServiceUnavailableException } from '@repo/backend';
import type { GoogleProfile } from '#/modules/auth/google-id-token.verifier.js';
import { AuthService } from '#/modules/auth/auth.service.js';
import { SignInMethods } from '#/modules/users/ports/sign-in-methods.js';
import { type AuthApp, createAuthApp } from './support/auth-app.js';

const PASSWORD = 'correct horse battery';
const NEW_PASSWORD = 'another horse battery';
const EMAIL = 'an@example.com';
const DAY_MS = 24 * 60 * 60 * 1000;
const WEB = {
  user: 'http://localhost:4000',
  admin: 'http://localhost:4001',
  staff: 'http://localhost:4002',
} as const;
type Web = keyof typeof WEB;

const db = useTestDatabase('api');
let auth: AuthApp;
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await bcrypt.hash(PASSWORD, 4);
});

// Rate-limit counters live in memory here, so each test starts with a new app.
beforeEach(async () => {
  await auth?.close();
  auth = await createAuthApp(db.url);
});

afterAll(async () => {
  await auth?.close();
});

type UserOverrides = { email?: string; verified?: boolean; status?: string; password?: boolean };

async function insertUser({
  email = EMAIL,
  verified = true,
  status = 'active',
  password = true,
}: UserOverrides = {}): Promise<string> {
  const { rows } = await db.pool.query<{ id: string }>(
    `INSERT INTO users (email, full_name, email_verified_at, status)
     VALUES ($1, 'An', $2, $3) RETURNING id`,
    [email, verified ? new Date() : null, status],
  );
  const id = rows[0]!.id;
  if (password)
    await db.pool.query(
      `INSERT INTO auth_identities (user_id, provider, subject, secret_hash)
       VALUES ($1::uuid, 'password', $1::text, $2)`,
      [id, passwordHash],
    );
  return id;
}

type SessionRow = {
  id: string;
  remember: boolean;
  last_refreshed_at: Date;
  idle_expires_at: Date;
  absolute_expires_at: Date;
  revoked_reason: string | null;
  ip_address: string | null;
  user_agent: string | null;
};

async function sessionsOf(userId: string) {
  const { rows } = await db.pool.query<SessionRow>(
    'SELECT * FROM auth_sessions WHERE user_id = $1 ORDER BY created_at, id',
    [userId],
  );
  return rows;
}

async function countOf(table: string): Promise<number> {
  const { rows } = await db.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`);
  return rows[0]!.n;
}

function post(path: string, web: Web | null = 'user') {
  const call = request(auth.server).post(`/api/v1/auth${path}`);
  return web ? call.set('origin', WEB[web]) : call;
}

const login = (body: Record<string, unknown> = {}, web: Web | null = 'user') =>
  post('/login', web)
    .set('x-forwarded-for', '203.0.113.1')
    .set('user-agent', 'test browser')
    .send({ email: EMAIL, password: PASSWORD, ...body });

const setCookies = (res: request.Response) =>
  [(res.headers['set-cookie'] as string[] | string | undefined) ?? []].flat();

/** `name=value` as the browser sends it back. */
function cookieOf(res: request.Response, web: Web = 'user'): string {
  const found = setCookies(res).find((cookie) => cookie.startsWith(`refresh_token_${web}=`));
  return found?.split(';')[0] ?? '';
}

const bearerOf = (res: request.Response) =>
  `Bearer ${(res.body as { data: { accessToken: string } }).data.accessToken}`;

describe('POST /auth/login', () => {
  it('returns an access token and sets the refresh cookie', async () => {
    const userId = await insertUser();
    const res = await login({ email: ' AN@Example.com ' });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject({
      success: true,
      data: { tokenType: 'Bearer', expiresIn: 900 },
    });
    const [cookie] = setCookies(res);
    expect(cookie).toMatch(/^refresh_token_user=[\w-]{43};/);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth; HttpOnly; Secure; SameSite=Strict$/);

    const [session] = await sessionsOf(userId);
    const claims = await auth.app.get(AccessTokenService).verify(bearerOf(res).slice(7));
    expect(claims).toMatchObject({ userId, sessionId: session!.id, role: 'customer' });
    expect(session).toMatchObject({
      remember: false,
      ip_address: '203.0.113.1',
      user_agent: 'test browser',
    });
  });

  it('uses the absolute expiry on the cookie with remember', async () => {
    const userId = await insertUser();
    const res = await login({ remember: true });
    const [session] = await sessionsOf(userId);
    const expires = /Expires=([^;]+)/.exec(setCookies(res)[0] ?? '')?.[1];
    expect(Date.parse(expires ?? '')).toBe(
      Math.floor(session!.absolute_expires_at.getTime() / 1000) * 1000,
    );
  });

  it('gives an unknown email and a wrong password the same error', async () => {
    await insertUser();
    for (const body of [{ email: 'nobody@example.com' }, { password: 'wrong' }]) {
      const res = await login(body);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH.INVALID_CREDENTIALS');
      expect(setCookies(res)).toEqual([]);
    }
  });

  it('refuses unverified and banned accounts after verifying the password', async () => {
    await insertUser({ verified: false });
    await insertUser({ email: 'banned@example.com', status: 'banned' });
    expect((await login()).body.code).toBe('AUTH.EMAIL_NOT_VERIFIED');
    expect((await login({ email: 'banned@example.com' })).body.code).toBe('AUTH.ACCOUNT_BANNED');
    expect((await login({ password: 'wrong' })).body.code).toBe('AUTH.INVALID_CREDENTIALS');
  });

  it('refuses an account without a password', async () => {
    await insertUser({ password: false });
    expect((await login()).status).toBe(401);
  });

  it('keeps five sessions, also when two logins arrive together', async () => {
    const userId = await insertUser();
    const oldest = randomUUID();
    for (let i = 0; i < 4; i++)
      await db.pool.query(
        `INSERT INTO auth_sessions
           (id, user_id, remember, last_refreshed_at, idle_expires_at, absolute_expires_at)
         VALUES ($1, $2, false, now() - $3 * interval '1 second', now() + interval '1 day',
           now() + interval '1 day')`,
        [i === 0 ? oldest : randomUUID(), userId, 100 - i],
      );

    const answers = await Promise.all([login(), login()]);

    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    const sessions = await sessionsOf(userId);
    const revoked = sessions.filter((row) => row.revoked_reason !== null);
    expect(sessions).toHaveLength(6);
    expect(revoked).toMatchObject([{ id: oldest, revoked_reason: 'session_limit' }]);
  });
});

describe('one refresh cookie per web', () => {
  it('keeps three sessions of one browser apart', async () => {
    await insertUser();
    const jar: string[] = [];
    for (const web of ['user', 'admin', 'staff'] as const) {
      const res = await login({}, web);
      expect(setCookies(res)).toHaveLength(1);
      jar.push(cookieOf(res, web));
    }
    expect(new Set(jar).size).toBe(3);

    const out = await post('/logout', 'admin').set('cookie', jar.join('; '));
    expect(out.status).toBe(204);
    expect(setCookies(out)[0]).toMatch(/^refresh_token_admin=;/);

    const again = await post('/refresh', 'admin').set('cookie', jar.join('; '));
    expect(again.status).toBe(401);
    const staff = await post('/refresh', 'staff').set('cookie', jar.join('; '));
    expect(staff.status).toBe(200);
    expect(cookieOf(staff, 'staff')).not.toBe('');
  });

  it('uses the user cookie without an Origin', async () => {
    await insertUser();
    expect(cookieOf(await login({}, null))).not.toBe('');
  });
});

describe('POST /auth/refresh', () => {
  const refresh = (cookie: string) => post('/refresh').set('cookie', cookie);

  it('rotates within the same session without changing the absolute expiry', async () => {
    const userId = await insertUser();
    const signedIn = await login({ remember: true });
    const [before] = await sessionsOf(userId);

    const res = await refresh(cookieOf(signedIn));

    expect(res.status).toBe(200);
    expect(cookieOf(res)).not.toBe(cookieOf(signedIn));
    const [after] = await sessionsOf(userId);
    expect(after!.id).toBe(before!.id);
    expect(after!.absolute_expires_at).toEqual(before!.absolute_expires_at);
    expect(after!.idle_expires_at.getTime()).toBeGreaterThan(before!.idle_expires_at.getTime());
    expect(await countOf('auth_refresh_tokens')).toBe(2);
  });

  it('revokes the session when a consumed token is used again', async () => {
    const userId = await insertUser();
    const first = cookieOf(await login());
    const second = cookieOf(await refresh(first));

    const replay = await refresh(first);

    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('AUTH.INVALID_REFRESH_TOKEN');
    expect(setCookies(replay)[0]).toMatch(/^refresh_token_user=;/);
    expect(await sessionsOf(userId)).toMatchObject([{ revoked_reason: 'replay' }]);
    expect((await refresh(second)).status).toBe(401);
  });

  it('issues one new token for two simultaneous refreshes and then revokes the session', async () => {
    const userId = await insertUser();
    const cookie = cookieOf(await login());
    const answers = await Promise.all([refresh(cookie), refresh(cookie)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 401]);
    expect(await sessionsOf(userId)).toMatchObject([{ revoked_reason: 'replay' }]);
    expect(await countOf('auth_refresh_tokens')).toBe(2);
  });

  it.each(['', 'refresh_token_user=malformed', `refresh_token_user=${'a'.repeat(43)}`])(
    'rejects the cookie %j',
    async (cookie) => {
      const res = await refresh(cookie);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH.INVALID_REFRESH_TOKEN');
    },
  );

  it.each([
    ['idle expiry', `UPDATE auth_sessions SET idle_expires_at = now()`],
    ['revocation', `UPDATE auth_sessions SET revoked_at = now(), revoked_reason = 'logout'`],
    ['ban', `UPDATE users SET status = 'banned'`],
  ])('does not rotate a token after %s', async (_label, sql) => {
    await insertUser();
    const cookie = cookieOf(await login());
    await db.pool.query(sql);
    expect((await refresh(cookie)).status).toBe(401);
    expect(await countOf('auth_refresh_tokens')).toBe(1);
  });

  it('requires a configured Origin before counting or consuming anything', async () => {
    await insertUser();
    const cookie = cookieOf(await login());
    for (let i = 0; i < 31; i++) {
      const res = await post('/refresh', null)
        .set('origin', 'http://evil.example')
        .set('cookie', cookie);
      expect(res.status).toBe(403);
      expect(res.headers['cache-control']).toBe('no-store');
    }
    expect((await post('/refresh', null).set('cookie', cookie)).status).toBe(403);
    expect((await refresh(cookie)).status).toBe(200);
  });
});

describe('sign out', () => {
  it('revokes the session of a rotated token and clears the cookie', async () => {
    const userId = await insertUser();
    const cookie = cookieOf(await login());
    await post('/refresh').set('cookie', cookie);
    const res = await post('/logout').set('cookie', cookie);
    expect(res.status).toBe(204);
    expect(setCookies(res)[0]).toMatch(/^refresh_token_user=;/);
    expect(await sessionsOf(userId)).toMatchObject([{ revoked_reason: 'logout' }]);
  });

  it('is idempotent without a cookie and refuses a missing Origin', async () => {
    expect((await post('/logout')).status).toBe(204);
    expect((await post('/logout', null)).status).toBe(403);
  });

  it('logout-all needs a bearer token and revokes every session', async () => {
    const userId = await insertUser();
    const first = await login();
    await login();
    expect((await post('/logout-all').set('cookie', cookieOf(first))).status).toBe(401);

    const res = await post('/logout-all').set('authorization', bearerOf(first));

    expect(res.status).toBe(204);
    expect(setCookies(res)).toEqual([]);
    expect((await sessionsOf(userId)).map((row) => row.revoked_reason)).toEqual([
      'logout_all',
      'logout_all',
    ]);
  });

  it('logout-all clears only a cookie of the caller', async () => {
    await insertUser();
    await insertUser({ email: 'other@example.com' });
    const mine = await login();
    const other = await login({ email: 'other@example.com' });
    const call = (cookie: string) =>
      post('/logout-all').set('authorization', bearerOf(mine)).set('cookie', cookie);
    expect(setCookies(await call(cookieOf(other)))).toEqual([]);
    expect(setCookies(await call(cookieOf(mine)))).toHaveLength(1);
  });
});

describe('registration', () => {
  const body = { email: ' New@Example.com ', password: PASSWORD, fullName: ' An ' };
  const clearCooldown = async (purpose: string) => {
    const { rows } = await db.pool.query<{ id: string }>('SELECT id FROM users');
    await auth.redis.del(rows.map(({ id }) => `api:otp:cooldown:${purpose}:${id}`));
  };

  it('registers, verifies the code into a session and refuses the email afterwards', async () => {
    const res = await post('/register').send(body);
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ email: 'new@example.com' });
    const code = auth.sent[0]!.data.code;
    expect(auth.sent[0]).toMatchObject({ template: 'email-verification', to: 'new@example.com' });

    const blocked = await login({ email: 'new@example.com' });
    expect(blocked.body.code).toBe('AUTH.EMAIL_NOT_VERIFIED');
    const cooldown = await post('/register').send(body);
    expect(cooldown.status).toBe(429);
    expect(cooldown.body.code).toBe('AUTH.OTP_RESEND_TOO_SOON');
    expect(Number(cooldown.headers['retry-after'])).toBeGreaterThan(0);

    const wrong = await post('/verify-email').send({
      email: 'new@example.com',
      code: code === '000000' ? '111111' : '000000',
    });
    expect(wrong.status).toBe(422);
    expect(wrong.body.code).toBe('AUTH.OTP_INVALID');

    const verified = await post('/verify-email').send({ email: 'NEW@example.com', code });
    expect(verified.status).toBe(200);
    expect(cookieOf(verified)).not.toBe('');
    expect((await post('/register').send(body)).body.code).toBe('USER.EMAIL_TAKEN');
  });

  it('lets only the newest password use the code after a second registration', async () => {
    await post('/register').send(body);
    await clearCooldown('email_verification');
    const second = await post('/register').send({ ...body, password: NEW_PASSWORD });
    expect(second.status).toBe(201);
    await clearCooldown('email_verification');
    expect((await post('/verify-email/resend').send({ email: 'new@example.com' })).status).toBe(
      202,
    );
    const code = auth.sent[2]!.data.code;
    expect((await post('/verify-email').send({ email: 'new@example.com', code })).status).toBe(200);
    expect((await login({ email: 'new@example.com', password: NEW_PASSWORD })).status).toBe(200);
  });

  it('answers 503 when the email is not accepted and hides unknown emails on resend', async () => {
    auth.send.mockResolvedValueOnce(undefined);
    expect((await post('/register').send(body)).status).toBe(503);
    const resend = await post('/verify-email/resend').send({ email: 'nobody@example.com' });
    expect(resend.status).toBe(202);
    expect(resend.text).toBe('');
    const verify = await post('/verify-email').send({
      email: 'nobody@example.com',
      code: '123456',
    });
    expect(verify.body.code).toBe('AUTH.OTP_INVALID');
  });

  it('answers 400 with dotted fields before touching the stores', async () => {
    const res = await post('/register').send({ email: 'bad', password: 'short', fullName: '' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION');
    expect(res.body.errors.map(({ field }: { field: string }) => field).sort()).toEqual([
      'email',
      'fullName',
      'password',
    ]);
  });
});

describe('passwords', () => {
  it('changes the password, keeps this session and revokes the others', async () => {
    const userId = await insertUser();
    const other = await login();
    const current = await login();
    const change = (body: object) =>
      post('/password/change').set('authorization', bearerOf(current)).send(body);

    const wrong = await change({ currentPassword: 'wrong', newPassword: NEW_PASSWORD });
    expect(wrong.body.code).toBe('AUTH.CURRENT_PASSWORD_INVALID');
    const same = await change({ currentPassword: PASSWORD, newPassword: PASSWORD });
    expect(same.body.code).toBe('AUTH.PASSWORD_UNCHANGED');
    expect((await change({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(
      204,
    );

    expect((await sessionsOf(userId)).map((row) => row.revoked_reason).sort()).toEqual([
      null,
      'password_changed',
    ]);
    expect((await post('/refresh').set('cookie', cookieOf(other))).status).toBe(401);
    expect((await post('/refresh').set('cookie', cookieOf(current))).status).toBe(200);
    expect((await login({ password: NEW_PASSWORD })).status).toBe(200);
  });

  it('resets the password by code and revokes every session', async () => {
    const userId = await insertUser();
    await login();
    expect((await post('/password/forgot').send({ email: EMAIL })).status).toBe(202);
    expect((await post('/password/forgot').send({ email: EMAIL })).status).toBe(202);
    expect(auth.sent).toHaveLength(1);

    const res = await post('/password/reset').send({
      email: EMAIL,
      code: auth.sent[0]!.data.code,
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(204);
    expect(await sessionsOf(userId)).toMatchObject([{ revoked_reason: 'password_reset' }]);
    expect((await login()).status).toBe(401);
    expect((await login({ password: NEW_PASSWORD })).status).toBe(200);
  });

  it('sets a first password and verifies the email', async () => {
    const userId = await insertUser({ verified: false, password: false });
    await post('/password/forgot').send({ email: EMAIL });
    const res = await post('/password/reset').send({
      email: EMAIL,
      code: auth.sent[0]!.data.code,
      newPassword: PASSWORD,
    });
    expect(res.status).toBe(204);
    const signedIn = await login();
    expect(signedIn.status).toBe(200);
    const options = await request(auth.server)
      .get('/api/v1/auth/password/options')
      .set('authorization', bearerOf(signedIn));
    expect(options.body.data).toEqual({ action: 'change' });
    expect(await auth.app.get(SignInMethods).providersOf([userId, randomUUID()])).toEqual(
      new Map([[userId, ['password']]]),
    );
  });

  it('hides unknown and banned emails', async () => {
    await insertUser({ status: 'banned' });
    for (const email of [EMAIL, 'nobody@example.com']) {
      expect((await post('/password/forgot').send({ email })).status).toBe(202);
      const reset = await post('/password/reset').send({
        email,
        code: '123456',
        newPassword: NEW_PASSWORD,
      });
      expect(reset.body.code).toBe('AUTH.OTP_INVALID');
    }
    expect(auth.sent).toEqual([]);
  });

  it('answers 503 when Redis is down', async () => {
    await insertUser();
    await auth.redis.close();
    expect((await post('/password/forgot').send({ email: EMAIL })).status).toBe(503);
  });
});

describe('/me/sessions', () => {
  const list = (token: string) =>
    request(auth.server).get('/api/v1/me/sessions').set('authorization', token);
  const revoke = (token: string, id: string) =>
    request(auth.server).delete(`/api/v1/me/sessions/${id}`).set('authorization', token);

  it('lists the active sessions, newest first, and revokes another one', async () => {
    const userId = await insertUser();
    const first = await login();
    const second = await login();
    const [a, b] = await sessionsOf(userId);

    const res = await list(bearerOf(second));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject([
      { id: b!.id, current: true, ipAddress: '203.0.113.1', device: 'Unknown device' },
      { id: a!.id, current: false },
    ]);

    const own = await revoke(bearerOf(second), b!.id);
    expect(own.body.code).toBe('AUTH.CANNOT_REVOKE_CURRENT_SESSION');
    expect((await revoke(bearerOf(second), a!.id)).status).toBe(204);
    expect((await revoke(bearerOf(second), a!.id)).body.code).toBe('AUTH.SESSION_NOT_FOUND');
    expect((await revoke(bearerOf(second), 'not-a-uuid')).status).toBe(400);
    expect((await post('/refresh').set('cookie', cookieOf(first))).status).toBe(401);
  });

  it('answers 404 for a session of another user', async () => {
    await insertUser();
    const otherId = await insertUser({ email: 'other@example.com' });
    const mine = await login();
    await login({ email: 'other@example.com' });
    const [other] = await sessionsOf(otherId);
    expect((await revoke(bearerOf(mine), other!.id)).status).toBe(404);
    expect((await sessionsOf(otherId))[0]!.revoked_reason).toBeNull();
  });
});

describe('POST /auth/google', () => {
  function google(profile: Partial<GoogleProfile> = {}) {
    auth.verifyGoogle.mockResolvedValue({
      subject: 'google-1',
      email: EMAIL,
      name: 'Google Name',
      ...profile,
    });
    return post('/google').send({ credential: 'token' });
  }
  const identities = async (userId: string) => {
    const { rows } = await db.pool.query<{ provider: string }>(
      'SELECT provider FROM auth_identities WHERE user_id = $1 ORDER BY provider',
      [userId],
    );
    return rows.map(({ provider }) => provider);
  };

  it('creates a verified customer once and finds it again by subject', async () => {
    expect((await google()).status).toBe(200);
    expect((await google({ email: 'changed@example.com' })).status).toBe(200);
    const { rows } = await db.pool.query('SELECT email, full_name, role FROM users');
    expect(rows).toEqual([{ email: EMAIL, full_name: 'Google Name', role: 'customer' }]);
  });

  it('links a verified account and keeps its password', async () => {
    const userId = await insertUser();
    expect((await google()).status).toBe(200);
    expect(await identities(userId)).toEqual(['google', 'password']);
    expect((await google({ subject: 'google-2' })).body.code).toBe('CONFLICT');
  });

  it('takes over an unverified account: drops its password and sessions', async () => {
    const userId = await insertUser({ verified: false });
    await db.pool.query(
      `INSERT INTO auth_sessions
         (user_id, remember, last_refreshed_at, idle_expires_at, absolute_expires_at)
       VALUES ($1, false, now(), $2, $2)`,
      [userId, new Date(Date.now() + DAY_MS)],
    );
    expect((await google()).status).toBe(200);
    expect(await identities(userId)).toEqual(['google']);
    expect((await sessionsOf(userId)).map((row) => row.revoked_reason).sort()).toEqual(
      ['google_linked', null].sort(),
    );
  });

  it('refuses a banned account and reports an unconfigured verifier', async () => {
    const userId = await insertUser({ status: 'banned' });
    expect((await google()).body.code).toBe('AUTH.ACCOUNT_BANNED');
    expect(await identities(userId)).toEqual(['password']);
    auth.verifyGoogle.mockRejectedValue(new ServiceUnavailableException());
    expect((await post('/google').send({ credential: 'token' })).status).toBe(503);
  });
});

describe('transactions', () => {
  it('rolls back the session when the caller transaction fails', async () => {
    const userId = await insertUser();
    const service = auth.app.get(AuthService);
    await expect(
      auth.database.transaction(async (tx) => {
        await service.createSession(tx, userId, {
          remember: false,
          client: { userAgent: null, ipAddress: null },
        });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(await sessionsOf(userId)).toEqual([]);
  });
});

describe('rate limits', () => {
  it('counts one email and IP across two instances in Redis', async () => {
    const prefix = `test-${randomUUID()}`;
    const logger = createLogger({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }, 'test');
    const store = redisRateLimitStore(auth.redis, prefix, logger);
    const apps = [await createAuthApp(db.url, store), await createAuthApp(db.url, store)];
    try {
      const attempt = (i: number, ip = '203.0.113.7') =>
        request(apps[i % 2]!.server)
          .post('/api/v1/auth/login')
          .set('x-forwarded-for', ip)
          .send({ email: i % 3 ? EMAIL : ' AN@example.com ', password: '' });
      for (let i = 0; i < 5; i++) expect((await attempt(i)).status).toBe(400);
      const blocked = await attempt(5);
      expect(blocked.status).toBe(429);
      expect(blocked.body.code).toBe('TOO_MANY_REQUESTS');
      expect(blocked.headers['retry-after']).toBe('900');
      expect(blocked.headers['cache-control']).toBe('no-store');
      expect((await attempt(6, '203.0.113.8')).status).toBe(400);
    } finally {
      await Promise.all(apps.map((app) => app.close()));
    }
  });
});
