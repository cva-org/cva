import { useTestDatabase } from '@repo/backend/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '#/modules/users/users.model.js';
import { UsersTransaction } from '#/modules/users/users.repository.js';
import { createUsersApp, WEB_ORIGIN, type UsersApp } from './support/http-app.js';
import { cinemaRow, insertRow, rowsOf, userRow } from './support/rows.js';

const test = useTestDatabase('api');
const cinema = cinemaRow();
const PASSWORD = 'first-password';
let api: UsersApp;
let admin: ReturnType<typeof userRow>;

beforeAll(async () => {
  api = await createUsersApp(test.url);
}, 60_000);
afterAll(() => api.app.close());

async function insertUser(role: User['role'], values: object = {}) {
  const cinemaId = role === 'staff' || role === 'manager' ? cinema.id : null;
  const user = userRow({ role, cinema_id: cinemaId, ...values });
  await insertRow(test.pool, 'users', user);
  return user;
}

beforeEach(async () => {
  await insertRow(test.pool, 'cinemas', cinema);
  admin = await insertUser('admin', { created_at: '2000-01-01T00:00:00Z' });
});

type Method = 'get' | 'post' | 'patch' | 'put';
async function call(method: Method, path: string, body?: object, actorId = admin.id) {
  const authorization = await api.adminBearer(test.pool, actorId);
  return request(api.server)
    [method](`/api/v1/admin/users${path}`)
    .set('authorization', authorization)
    .send(body);
}
const login = (email: string, password = PASSWORD) =>
  request(api.server)
    .post('/api/v1/auth/login')
    // The login limit counts per IP in Redis, which outlives a test run.
    .set('x-forwarded-for', `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`)
    .send({ email, password });
const logsOf = (targetId: string) =>
  rowsOf(test.pool, 'audit_logs', { target_id: targetId }, 'created_at');
const newEmployee = () => ({
  email: `Letan-${randomUUID()}@Cinova.vn`,
  fullName: 'Le Tan',
  role: 'staff',
  password: PASSWORD,
  cinemaId: cinema.id,
});

