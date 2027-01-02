import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import type { ServiceName } from '../config/service-name.js';
import { createPool } from '../database/pool.js';
import { migratedTemplate, urlOf, withAdmin } from './migrated-template.js';

/** The first file on a new set of migrations also builds the template. */
const SETUP_TIMEOUT_MS = 120_000;

/** A temporary database per test file, emptied before each test. Read it only in hooks and tests. */
export function useTestDatabase(service: ServiceName) {
  const name = `cva_test_${randomUUID().replaceAll('-', '')}`;
  let server: string | undefined;
  let pool: Pool | undefined;

  beforeAll(async () => {
    server = process.env.TEST_DATABASE_URL;
    if (!server) throw new Error('Set TEST_DATABASE_URL to run the database tests');
    const template = await migratedTemplate(server);
    await withAdmin(server, (admin) => admin.query(`CREATE DATABASE ${name} TEMPLATE ${template}`));
    pool = createPool({
      url: urlOf(server, name, service),
      schema: service,
      onError: (err) => console.error('Lost a test database connection', err),
    });
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    await withAdmin(urlOf(ready(server), name), async (admin) => {
      const { rows } = await admin.query<{ table: string }>(
        `SELECT format('%I.%I', schemaname, tablename) AS table FROM pg_tables
         WHERE schemaname IN ('api', 'payment', 'notification')`,
      );
      if (rows.length) await admin.query(`TRUNCATE ${rows.map((row) => row.table).join(', ')}`);
    });
  });

  afterAll(async () => {
    await pool?.end();
    if (server)
      await withAdmin(server, (admin) =>
        admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
      );
  }, SETUP_TIMEOUT_MS);

  return {
    /** Connects with the rights of `role`, by default the service of this test. */
    urlFor: (role: ServiceName | 'migration' = service) => urlOf(ready(server), name, role),
    get pool() {
      return ready(pool);
    },
  };
}

function ready<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('The test database is not ready yet');
  return value;
}
