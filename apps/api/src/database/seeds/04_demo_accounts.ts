import { isCinemaRole, passwordProblem } from '@repo/contracts';
import type { PoolClient } from 'pg';
import { hashPassword } from '../../modules/auth/password.js';
import { DEMO_CINEMA_ID } from '../demo-catalog/venues.js';
import { createAccount } from './accounts.js';

const DEMO_ACCOUNTS = [
  { email: 'demo-customer@cinema.local', fullName: 'Demo Customer', role: 'customer' },
  { email: 'demo-staff@cinema.local', fullName: 'Demo Staff', role: 'staff' },
  { email: 'demo-manager@cinema.local', fullName: 'Demo Manager', role: 'manager' },
  { email: 'demo-admin@cinema.local', fullName: 'Demo Admin', role: 'admin' },
] as const;

/**
 * One account per role, for local and staging only. Never touches an existing account.
 * There is no default password: staging is public, and one of the accounts is an admin.
 */
export async function seedDemoAccounts(client: PoolClient) {
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password) {
    console.log('Demo seed skipped: SEED_DEMO_PASSWORD is not set');
    return;
  }
  const problem = passwordProblem(password);
  if (problem) throw new Error(`Demo seed: SEED_DEMO_PASSWORD: ${problem}`);
  const secretHash = await hashPassword(password);

  const { rows } = await client.query<{ id: string }>(
    "SELECT id FROM api.cinemas WHERE id = $1 AND status <> 'closed'",
    [DEMO_CINEMA_ID],
  );
  const cinema = rows[0];
  if (!cinema) console.log('Demo staff and manager skipped: their cinema is missing or closed');
  let created = 0;
  for (const account of DEMO_ACCOUNTS) {
    const needsCinema = isCinemaRole(account.role);
    if (needsCinema && !cinema) continue;
    const cinemaId = needsCinema ? cinema?.id : null;
    if (await createAccount(client, { ...account, cinemaId }, secretHash)) created += 1;
  }
  console.log(`Demo seed: created ${created} of ${DEMO_ACCOUNTS.length} accounts`);
}