describe('access', () => {
  it.each([
    ['get', ''],
    ['post', ''],
    ['get', '/ID'],
    ['patch', '/ID'],
    ['put', '/ID/cinema'],
    ['patch', '/ID/role'],
    ['post', '/ID/ban'],
    ['post', '/ID/unban'],
    ['post', '/ID/password'],
  ] as const)('%s %s is for admins only', async (method, path) => {
    const url = `/api/v1/admin/users${path.replace('ID', admin.id)}`;
    const guest = await request(api.server)[method](url);
    expect(guest.status).toBe(401);
    expect(guest.headers['cache-control']).toBe('no-store');
    expect(guest.body).toMatchObject({ success: false, code: 'UNAUTHORIZED' });
    for (const role of ['customer', 'staff', 'manager'] as const) {
      const res = await request(api.server)
        [method](url)
        .set('authorization', await api.bearer(role));
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
  });
});

describe('list and detail', () => {
  it('lists users newest first without secrets', async () => {
    const user = await insertUser('customer', { date_of_birth: '1999-12-31' });

    const res = await call('get', '');

    expect(res.status).toBe(200);
    expect(res.body.meta).toMatchObject({ total: 2, page: 1, limit: 20 });
    expect(res.body.data).toMatchObject([
      { id: user.id, dateOfBirth: '1999-12-31', emailVerified: false, providers: [] },
      { id: admin.id },
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|secret/i);
  });

  it('filters by emailVerified and returns the providers', async () => {
    const user = await insertUser('customer', { email_verified_at: new Date() });
    await insertRow(test.pool, 'auth_identities', {
      user_id: user.id,
      provider: 'google',
      subject: 'google-sub-1',
    });

    const verified = await call('get', '?emailVerified=true');
    expect(verified.body.data).toMatchObject([
      { id: user.id, providers: ['google'], hasPassword: false },
    ]);
    const unverified = await call('get', '?emailVerified=false');
    expect(unverified.body.data).toMatchObject([{ id: admin.id }]);
  });

  it('rejects an unknown sort field, a bad id and an unknown user', async () => {
    const sort = await call('get', '?sort=passwordHash:asc');
    expect(sort.status).toBe(400);
    expect(sort.body.code).toBe('VALIDATION');
    expect((await call('get', '/abc')).status).toBe(400);
    const unknown = await call('get', `/${randomUUID()}`);
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('USER.NOT_FOUND');
  });
});

describe('employee accounts', () => {
  it('creates an employee who can sign in, then resets their password', async () => {
    const employee = newEmployee();
    const created = await call('post', '', employee);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      email: employee.email.toLowerCase(),
      role: 'staff',
      emailVerified: true,
      hasPassword: true,
      providers: ['password'],
    });
    const { id } = created.body.data as { id: string };
    expect((await login(employee.email)).status).toBe(200);

    const reset = await call('post', `/${id}/password`, { newPassword: 'second-password' });
    expect(reset.status).toBe(204);
    expect(await rowsOf(test.pool, 'auth_sessions', { user_id: id })).toMatchObject([
      { revoked_reason: 'password_reset' },
    ]);
    expect((await login(employee.email)).status).toBe(401);
    expect((await login(employee.email, 'second-password')).status).toBe(200);

    const logs = await logsOf(id);
    expect(logs).toMatchObject([
      { actor_id: admin.id, action: 'user.create', cinema_id: cinema.id },
      { actor_id: admin.id, action: 'user.password_reset', changes: null },
    ]);
    expect(JSON.stringify(logs)).not.toMatch(/password"|\$2b\$/);
  });

  it('checks the email, the role and the cinema', async () => {
    const employee = newEmployee();
    expect((await call('post', '', employee)).status).toBe(201);
    const taken = await call('post', '', employee);
    expect(taken.status).toBe(409);
    expect(taken.body.code).toBe('USER.EMAIL_TAKEN');

    expect((await call('post', '', { ...newEmployee(), role: 'customer' })).status).toBe(400);
    const without = await call('post', '', { ...newEmployee(), cinemaId: undefined });
    expect(without.status).toBe(422);
    expect(without.body.code).toBe('USER.INVALID_CINEMA');
    const unknown = await call('post', '', { ...newEmployee(), cinemaId: randomUUID() });
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('USER.CINEMA_NOT_FOUND');
  });

  it('refuses to reset the password of a customer or an unknown user', async () => {
    const customer = await insertUser('customer');
    const body = { newPassword: 'new-password' };
    expect((await call('post', `/${customer.id}/password`, body)).status).toBe(403);
    expect((await call('post', `/${randomUUID()}/password`, body)).status).toBe(404);
    expect(await logsOf(customer.id)).toEqual([]);
  });
});

describe('update', () => {
  it('changes the email, verifies it and writes the audit log', async () => {
    const user = await insertUser('staff');

    const res = await call('patch', `/${user.id}`, {
      email: 'Le.Tan@Cinova.vn',
      phone: '0901234567',
    });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      email: 'le.tan@cinova.vn',
      emailVerified: true,
      phone: '0901234567',
      fullName: user.full_name,
    });
    expect(await logsOf(user.id)).toMatchObject([
      {
        actor_id: admin.id,
        action: 'user.update',
        changes: { email: [user.email, 'le.tan@cinova.vn'], phone: [null, '0901234567'] },
      },
    ]);
  });

  it('keeps an unchanged email unverified, and answers 400, 404 and 409', async () => {
    const user = await insertUser('customer');
    const same = await call('patch', `/${user.id}`, { email: user.email });
    expect(same.body.data.emailVerified).toBe(false);
    expect(await logsOf(user.id)).toEqual([]);

    const empty = await call('patch', `/${user.id}`, { role: 'admin' });
    expect(empty.status).toBe(400);
    const taken = await call('patch', `/${user.id}`, { email: admin.email });
    expect(taken.status).toBe(409);
    expect(taken.body.code).toBe('USER.EMAIL_TAKEN');
    expect((await call('patch', `/${randomUUID()}`, { fullName: 'X' })).status).toBe(404);
  });
});

