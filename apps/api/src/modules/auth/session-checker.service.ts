import { Injectable } from '@nestjs/common';
import type { AuthContext } from '#/common/auth/auth-context.js';
import { SessionChecker } from '#/common/auth/session-checker.js';
import { AuthRepository } from './auth.repository.js';
import { AccessScopes } from './ports/access-scopes.js';

/** Current role, cinema and session of the caller, checked on permission routes. */
@Injectable()
export class CurrentSessionChecker implements SessionChecker {
  constructor(
    private readonly users: AccessScopes,
    private readonly sessions: AuthRepository,
  ) {}

  async isCurrent(auth: AuthContext): Promise<boolean> {
    const [scopes, active] = await Promise.all([
      this.users.byIds([auth.userId]),
      this.sessions.hasActiveSession(auth.userId, auth.sessionId, new Date()),
    ]);
    const user = scopes.get(auth.userId);
    return active && user?.role === auth.role && user.cinemaId === (auth.cinemaId ?? null);
  }
}
