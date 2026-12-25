import type { Role } from '@repo/contracts';

export type UserScope = { role: Role; cinemaId: string | null };

/** Current role and cinema of accounts, owned by the users module. */
export abstract class AccessScopes {
  abstract byIds(ids: readonly string[]): Promise<Map<string, UserScope>>;
}