describe('role and cinema', () => {
  it('requires a valid cinema, carries it across cinema roles and clears it for a customer', async () => {
    const user = await insertUser('customer');
    const role = (body: object) => call('patch', `/${user.id}/role`, body);
    const closed = { ...cinemaRow(), status: 'closed' };
    await insertRow(test.pool, 'cinemas', closed);

    expect((await call('put', `/${user.id}/cinema`, { cinemaId: cinema.id })).status).toBe(422);
    expect((await role({ role: 'staff' })).status).toBe(422);
    expect((await role({ role: 'staff', cinemaId: closed.id })).status).toBe(404);
    expect((await role({ role: 'staff', cinemaId: cinema.id })).status).toBe(200);
    expect((await role({ role: 'manager' })).body.data.cinemaId).toBe(cinema.id);
    expect((await role({ role: 'customer', cinemaId: cinema.id })).status).toBe(422);
    expect((await role({ role: 'customer' })).body.data.cinemaId).toBeNull();
    expect(await logsOf(user.id)).toHaveLength(3);
  });

  it('revokes the sessions on a reassignment, but not when it is repeated', async () => {
    const employee = newEmployee();
    const { id } = (await call('post', '', employee)).body.data as { id: string };
    await login(employee.email).expect(200);
    const other = cinemaRow();
    await insertRow(test.pool, 'cinemas', other);

    for (const cinemaId of [cinema.id, other.id, other.id]) {
      expect((await call('put', `/${id}/cinema`, { cinemaId })).status).toBe(200);
    }
    expect(await rowsOf(test.pool, 'auth_sessions', { user_id: id })).toMatchObject([
      { revoked_reason: 'cinema_changed' },
    ]);
    expect(await rowsOf(test.pool, 'audit_logs', { action: 'user.cinema_change' })).toMatchObject([
      { cinema_id: other.id, changes: { cinemaId: [cinema.id, other.id] } },
    ]);
  });

  it('refuses your own role', async () => {
    const res = await call('patch', `/${admin.id}/role`, { role: 'staff', cinemaId: cinema.id });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('USER.CANNOT_CHANGE_OWN_ROLE');
  });

  it('keeps one admin when two admins demote each other at the same time', async () => {
    const other = await insertUser('admin');
    // The second demotion starts while the first one holds the locks.
    const { lockForAdminWrite } = UsersTransaction.prototype;
    const lock = vi.spyOn(UsersTransaction.prototype, 'lockForAdminWrite');
    const second = await api.adminBearer(test.pool, other.id);
    let competing: Promise<request.Response> | undefined;
    try {
      lock.mockImplementationOnce(async function (this: UsersTransaction, ...args) {
        const rows = await lockForAdminWrite.call(this, ...args);
        competing = request(api.server)
          .patch(`/api/v1/admin/users/${admin.id}/role`)
          .set('authorization', second)
          .send({ role: 'customer' })
          .then((res) => res);
        await vi.waitFor(() => expect(lock).toHaveBeenCalledWith(other.id, admin.id, true), 3000);
        return rows;
      });
      expect((await call('patch', `/${other.id}/role`, { role: 'customer' })).status).toBe(200);
      expect(await competing).toMatchObject({ status: 422, body: { code: 'USER.LAST_ADMIN' } });
      expect(await rowsOf(test.pool, 'users', { role: 'admin' })).toHaveLength(1);
    } finally {
      lock.mockRestore();
      await Promise.allSettled([competing]);
    }
  });
});

describe('ban and unban', () => {
  it('blocks refresh and login while banned, and allows login after unban', async () => {
    const employee = newEmployee();
    const { id } = (await call('post', '', employee)).body.data as { id: string };
    const signedIn = await login(employee.email).expect(200);
    const cookie = (signedIn.headers['set-cookie'] as unknown as string[])
      .map((value) => value.split(';')[0])
      .join('; ');

    const banned = await call('post', `/${id}/ban`, { reason: ' Spam bookings ' });
    expect(banned.status).toBe(200);
    expect(banned.body.data.status).toBe('banned');
    const refreshed = await request(api.server)
      .post('/api/v1/auth/refresh')
      .set('origin', WEB_ORIGIN)
      .set('cookie', cookie);
    expect(refreshed.status).toBe(401);
    expect(refreshed.body.code).toBe('AUTH.INVALID_REFRESH_TOKEN');
    const blocked = await login(employee.email);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('AUTH.ACCOUNT_BANNED');

    const unbanned = await call('post', `/${id}/unban`);
    expect(unbanned.status).toBe(200);
    expect(unbanned.body.data.status).toBe('active');
    expect((await login(employee.email)).status).toBe(200);
    expect((await logsOf(id)).slice(1)).toMatchObject([
      { action: 'user.ban', reason: 'Spam bookings' },
      { action: 'user.unban', reason: null },
    ]);
  });

  it('accepts a ban without a body, and refuses repeats and yourself', async () => {
    const user = await insertUser('customer');
    expect((await call('post', `/${user.id}/unban`)).body.code).toBe('USER.ALREADY_ACTIVE');
    expect((await call('post', `/${user.id}/ban`)).status).toBe(200);
    expect(await logsOf(user.id)).toMatchObject([{ reason: null }]);
    const again = await call('post', `/${user.id}/ban`);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('USER.ALREADY_BANNED');
    const self = await call('post', `/${admin.id}/ban`);
    expect(self.status).toBe(422);
    expect(self.body.code).toBe('USER.CANNOT_BAN_SELF');
  });
});

