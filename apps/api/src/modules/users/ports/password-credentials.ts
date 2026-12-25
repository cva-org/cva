import type { Tx } from '#/database/database.service.js';

/** Passwords of users, owned by the auth module. */
export abstract class PasswordCredentials {
  /** Slow on purpose: call it before opening a transaction. */
  abstract hashPassword(password: string): Promise<string>;
  /** Adds a password or replaces the current one. The user row must be locked first. */
  abstract setPasswordHash(tx: Tx, userId: string, secretHash: string): Promise<void>;
}
