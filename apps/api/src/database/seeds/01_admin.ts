import { PASSWORD_MAX_BYTES } from '@repo/contracts';
import { isEmail } from 'class-validator';
import type { PoolClient } from 'pg';
import { hashPassword } from '../../modules/auth/password.js';
import { createAccount } from './accounts.js';

function readAdmin(env: NodeJS.ProcessEnv) {
  const email = (env.SEED_ADMIN_EMAIL ?? '').toLowerCase();
  const password = env.SEED_ADMIN_PASSWORD ?? '';
  const fullName = (env.SEED_ADMIN_NAME ?? 'Admin').trim();
  const problems = [
    !(isEmail(email) && email.length <= 254) && 'SEED_ADMIN_EMAIL is not a valid email',
    password.length < 8 && 'SEED_ADMIN_PASSWORD needs at least 8 characters',
    Buffer.byteLength(password) > PASSWORD_MAX_BYTES &&
      `SEED_ADMIN_PASSWORD can have at most ${PASSWORD_MAX_BYTES} bytes`,
    !(fullName.length >= 1 && fullName.length <= 100) &&
      'SEED_ADMIN_NAME needs 1 to 100 characters',
  ].filter(Boolean);
  if (problems.length) throw new Error(`Admin seed: ${problems.join('; ')}`);
  return { email, password, fullName };
}

/** The first admin. Skipped when unset; never touches an existing account. */
export async function seedAdmin(client: PoolClient) {
  if (!process.env.SEED_ADMIN_EMAIL && !process.env.SEED_ADMIN_PASSWORD) {
    console.log('Admin seed skipped: SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are not set');
    return;
  }
  const { email, password, fullName } = readAdmin(process.env);
  const created = await createAccount(
    client,
    { email, fullName, role: 'admin' },
    await hashPassword(password),
  );
  console.log(created ? 'Admin seed: created account' : 'Admin seed: account already exists');
}