describe('locks', () => {
  /** Ids of the users another connection cannot lock at this moment. */
  async function lockedUsers(): Promise<unknown[]> {
    const { rows } = await test.pool.query<{ id: string }>(
      'SELECT id FROM api.users FOR UPDATE SKIP LOCKED',
    );
    const free = new Set(rows.map(({ id }) => id));
    return (await rowsOf(test.pool, 'users'))
      .map(({ id }) => id)
      .filter((id) => !free.has(String(id)));
  }

  it.each([
    ['updateByAdmin', 'patch', '', { phone: '0901234567' }],
    ['updateStatus', 'post', '/ban', {}],
  ] as const)('holds the actor and target before %s', async (method, verb, path, body) => {
    const target = await insertUser('customer');
    await insertUser('customer');
    let locked: unknown[] = [];
    const original = UsersTransaction.prototype[method] as (...args: unknown[]) => unknown;
    const probe = vi.spyOn(UsersTransaction.prototype, method);
    probe.mockImplementationOnce(async function (this: UsersTransaction, ...args: unknown[]) {
      locked = await lockedUsers();
      return original.apply(this, args) as Promise<User | undefined>;
    });
    try {
      expect((await call(verb, `/${target.id}${path}`, body)).status).toBe(200);
      expect(new Set(locked)).toEqual(new Set([admin.id, target.id]));
    } finally {
      probe.mockRestore();
    }
  });

  it.each(['ban', 'refresh'] as const)(
    'revokes the session when %s obtains the user lock first',
    async (first) => {
      const employee = newEmployee();
      const { id } = (await call('post', '', employee)).body.data as { id: string };
      const signedIn = await login(employee.email).expect(200);
      const cookie = (signedIn.headers['set-cookie'] as unknown as string[])
        .map((value) => value.split(';')[0])
        .join('; ');
      const refresh = () =>
        request(api.server)
          .post('/api/v1/auth/refresh')
          .set('origin', WEB_ORIGIN)
          .set('cookie', cookie)
          .then((res) => res);
      const ban = () => call('post', `/${id}/ban`, { reason: 'Spam bookings' });
      const { lockById, lockForAdminWrite } = UsersTransaction.prototype;
      const refreshLock = vi.spyOn(UsersTransaction.prototype, 'lockById');
      const banLock = vi.spyOn(UsersTransaction.prototype, 'lockForAdminWrite');
      let banning: Promise<request.Response> | undefined;
      let refreshing: Promise<request.Response> | undefined;
      try {
        // Start the competing request only after PostgreSQL has granted the first lock.
        if (first === 'ban') {
          banLock.mockImplementationOnce(async function (this: UsersTransaction, ...args) {
            const rows = await lockForAdminWrite.call(this, ...args);
            refreshing = refresh();
            await vi.waitFor(() => expect(refreshLock).toHaveBeenCalledWith(id));
            return rows;
          });
          banning = ban();
          await banning;
        } else {
          refreshLock.mockImplementationOnce(async function (this: UsersTransaction, ...args) {
            const row = await lockById.call(this, ...args);
            banning = ban();
            await vi.waitFor(() => expect(banLock).toHaveBeenCalledWith(admin.id, id, true));
            return row;
          });
          refreshing = refresh();
          await refreshing;
        }
        expect((await banning)?.status).toBe(200);
        expect((await refreshing)?.status).toBe(first === 'ban' ? 401 : 200);
        expect(await rowsOf(test.pool, 'auth_sessions', { user_id: id })).toMatchObject([
          { revoked_reason: 'account_banned' },
        ]);
      } finally {
        await Promise.allSettled([banning, refreshing]);
        refreshLock.mockRestore();
        banLock.mockRestore();
      }
    },
  );
});

describe('GET /admin/audit-logs', () => {
  it('lists the actions with their actor for admins only', async () => {
    const user = await insertUser('customer');
    await call('post', `/${user.id}/ban`, { reason: 'Spam' });
    const list = async (authorization: string) =>
      request(api.server)
        .get('/api/v1/admin/audit-logs')
        .query({ targetId: user.id })
        .set('authorization', authorization);

    const res = await list(await api.adminBearer(test.pool, admin.id));
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(1);
    expect(res.body.data).toMatchObject([
      {
        actor: { id: admin.id, email: admin.email, fullName: admin.full_name },
        action: 'user.ban',
        targetId: user.id,
        targetKey: null,
        changes: { status: ['active', 'banned'] },
        reason: 'Spam',
      },
    ]);
    expect(res.body.data[0].requestId).toEqual(expect.any(String));
    expect((await list(await api.bearer('manager'))).status).toBe(403);
  });
});
