import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

type Values = Record<string, unknown>;

/** Plain SQL helpers, so tests do not check the repositories with themselves. */
export async function insertRow(pool: Pool, table: string, values: Values): Promise<void> {
  const names = Object.keys(values);
  await pool.query(
    `INSERT INTO api.${table} (${names.join(', ')}) VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(values),
  );
}

export async function rowsOf<T extends Values = Values>(
  pool: Pool,
  table: string,
  where: Values = {},
  orderBy = '1',
): Promise<T[]> {
  const names = Object.keys(where);
  const filter = names.map((name, i) => `${name} = $${i + 1}`).join(' AND ') || 'true';
  const { rows } = await pool.query<T>(
    `SELECT * FROM api.${table} WHERE ${filter} ORDER BY ${orderBy}`,
    Object.values(where),
  );
  return rows;
}

export function cinemaRow() {
  const id = randomUUID();
  return {
    id,
    name: `Cinema ${id}`,
    slug: `cinema-${id}`,
    street_address: '1 Le Loi',
    ward: 'Ben Thanh',
    province: 'Ho Chi Minh',
    status: 'active',
  };
}

export function userRow(overrides: Values = {}) {
  const id = randomUUID();
  return { id, email: `user-${id}@example.com`, full_name: 'Test User', ...overrides };
}
