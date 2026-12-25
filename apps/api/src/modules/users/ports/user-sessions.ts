import type { Tx } from '#/database/database.service.js';
import type { SessionRevokedReason } from '../../auth/auth.model.js';

/** Sessions of users, owned by the auth module. */
export abstract class UserSessions {
  /** Signs the user out everywhere; permission routes check the session again. */
  abstract revokeSessions(tx: Tx, userId: string, reason: SessionRevokedReason): Promise<unknown>;
}
