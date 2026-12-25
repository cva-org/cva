import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';

/** The same key gives the same id everywhere, so a rerun finds its rows and local matches staging. */
export function seedId(key: string) {
  const hex = createHash('sha256').update(`cinova:catalog:v1:${key}`).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

type Row = Readonly<Record<string, unknown>>;

/** Rows that already exist stay as they are. Returns how many were created. */
export async function insertRows(
  client: PoolClient,
  table: string,
  rows: readonly Row[],
): Promise<number> {
  return (await insert(client, table, rows, '')).rowCount ?? 0;
}

/** Same as `insertRows`, and returns the ids created now. */
export async function insertNew(
  client: PoolClient,
  table: string,
  rows: readonly (Row & { id: string })[],
): Promise<Set<string>> {
  const created = await insert(client, table, rows, 'RETURNING id');
  return new Set(created.rows.map((row) => row.id));
}

function insert(client: PoolClient, table: string, rows: readonly Row[], returning: string) {
  const target = `api.${client.escapeIdentifier(table)}`;
  const columns = Object.keys(rows[0] ?? {})
    .map((name) => client.escapeIdentifier(name))
    .join(', ');
  if (!columns) throw new Error(`No rows to insert into ${table}`);
  return client.query<{ id: string }>(
    `INSERT INTO ${target} (${columns})
     SELECT ${columns} FROM jsonb_populate_recordset(NULL::${target}, $1::jsonb)
     ON CONFLICT DO NOTHING ${returning}`,
    [JSON.stringify(rows)],
  );
}
