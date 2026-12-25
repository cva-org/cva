import { Injectable } from '@nestjs/common';
import { AccessTokenService } from '#/common/auth/access-token.service.js';
import type { User } from '#/modules/users/users.model.js';
import { Database, type Tx } from '#/database/database.service.js';
import {
  AccountBannedException,
  EmailNotVerifiedException,
  InvalidCredentialsException,
  InvalidRefreshTokenException,
} from './auth.errors.js';
import type { AuthSession, ClientInfo, SessionRevokedReason } from './auth.model.js';
import { AuthRepository } from './auth.repository.js';
import {
  isSessionActive,
  MAX_ACTIVE_SESSIONS,
  newSessionExpiry,
  nextIdleExpiry,
} from './auth.policy.js';
import { AuthUsers } from './ports/auth-users.js';
import { verifyPassword } from './password.js';
import { digestRefreshToken, newRefreshToken } from './refresh-token.js';

type CreateSessionOptions = {
  remember: boolean;
  client: ClientInfo;
};

export type LoginInput = CreateSessionOptions & {
  /** Lower case. */
  email: string;
  password: string;
};

export type SignInResult = {
  session: AuthSession;
  /** Only its digest is stored. */
  refreshToken: string;
  accessToken: string;
  /** Seconds. */
  expiresIn: number;
};

/** Unknown emails also perform a password identity lookup. */
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

// Lock order: user → identity → session → refresh token.
@Injectable()
export class AuthService {
  constructor(
    private readonly db: Database,
    private readonly users: AuthUsers,
    private readonly repository: AuthRepository,
    private readonly accessTokens: AccessTokenService,
  ) {}

  /** Runs bcrypt before taking locks, then checks the same credentials inside the transaction. */
  async login({ email, password, remember, client }: LoginInput): Promise<SignInResult> {
    const user = await this.users.findByEmail(email);
    const identity = await this.repository.findIdentity(user?.id ?? NIL_UUID, 'password');
    const valid = await verifyPassword(password, identity?.secretHash ?? null);
    if (!user || !identity || !valid) throw new InvalidCredentialsException();

    return this.db.transaction(async (tx) => {
      const lockedUser = await this.users.with(tx).lockById(user.id);
      if (!lockedUser || lockedUser.email !== email) throw new InvalidCredentialsException();

      const auth = this.repository.with(tx);
      const lockedIdentity = await auth.lockPasswordIdentity(lockedUser.id);
      if (lockedIdentity?.id !== identity.id || lockedIdentity.secretHash !== identity.secretHash) {
        throw new InvalidCredentialsException();
      }
      assertCanSignIn(lockedUser);

      const now = new Date();
      await auth.markIdentityUsed(lockedIdentity.id, now);
      return this.openSession(auth, lockedUser, { remember, client }, now);
    });
  }

  async refresh(refreshToken: string | undefined): Promise<SignInResult> {
    if (!refreshToken) throw new InvalidRefreshTokenException();
    const digest = digestRefreshToken(refreshToken);
    const owner = await this.repository.findRefreshTokenOwner(digest);
    if (!owner) throw new InvalidRefreshTokenException();

    const result = await this.db.transaction(async (tx) => {
      const user = await this.users.with(tx).lockById(owner.userId);
      if (!user) return null;

      const auth = this.repository.with(tx);
      const session = await auth.lockSession(owner.sessionId);
      if (!session || session.userId !== user.id) return null;

      const storedToken = await auth.lockRefreshToken(digest);
      if (!storedToken || storedToken.sessionId !== session.id) return null;
      const now = new Date();

      // Commit the revocation before throwing the HTTP error.
      if (storedToken.consumedAt) {
        await auth.revokeSessionsByIds([session.id], 'replay', now);
        return null;
      }
      if (!isSessionActive(session, now) || user.status !== 'active') return null;

      const idleExpiresAt = nextIdleExpiry(session, now);
      await auth.consumeRefreshToken(storedToken.id, now);
      await auth.markSessionRefreshed(session.id, now, idleExpiresAt);
      const nextRefreshToken = newRefreshToken();
      await auth.addRefreshToken(session.id, digestRefreshToken(nextRefreshToken), now);

      return this.issueTokens(
        user,
        { ...session, lastRefreshedAt: now, idleExpiresAt },
        nextRefreshToken,
      );
    });

    if (!result) throw new InvalidRefreshTokenException();
    return result;
  }

  /** A rotated token still identifies the session to revoke. */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const owner = await this.repository.findRefreshTokenOwner(digestRefreshToken(refreshToken));
    if (!owner) return;

    await this.db.transaction(async (tx) => {
      const user = await this.users.with(tx).lockById(owner.userId);
      if (!user) return;
      await this.repository.with(tx).revokeSessionsByIds([owner.sessionId], 'logout', new Date());
    });
  }

  async logoutAll(userId: string): Promise<void> {
    await this.db.transaction((tx) => this.revokeSessions(tx, userId, 'logout_all'));
  }

  async ownsRefreshToken(userId: string, refreshToken: string | undefined): Promise<boolean> {
    if (!refreshToken) return false;
    const owner = await this.repository.findRefreshTokenOwner(digestRefreshToken(refreshToken));
    return owner?.userId === userId;
  }

  /** Opens a session for a user whose identity the caller has authenticated. */
  async createSession(
    tx: Tx,
    userId: string,
    options: CreateSessionOptions,
  ): Promise<SignInResult> {
    const user = await this.users.with(tx).lockById(userId);
    if (!user) throw new InvalidCredentialsException();
    assertCanSignIn(user);
    return this.openSession(this.repository.with(tx), user, options, new Date());
  }

  async revokeSessions(
    tx: Tx,
    userId: string,
    reason: SessionRevokedReason,
    { exceptSessionId }: { exceptSessionId?: string } = {},
  ): Promise<number> {
    await this.users.with(tx).lockById(userId);
    return this.repository
      .with(tx)
      .revokeActiveSessionsOf(userId, reason, new Date(), exceptSessionId);
  }

  /** The user row is already locked. */
  private async openSession(
    auth: AuthRepository<Tx>,
    user: User,
    { remember, client }: CreateSessionOptions,
    now: Date,
  ): Promise<SignInResult> {
    const active = await auth.listActiveSessions(user.id, now);
    const overflow = active.length - (MAX_ACTIVE_SESSIONS - 1);
    if (overflow > 0) {
      await auth.revokeSessionsByIds(
        active.slice(0, overflow).map(({ id }) => id),
        'session_limit',
        now,
      );
    }

    const session = await auth.createSession({
      userId: user.id,
      remember,
      client,
      createdAt: now,
      ...newSessionExpiry(remember, now),
    });
    const refreshToken = newRefreshToken();
    await auth.addRefreshToken(session.id, digestRefreshToken(refreshToken), now);

    return this.issueTokens(user, session, refreshToken);
  }

  private async issueTokens(
    user: User,
    session: AuthSession,
    refreshToken: string,
  ): Promise<SignInResult> {
    const accessToken = await this.accessTokens.issue({
      userId: user.id,
      sessionId: session.id,
      role: user.role,
      cinemaId: user.cinemaId ?? undefined,
    });
    return { session, refreshToken, accessToken, expiresIn: this.accessTokens.ttlSeconds };
  }
}

function assertCanSignIn(user: User) {
  if (user.status === 'banned') throw new AccountBannedException();
  if (!user.emailVerifiedAt) throw new EmailNotVerifiedException();
}
