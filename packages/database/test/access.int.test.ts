import { createPool } from '@repo/backend/database';
import { runPrisma, useTestDatabase } from '@repo/backend/testing';
import { Client } from 'pg';
import { describe, expect, it, vi } from 'vitest';

const database = useTestDatabase('api');

/** SQLSTATE of the query run with the rights of `role`, or undefined when it succeeds. */
async function failure(role: 'api' | 'payment' | 'notification', sql: string) {
  const client = new Client({ connectionString: database.urlFor(role) });
  await client.connect();
  try {
    await client.query(sql);
    return undefined;
  } catch (err) {
    return (err as { code?: string }).code;
  } finally {
    await client.end();
  }
}

const INSUFFICIENT_PRIVILEGE = '42501';

describe('migrations', () => {
  it('leave the database as the combined contract describes it', async () => {
    await expect(runPrisma(['db', 'verify'], database.urlFor('migration'))).resolves.toBeDefined();
  }, 60_000);
});

describe('service roles', () => {
  it('lets api read and write its own tables', async () => {
    const insert = `INSERT INTO api.cinemas (name, slug, street_address, ward, province)
                    VALUES ('A', 'a', 'S', 'W', 'P')`;
    expect(await failure('api', insert)).toBeUndefined();
    expect(await failure('api', `UPDATE api.cinemas SET name = 'B'`)).toBeUndefined();
    expect(await failure('api', 'DELETE FROM api.cinemas')).toBeUndefined();
  });

  it.each(['payment', 'notification'] as const)('keeps %s out of the api schema', async (role) => {
    expect(await failure(role, 'SELECT * FROM api.cinemas')).toBe(INSUFFICIENT_PRIVILEGE);
  });

  it.each([
    ['payment', 'api'],
    ['notification', 'api'],
    ['payment', 'notification'],
  ] as const)('keeps a future table of %s from %s', async (owner, other) => {
    const migration = new Client({ connectionString: database.urlFor('migration') });
    await migration.connect();
    await migration.query(`CREATE TABLE ${owner}.probes (id int)`);
    await migration.end();

    const read = `SELECT * FROM ${owner}.probes`;
    expect(await failure(owner, read)).toBeUndefined();
    expect(await failure(other, read)).toBe(INSUFFICIENT_PRIVILEGE);

    const cleanup = new Client({ connectionString: database.urlFor('migration') });
    await cleanup.connect();
    await cleanup.query(`DROP TABLE ${owner}.probes`);
    await cleanup.end();
  });

  it('gives every service role a schema and a statement timeout', async () => {
    const { rows } = await database.pool.query(
      `SELECT rolname, rolconfig FROM pg_roles
       WHERE rolname IN ('api', 'payment', 'notification') ORDER BY rolname`,
    );
    expect(rows).toEqual(
      ['api', 'notification', 'payment'].map((role) => ({
        rolname: role,
        rolconfig: [`search_path=${role}`, 'statement_timeout=5s'],
      })),
    );
  });

  it('does not let a service change tables', async () => {
    expect(await failure('api', 'CREATE TABLE api.extra (id int)')).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await failure('api', 'ALTER TABLE api.cinemas ADD extra int')).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
    expect(await failure('api', 'DROP TABLE api.cinemas')).toBe(INSUFFICIENT_PRIVILEGE);
  });
});

describe('createPool', () => {
  it('sets the schema and the statement timeout on every connection', async () => {
    const pool = createPool({
      url: database.urlFor(),
      schema: 'api',
      statementTimeoutMs: 100,
      onError: vi.fn(),
    });
    try {
      const { rows } = await pool.query('SELECT current_schema() AS schema');
      expect(rows).toEqual([{ schema: 'api' }]);
      await expect(pool.query('SELECT pg_sleep(5)')).rejects.toMatchObject({ code: '57014' });
    } finally {
      await pool.end();
    }
  });

  it('reports a lost idle connection and connects again', async () => {
    const onError = vi.fn();
    const pool = createPool({ url: database.urlFor(), schema: 'api', max: 1, onError });
    try {
      const { rows } = await pool.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      const admin = new Client({ connectionString: process.env.TEST_DATABASE_URL });
      await admin.connect();
      await admin.query('SELECT pg_terminate_backend($1)', [rows[0]?.pid]);
      await admin.end();
      await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
      await expect(pool.query('SELECT 1')).resolves.toBeDefined();
    } finally {
      await pool.end();
    }
  });
});
