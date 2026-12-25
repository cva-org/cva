import type { PoolClient } from 'pg';

type NewAccount = { email: string; fullName: string; role: string; cinemaId?: string | null };

/** A verified account that signs in with a password. False when the email is taken. */
export async function createAccount(
  client: PoolClient,
  account: NewAccount,
  secretHash: string,
): Promise<boolean> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO api.users (email, full_name, role, cinema_id, email_verified_at)
     VALUES ($1, $2, $3, $4, now()) ON CONFLICT (email) DO NOTHING RETURNING id`,
    [account.email, account.fullName, account.role, account.cinemaId ?? null],
  );
  const user = rows[0];
  if (!user) return false;
  await client.query(
    `INSERT INTO api.auth_identities (user_id, provider, subject, secret_hash)
     VALUES ($1, 'password', $1::uuid::text, $2)`,
    [user.id, secretHash],
  );
  return true;
}
