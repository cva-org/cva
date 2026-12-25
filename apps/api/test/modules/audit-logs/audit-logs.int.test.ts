import { databaseError } from '@repo/backend/database';
import { useTestDatabase } from '@repo/backend/testing';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Database } from '#/database/database.service.js';
import { AuditLogsRepository } from '#/modules/audit-logs/audit-logs.repository.js';
import { AuditLogsService } from '#/modules/audit-logs/audit-logs.service.js';
import { AuditActorsReader } from '#/modules/users/audit-actors.reader.js';
import { insertRow, rowsOf, userRow } from '../users/support/rows.js';

const test = useTestDatabase('api');
let db: Database;
let auditLogs: AuditLogsService;
beforeAll(() => {
  db = Database.connect(test.url);
  auditLogs = new AuditLogsService(new AuditLogsRepository(db), new AuditActorsReader(db));
});
afterAll(() => db.close());

async function insertAdmin() {
  const admin = userRow({ role: 'admin' });
  await insertRow(test.pool, 'users', admin);
  return admin;
}

describe('audit logs with a database', () => {
  it('records actions and lists them with their actor', async () => {
    const admin = await insertAdmin();
    const targetId = randomUUID();
    const entry = {
      actorId: admin.id,
      action: 'user.ban',
      targetType: 'user',
      targetId,
      changes: { status: ['active', 'banned'] },
      reason: 'Spam',
      ipAddress: '127.0.0.1',
      requestId: 'req-1',
    } as const;
    await db.transaction(async (tx) => {
      await auditLogs.record(tx, { ...entry, changes: { status: ['active', 'banned'] } });
      await auditLogs.recordMany(tx, [
        { actorId: admin.id, action: 'user.password_reset', targetType: 'user', targetId },
        {
          actorId: admin.id,
          action: 'seat_type.update',
          targetType: 'seat_type',
          targetKey: 'VIP',
        },
      ]);
    });

    const page = await auditLogs.list({
      page: 1,
      limit: 20,
      action: 'user.ban',
      targetType: 'user',
      targetId,
      actorId: admin.id,
    });
    expect(page.total).toBe(1);
    expect(page.items).toMatchObject([
      { ...entry, targetKey: null, actor: { id: admin.id, email: admin.email } },
    ]);
    const { rows } = await test.pool.query(
      'SELECT action FROM api.audit_logs WHERE changes IS NULL ORDER BY action',
    );
    expect(rows).toEqual([{ action: 'seat_type.update' }, { action: 'user.password_reset' }]);
  });

  it('lists newest first and includes the whole millisecond of `to`', async () => {
    const admin = await insertAdmin();
    for (const created_at of [
      '2026-12-01T00:00:00Z',
      '2026-12-02T00:00:00.123456Z',
      '2026-12-02T00:00:00.124Z',
      '2026-12-02T00:00:00.050Z',
    ]) {
      await insertRow(test.pool, 'audit_logs', {
        actor_id: admin.id,
        action: 'user.update',
        target_type: 'user',
        target_id: randomUUID(),
        created_at,
      });
    }

    const { items, total } = await auditLogs.list({
      page: 1,
      limit: 20,
      from: new Date('2026-12-02T00:00:00Z'),
      to: new Date('2026-12-02T00:00:00.123Z'),
    });
    expect(total).toBe(2);
    expect(items.map(({ createdAt }) => createdAt.toISOString())).toEqual([
      '2026-12-02T00:00:00.123Z',
      '2026-12-02T00:00:00.050Z',
    ]);
  });

  it('rolls the action back when logging fails', async () => {
    const admin = await insertAdmin();

    const error: unknown = await db
      .transaction(async (tx) => {
        await tx.query(
          tx.raw.sql`UPDATE api.users SET full_name = 'Changed' RETURNING id`
            .returnsRow({ id: 'pg/uuid@1' })
            .build(),
        );
        // Unknown actor: the foreign key rejects the log.
        await auditLogs.record(tx, {
          actorId: randomUUID(),
          action: 'user.update',
          targetType: 'user',
          targetId: admin.id,
        });
      })
      .catch((err: unknown) => err);

    expect(databaseError(error)?.constraint).toBe('audit_logs_actor_id_fkey');
    expect(await rowsOf(test.pool, 'users', { id: admin.id })).toMatchObject([
      { full_name: 'Test User' },
    ]);
  });
});
