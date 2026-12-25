import type { PoolClient } from 'pg';

const listId = 'bafcbdd9-002c-47e4-b018-e14c86ceeba1';
const base = { STANDARD: 75000, VIP: 90000, COUPLE: 150000 };

export async function seedTicketPrices(client: PoolClient) {
  // Never extend or replace a chain calendar managed by an operator.
  const other = await client.query(
    'SELECT 1 FROM api.price_lists WHERE cinema_id IS NULL AND id <> $1 LIMIT 1',
    [listId],
  );
  if (other.rows.length) return;
  const { rows } = await client.query<{ code: string }>(
    'SELECT code FROM api.seat_types WHERE code = ANY ($1)',
    [Object.keys(base)],
  );
  if (!rows.length) return;
  await client.query(
    `INSERT INTO api.price_lists (id, name, valid_from)
     VALUES ($1, 'Default ticket prices', '2026-01-01') ON CONFLICT (id) DO NOTHING`,
    [listId],
  );
  const codes = new Set(rows.map((row) => row.code));
  for (const [code, amount] of Object.entries(base)) {
    if (!codes.has(code)) continue;
    await client.query(
      `INSERT INTO api.seat_prices (price_list_id, seat_type_code, amount)
       VALUES ($1, $2, $3) ON CONFLICT (price_list_id, seat_type_code) DO NOTHING`,
      [listId, code, amount],
    );
  }
}
