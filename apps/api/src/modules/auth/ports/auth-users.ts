import type { Tx } from '#/database/database.service.js';
import type { NewUser, UpdateProfileParams, User } from '#/modules/users/users.model.js';

export interface AuthUserTransaction {
  findByEmail(email: string): Promise<User | undefined>;
  lockById(id: string): Promise<User | undefined>;
  createIfEmailFree(user: NewUser): Promise<User | undefined>;
  updateProfile(id: string, changes: UpdateProfileParams): Promise<User | undefined>;
  markEmailVerified(id: string, at: Date): Promise<void>;
}

/** Accounts as sign-in needs them, owned by the users module. */
export abstract class AuthUsers {
  abstract findByEmail(email: string): Promise<User | undefined>;
  abstract with(tx: Tx): AuthUserTransaction;
}
