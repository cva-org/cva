import { Injectable } from '@nestjs/common';
import { Database } from '#/database/database.service.js';
import { CannotRevokeCurrentSessionException, SessionNotFoundException } from './auth.errors.js';
import type { AuthSession } from './auth.model.js';
import { AuthRepository } from './auth.repository.js';
import { isSessionActive } from './auth.policy.js';
import { AuthUsers } from './ports/auth-users.js';

export type RevokeSessionInput = {
  userId: string;
  sessionId: string;
  currentSessionId: string;
};

// Lock order: user → session, as in AuthService.
@Injectable()
export class SessionsService {
  constructor(
    private readonly db: Database,
    private readonly users: AuthUsers,
    private readonly repository: AuthRepository,
  ) {}

  /** Returns active sessions of the caller, newest refresh first. */
  async list(userId: string): Promise<AuthSession[]> {
    return this.repository.listActiveSessions(userId, new Date(), 'desc');
  }

  /** Revokes one active session belonging to the caller (never the current session). */
  async revoke({ userId, sessionId, currentSessionId }: RevokeSessionInput): Promise<void> {
    if (sessionId === currentSessionId) throw new CannotRevokeCurrentSessionException();

    await this.db.transaction(async (tx) => {
      const user = await this.users.with(tx).lockById(userId);
      if (!user) throw new SessionNotFoundException();

      const auth = this.repository.with(tx);
      const session = await auth.lockSession(sessionId);
      const now = new Date();
      if (!session || session.userId !== user.id || !isSessionActive(session, now)) {
        throw new SessionNotFoundException();
      }

      await auth.revokeSessionsByIds([session.id], 'session_deleted', now);
    });
  }
}
