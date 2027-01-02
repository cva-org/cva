import { Pool } from 'pg';

export type DatabaseOptions = {
  url: string;
  /** Put on `search_path`, so raw SQL can name tables without their schema. */
  schema: string;
  /** Called when an idle connection is lost. The pool opens a new one by itself. */
  onError: (err: Error) => void;
  /** Default 5 seconds. It also limits how long a query waits for a lock. */
  statementTimeoutMs?: number;
  /** Connections per instance, 10 by default. */
  max?: number;
};

/** Every connection gets its search_path and statement_timeout before the first query runs. */
export function createPool({
  url,
  schema,
  onError,
  statementTimeoutMs = 5000,
  max = 10,
}: DatabaseOptions): Pool {
  const pool = new Pool({
    connectionString: url,
    max,
    onConnect: async (client) => {
      await client.query(
        "SELECT set_config('search_path', $1, false), set_config('statement_timeout', $2, false)",
        [schema, String(statementTimeoutMs)],
      );
    },
  });
  // Without a listener, a lost idle connection would crash the process.
  pool.on('error', onError);
  return pool;
}
