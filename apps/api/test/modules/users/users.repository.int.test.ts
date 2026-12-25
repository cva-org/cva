import { useTestDatabase } from '@repo/backend/testing';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Database } from '#/database/database.service.js';
import { AccessScopesReader } from '#/modules/users/access-scopes.reader.js';
import { CinemaEmployeesReader } from '#/modules/users/cinema-employees.reader.js';
import { UsersRepository } from '#/modules/users/users.repository.js';
import { cinemaRow, insertRow, userRow } from './support/rows.js';

const test = useTestDatabase('api');
let db: Database;
let users: UsersRepository;
beforeAll(() => {
  db = Database.connect(test.url);
  users = new UsersRepository(db);
});
afterAll(() => db.close());

describe('UsersRepository', () => {
  it('creates a user once per email and maps every column', async () => {
    const at = new Date('2026-12-01T00:00:00.000Z');
    const input = { email: 'an@example.com', fullName: 'An', role: 'customer' as const };

    const created = await db.transaction((tx) =>
      users.with(tx).createIfEmailFree({ ...input, emailVerifiedAt: at }),
    );
    expect(created).toMatchObject({ ...input, emailVerifiedAt: at, cinemaId: null, phone: null });
    expect(created?.createdAt).toBeInstanceOf(Date);

    await expect(
      db.transaction((tx) => users.with(tx).createIfEmailFree({ ...input, emailVerifiedAt: null })),
    ).resolves.toBeUndefined();
    expect(await users.findByEmail('an@example.com')).toEqual(created);
  });

  it('keeps a date of birth as the same calendar day', async () => {
    const row = userRow();
    await insertRow(test.pool, 'users', row);

    const saved = await users.updateProfile(row.id, { dateOfBirth: '2000-02-29' });
    expect(saved).toMatchObject({ dateOfBirth: '2000-02-29', fullName: 'Test User' });
    expect((await users.updateProfile(row.id, { dateOfBirth: null }))?.dateOfBirth).toBeNull();
  });

  it('verifies an email once and keeps the first time', async () => {
    const row = userRow();
    await insertRow(test.pool, 'users', row);
    const first = new Date('2026-12-01T00:00:00Z');

    for (const at of [first, new Date('2026-12-02T00:00:00Z')]) {
      await db.transaction((tx) => users.with(tx).markEmailVerified(row.id, at));
    }
    expect((await users.findById(row.id))?.emailVerifiedAt).toEqual(first);
  });

  it('locks the actor, the target and, when asked, every active admin in id order', async () => {
    const rows = [
      userRow({ role: 'admin' }),
      userRow({ role: 'admin' }),
      userRow({ role: 'admin', status: 'banned' }),
      userRow(),
    ] as const;
    for (const row of rows) await insertRow(test.pool, 'users', row);
    const [actor, otherAdmin, , target] = rows;

    await db.transaction(async (tx) => {
      const locked = await users.with(tx).lockForAdminWrite(actor.id, target.id, true);
      expect(locked.map(({ id }) => id)).toEqual([actor.id, otherAdmin.id, target.id].sort());
      const { rows: free } = await test.pool.query<{ id: string }>(
        'SELECT id FROM api.users FOR UPDATE SKIP LOCKED',
      );
      expect(free.map(({ id }) => id)).toEqual([rows[2].id]);
    });
  });

  it('pages without gaps, filters, and matches % and _ literally', async () => {
    const created_at = '2026-01-01T00:00:00Z';
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    for (const n of [3, 1, 4, 2]) {
      await insertRow(test.pool, 'users', {
        ...userRow({ id: id(n), created_at, email_verified_at: n === 1 ? created_at : null }),
        email: n === 1 ? 'a_b@example.com' : `axb${n}@example.com`,
      });
    }
    const list = (extra: object) =>
      users.list({ page: 1, limit: 2, sort: ['createdAt:desc'], ...extra });
    const ids = async (extra: object) => (await list(extra)).items.map((user) => user.id);

    expect(await ids({})).toEqual([id(1), id(2)]);
    expect(await ids({ page: 2 })).toEqual([id(3), id(4)]);
    expect((await list({})).total).toBe(4);
    expect(await ids({ q: 'A_B' })).toEqual([id(1)]);
    expect(await list({ emailVerified: true })).toMatchObject({ total: 1, items: [{ id: id(1) }] });
    expect((await list({ emailVerified: false, role: 'customer', status: 'active' })).total).toBe(
      3,
    );
    expect(await ids({ sort: ['email:desc'] })).toEqual([id(4), id(3)]);
  });
});

describe('user readers', () => {
  it('reads the scope of active users and the cinemas that have employees', async () => {
    const [cinema, empty] = [cinemaRow(), cinemaRow()];
    await insertRow(test.pool, 'cinemas', cinema);
    await insertRow(test.pool, 'cinemas', empty);
    const staff = userRow({ role: 'staff', cinema_id: cinema.id });
    const banned = userRow({ role: 'manager', cinema_id: cinema.id, status: 'banned' });
    await insertRow(test.pool, 'users', staff);
    await insertRow(test.pool, 'users', banned);

    const scopes = await new AccessScopesReader(db).byIds([staff.id, banned.id, randomUUID()]);
    expect([...scopes]).toEqual([[staff.id, { role: 'staff', cinemaId: cinema.id }]]);
    const assigned = await db.transaction((tx) =>
      new CinemaEmployeesReader().assignedCinemaIds(tx, [cinema.id, empty.id]),
    );
    expect([...assigned]).toEqual([cinema.id]);
  });
});
