import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { createPool } from '../database/pool.js';
import { migratedTemplate, urlOf, withAdmin } from './migrated-template.js';

export type TestDatabase = { url: string; drop: () => Promise<void> };

/** The Postgres of docker/compose.yaml with its default port. */
const LOCAL_URL = 'postgres://postgres:postgres@localhost:5442/cinema_nest_test';

function serverUrl(): string {
  return process.env.TEST_DATABASE_URL ?? LOCAL_URL;
}

/** A migrated database of its own, copied from the template. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const server = serverUrl();
  const template = await migratedTemplate(server);
  const name = `cinema_test_${randomUUID().replaceAll('-', '')}`;
  await withAdmin(server, (client) => client.query(`CREATE DATABASE ${name} TEMPLATE ${template}`));
  return {
    url: urlOf(server, name),
    drop: async () => {
      await withAdmin(server, (client) =>
        client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
      );
    },
  };
}

/** Empties every table of the services, the base seat types included. */
export async function truncateAll(pool: Pool): Promise<void> {
  const { rows } = await pool.query<{ name: string }>(
    `SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables
     WHERE schemaname IN ('api', 'notification')`,
  );
  if (rows.length) await pool.query(`TRUNCATE ${rows.map((row) => row.name).join(', ')}`);
}

/**
 * One temporary database for the calling test file, emptied before each test and dropped at the
 * end. `url` and `pool` can be read only from hooks and tests.
 */
export function useTestDatabase(schema: 'api' | 'notification') {
  let database: TestDatabase | undefined;
  let pool: Pool | undefined;

  beforeAll(async () => {
    database = await createTestDatabase();
    pool = createPool({ url: database.url, schema });
  }, 60_000);

  beforeEach(async () => {
    if (pool) await truncateAll(pool);
  });

  afterAll(async () => {
    await pool?.end();
    await database?.drop();
  }, 60_000);

  const ready = <T>(value: T | undefined): T => {
    if (value === undefined) throw new Error('The test database is not ready yet');
    return value;
  };
  return {
    get url() {
      return ready(database).url;
    },
    get pool() {
      return ready(pool);
    },
  };
}
