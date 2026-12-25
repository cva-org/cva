import { createPool } from '@repo/backend/database';
import type { PoolClient } from 'pg';
import { seedAdmin } from './seeds/01_admin.js';
import { seedDemoCatalog } from './seeds/02_demo_catalog.js';
import { seedTicketPrices } from './seeds/03_ticket_prices.js';
import { seedDemoAccounts } from './seeds/04_demo_accounts.js';

const SEEDS: readonly ((client: PoolClient) => Promise<void>)[] = [
  seedAdmin,
  seedDemoCatalog,
  seedTicketPrices,
  seedDemoAccounts,
];

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');

const pool = createPool({ url, schema: 'api', max: 1 });
const client = await pool.connect();
try {
  // Each seed commits on its own, so a failing one keeps the earlier ones.
  for (const seed of SEEDS) {
    await client.query('BEGIN');
    try {
      await seed(client);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
} finally {
  client.release();
  await pool.end();
}
