import { Pool } from 'pg';

export type DatabaseOptions = {
  url: string;
  /** Postgres schema put on `search_path`, so raw SQL and `current_schema()` see it. */
  schema: string;
  statementTimeoutMs?: number;
  max?: number;
};

const DEFAULT_STATEMENT_TIMEOUT_MS = 5000;

/** Every connection gets its search_path and statement_timeout before the first query runs. */
export function createPool({
  url,
  schema,
  statementTimeoutMs = DEFAULT_STATEMENT_TIMEOUT_MS,
  max = 10,
}: DatabaseOptions): Pool {
  const pool = new Pool({
    connectionString: url,
    max,
    // The pool awaits this; the published types say `void`.
    onConnect: async (client) => {
      await client.query(
        "SELECT set_config('search_path', $1, false), set_config('statement_timeout', $2, false)",
        [schema, String(statementTimeoutMs)],
      );
    },
  });
  // Without a listener, a lost idle connection would crash the process.
  pool.on('error', (error) => {
    console.error('Idle database connection failed', error);
  });
  return pool;
}
