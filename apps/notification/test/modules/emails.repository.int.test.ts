import { randomUUID } from 'node:crypto';
import { useTestDatabase } from '@repo/backend/testing';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, onTestFinished } from 'vitest';
import { Database } from '#/database/database.service.js';
import { EmailsRepository } from '#/modules/emails/emails.repository.js';
import { EmailsService } from '#/modules/emails/emails.service.js';
import { createFakeMailer } from '../fakes/mailer.js';
import { createTestApp, signAsApi, silentLogger } from '../helpers.js';

const testDb = useTestDatabase('notification');
let db!: Database;
let repo!: EmailsRepository;

beforeAll(() => {
  db = Database.connect(testDb.url);
  repo = new EmailsRepository(db);
});
afterAll(() => db.close());

const now = new Date('2026-12-22T00:00:00Z');
const input = {
  template: 'email-change' as const,
  to: 'guest@example.org',
  idempotencyKey: 'test',
  data: { fullName: 'Guest', code: '834722', expiresInMinutes: 10 },
};
type OutboxRow = {
  status: string;
  attempts: number;
  last_error: string | null;
  payload: Record<string, unknown>;
};

async function firstMessage(): Promise<OutboxRow> {
  const { rows } = await db.pool.query<OutboxRow>('SELECT * FROM outbox_messages LIMIT 1');
  return rows[0]!;
}

async function logs(column: 'id' | 'status' | 'error'): Promise<unknown[]> {
  const { rows } = await db.pool.query<Record<string, unknown>>('SELECT * FROM email_logs');
  return rows.map((row) => row[column]);
}

async function enqueue() {
  const result = await repo.createOrFind({
    type: input.template,
    idempotencyKey: randomUUID(),
    recipient: input.to,
    payload: input.data,
    createdAt: now,
    availableAt: now,
  });
  return result.message;
}

it('accepts concurrent duplicates once and erases the code on delivery', async () => {
  const mailer = createFakeMailer();
  const nest = await createTestApp({ mailer, database: Database.connect(testDb.url) });
  onTestFinished(() => nest.close());
  const app = nest.getHttpServer();
  const token = await signAsApi('notification', 'emails:send');
  const post = () =>
    request(app)
      .post('/api/v1/internal/emails')
      .set('Authorization', 'Bearer ' + token)
      .set('x-request-id', 'accept')
      .send(input)
      .expect(202);
  const [first, second] = await Promise.all([post(), post()]);
  expect(first.body.data.id).toBe(second.body.data.id);
  expect(first.headers['x-request-id']).toBe('accept');
  expect(mailer.sent).toHaveLength(1);
  expect(await logs('status')).toEqual(['sent']);
  const row = await firstMessage();
  expect(row.status).toBe('sent');
  expect(row.payload).not.toHaveProperty('code');
});

it('skips a locked row, leases distinct rows and only reclaims after the lease', async () => {
  const held = await enqueue();
  await enqueue();
  await enqueue();
  const lease = new Date(now.getTime() + 60000);
  const lock = await db.pool.connect();
  try {
    await lock.query('BEGIN');
    await lock.query('SELECT id FROM outbox_messages WHERE id = $1 FOR UPDATE', [held.id]);
    const [a, b] = await Promise.all([repo.claimDue(1, now, lease), repo.claimDue(1, now, lease)]);
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(new Set([held.id, a[0]!.id, b[0]!.id]).size).toBe(3);
    expect(await repo.claimDue(20, now, lease)).toEqual([]);
  } finally {
    await lock.query('ROLLBACK');
    lock.release();
  }

  expect(await repo.claimDue(20, now, lease)).toHaveLength(1);
  expect(await repo.claimDue(20, lease, new Date(lease.getTime() + 60000))).toHaveLength(3);
});

it('rolls back terminal delivery and preserves the OTP when the log insert fails', async () => {
  const row = await enqueue();
  await expect(
    repo.markSent({
      ...row,
      recipient: 'a'.repeat(256),
      sentAt: now,
      providerMessageId: null,
      redactedPayload: {},
    }),
  ).rejects.toMatchObject({ sqlState: '22001' });
  expect(await firstMessage()).toMatchObject({
    status: 'pending',
    payload: input.data,
  });
  expect(await logs('id')).toEqual([]);
});

it('retains retry payload, redacts terminal payload and never persists SMTP content', async () => {
  const mailer = createFakeMailer();
  mailer.failAlways(new Error(input.data.code, { cause: new Error('test-sensitive-body') }));
  let time = now;
  const service = new EmailsService(repo, mailer, silentLogger, () => time);
  await service.send(input);
  expect(await firstMessage()).toMatchObject({
    attempts: 1,
    last_error: 'smtp',
    payload: input.data,
  });
  time = new Date(now.getTime() + 600000);
  expect(await service.retryDue()).toBe(1);
  const final = await firstMessage();
  expect(final).toMatchObject({ status: 'failed', attempts: 1, last_error: 'expired' });
  expect(final.payload).not.toHaveProperty('code');
  expect(await logs('error')).toEqual(['expired']);
});

it('does not overwrite terminal state or append duplicate logs', async () => {
  const message = await enqueue();
  const fields = { ...message, redactedPayload: {} };
  await Promise.all([
    repo.markSent({ ...fields, providerMessageId: 'ok', sentAt: now }),
    repo.markFailed({ ...fields, attempts: 5, failedAt: now, lastError: 'smtp' }),
  ]);
  const { status } = await firstMessage();
  expect(['sent', 'failed']).toContain(status);
  expect(await logs('status')).toEqual([status]);
});

it('erases a failed OTP and keeps raw SMTP errors out of both tables', async () => {
  const mailer = createFakeMailer();
  mailer.failAlways(new Error('Message body ' + input.data.code));
  const service = new EmailsService(repo, mailer, silentLogger, () => now);
  const row = await enqueue();
  await db.pool.query('UPDATE outbox_messages SET attempts = 4 WHERE id = $1', [row.id]);
  await service.retryDue();
  const final = await firstMessage();
  expect(final).toMatchObject({ status: 'failed', attempts: 5, last_error: 'smtp' });
  expect(final.payload).not.toHaveProperty('code');
  expect(await logs('error')).toEqual(['smtp']);
});
