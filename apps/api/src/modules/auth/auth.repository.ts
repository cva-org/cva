import type { Db, Tx } from '#/database/database.service.js';
import type {
  AuthIdentity,
  AuthProvider,
  AuthSession,
  NewSession,
  SessionRevokedReason,
} from './auth.model.js';

type IdentityRow = {
  id: string;
  user_id: string;
  provider: string;
  secret_hash: string | null;
};

type SessionRow = {
  id: string;
  user_id: string;
  remember: boolean;
  created_at: Date;
  last_refreshed_at: Date;
  idle_expires_at: Date;
  absolute_expires_at: Date;
  revoked_at: Date | null;
  revoked_reason: string | null;
  user_agent: string | null;
  ip_address: string | null;
};

const IDENTITY_COLUMNS = ['id', 'user_id', 'provider', 'secret_hash'] as const;
const SESSION_COLUMNS = [
  'id',
  'user_id',
  'remember',
  'created_at',
  'last_refreshed_at',
  'idle_expires_at',
  'absolute_expires_at',
  'revoked_at',
  'revoked_reason',
  'user_agent',
  'ip_address',
] as const;

/** `lock…` methods and writes need a transaction (`with(tx)`). */
export class AuthRepository<T extends Db = Db> {
  constructor(private readonly db: T) {}

  with(tx: Tx): AuthRepository<Tx> {
    return new AuthRepository(tx);
  }

  private get identities() {
    return this.db.sql.api.auth_identities;
  }

  private get sessions() {
    return this.db.sql.api.auth_sessions;
  }

  private get tokens() {
    return this.db.sql.api.auth_refresh_tokens;
  }

  // Identities

  async findIdentity(userId: string, provider: AuthProvider): Promise<AuthIdentity | undefined> {
    const [row] = await this.db.query(
      this.identities
        .select(...IDENTITY_COLUMNS)
        .where((f, fns) => fns.and(fns.eq(f.user_id, userId), fns.eq(f.provider, provider)))
        .limit(1)
        .build(),
    );
    return row && toIdentity(row);
  }

  async lockPasswordIdentity(
    this: AuthRepository<Tx>,
    userId: string,
  ): Promise<AuthIdentity | undefined> {
    const [row] = await this.db.query(
      this.identities
        .select(...IDENTITY_COLUMNS)
        .where((f, fns) => fns.and(fns.eq(f.user_id, userId), fns.eq(f.provider, 'password')))
        .forUpdate()
        .build(),
    );
    return row && toIdentity(row);
  }

  async createPasswordIdentity(
    this: AuthRepository<Tx>,
    userId: string,
    secretHash: string,
  ): Promise<void> {
    await this.db.execute(
      this.identities
        .insert([
          { user_id: userId, provider: 'password', subject: userId, secret_hash: secretHash },
        ])
        .build(),
    );
  }

  async markIdentityUsed(this: AuthRepository<Tx>, id: string, at: Date): Promise<void> {
    await this.db.execute(
      this.identities
        .update({ last_used_at: at })
        .where((f, fns) => fns.eq(f.id, id))
        .build(),
    );
  }

  /** The user row must be locked first. */
  async updatePasswordHash(
    this: AuthRepository<Tx>,
    id: string,
    secretHash: string,
    at: Date,
  ): Promise<void> {
    await this.db.execute(
      this.identities
        .update({ secret_hash: secretHash, updated_at: at })
        .where((f, fns) => fns.eq(f.id, id))
        .build(),
    );
  }

  /** `subject` is the provider's account id, such as Google's `sub`. */
  async findIdentityBySubject(
    provider: AuthProvider,
    subject: string,
  ): Promise<AuthIdentity | undefined> {
    const [row] = await this.db.query(
      this.identities
        .select(...IDENTITY_COLUMNS)
        .where((f, fns) => fns.and(fns.eq(f.provider, provider), fns.eq(f.subject, subject)))
        .limit(1)
        .build(),
    );
    return row && toIdentity(row);
  }

  /** Undefined when the Google account or the user is already linked (a concurrent request). */
  async createGoogleIdentityIfFree(
    this: AuthRepository<Tx>,
    userId: string,
    subject: string,
    at: Date,
  ): Promise<AuthIdentity | undefined> {
    // The query builder has no ON CONFLICT.
    const [row] = await this.db.query(
      this.db.raw.sql`
        INSERT INTO api.auth_identities (user_id, provider, subject, last_used_at)
        VALUES (${userId}::uuid, 'google', ${subject}, ${at.toISOString()}::timestamptz)
        ON CONFLICT DO NOTHING
        RETURNING id`
        .returnsRow({ id: 'pg/uuid@1' })
        .build(),
    );
    return row && { id: row.id, userId, provider: 'google', secretHash: null };
  }

  /** The user row must be locked first. */
  async deletePasswordIdentity(this: AuthRepository<Tx>, userId: string): Promise<void> {
    await this.db.execute(
      this.identities
        .delete()
        .where((f, fns) => fns.and(fns.eq(f.user_id, userId), fns.eq(f.provider, 'password')))
        .build(),
    );
  }

  // Sessions

  async createSession(this: AuthRepository<Tx>, session: NewSession): Promise<AuthSession> {
    const [row] = await this.db.query(
      this.sessions
        .insert([
          {
            user_id: session.userId,
            remember: session.remember,
            created_at: session.createdAt,
            last_refreshed_at: session.createdAt,
            idle_expires_at: session.idleExpiresAt,
            absolute_expires_at: session.absoluteExpiresAt,
            user_agent: session.client.userAgent,
            ip_address: session.client.ipAddress,
          },
        ])
        .returning(...SESSION_COLUMNS)
        .build(),
    );
    if (!row) throw new Error('Session insert returned no row');
    return toSession(row);
  }

  async hasActiveSession(userId: string, sessionId: string, now: Date): Promise<boolean> {
    const rows = await this.db.query(
      this.sessions
        .select('id')
        .where((f, fns) =>
          fns.and(
            fns.eq(f.id, sessionId),
            fns.eq(f.user_id, userId),
            fns.eq(f.revoked_at, null),
            fns.gt(f.idle_expires_at, now),
            fns.gt(f.absolute_expires_at, now),
          ),
        )
        .limit(1)
        .build(),
    );
    return rows.length > 0;
  }

  async lockSession(this: AuthRepository<Tx>, id: string): Promise<AuthSession | undefined> {
    const [row] = await this.db.query(
      this.sessions
        .select(...SESSION_COLUMNS)
        .where((f, fns) => fns.eq(f.id, id))
        .forUpdate()
        .build(),
    );
    return row && toSession(row);
  }

  /** Defaults to oldest refresh first (session-limit eviction). Pass `'desc'` for newest first. */
  async listActiveSessions(
    userId: string,
    now: Date,
    order: 'asc' | 'desc' = 'asc',
  ): Promise<AuthSession[]> {
    const rows = await this.db.query(
      this.sessions
        .select(...SESSION_COLUMNS)
        .where((f, fns) =>
          fns.and(
            fns.eq(f.user_id, userId),
            fns.eq(f.revoked_at, null),
            fns.gt(f.idle_expires_at, now),
            fns.gt(f.absolute_expires_at, now),
          ),
        )
        .orderBy('last_refreshed_at', { direction: order })
        .orderBy('id', { direction: order })
        .build(),
    );
    return rows.map(toSession);
  }

  async markSessionRefreshed(
    this: AuthRepository<Tx>,
    id: string,
    at: Date,
    idleExpiresAt: Date,
  ): Promise<void> {
    await this.db.execute(
      this.sessions
        .update({ last_refreshed_at: at, idle_expires_at: idleExpiresAt })
        .where((f, fns) => fns.eq(f.id, id))
        .build(),
    );
  }

  async revokeSessionsByIds(
    this: AuthRepository<Tx>,
    ids: string[],
    reason: SessionRevokedReason,
    at: Date,
  ): Promise<void> {
    if (ids.length === 0) return;
    await this.db.execute(
      this.sessions
        .update({ revoked_at: at, revoked_reason: reason })
        .where((f, fns) => fns.and(fns.in(f.id, ids), fns.eq(f.revoked_at, null)))
        .build(),
    );
  }

  async revokeActiveSessionsOf(
    this: AuthRepository<Tx>,
    userId: string,
    reason: SessionRevokedReason,
    at: Date,
    exceptId?: string,
  ): Promise<number> {
    const { affectedRows } = await this.db.execute(
      this.sessions
        .update({ revoked_at: at, revoked_reason: reason })
        .where((f, fns) =>
          fns.and(
            fns.eq(f.user_id, userId),
            fns.eq(f.revoked_at, null),
            fns.gt(f.idle_expires_at, at),
            fns.gt(f.absolute_expires_at, at),
            ...(exceptId ? [fns.ne(f.id, exceptId)] : []),
          ),
        )
        .build(),
    );
    return affectedRows;
  }

  // Refresh tokens

  async addRefreshToken(
    this: AuthRepository<Tx>,
    sessionId: string,
    digest: string,
    at: Date,
  ): Promise<void> {
    await this.db.execute(
      this.tokens.insert([{ session_id: sessionId, token_digest: digest, created_at: at }]).build(),
    );
  }

  /** Matches consumed tokens too. Takes no lock. */
  async findRefreshTokenOwner(
    digest: string,
  ): Promise<{ sessionId: string; userId: string } | undefined> {
    const [row] = await this.db.query(
      this.tokens
        .innerJoin(this.sessions, (f, fns) =>
          fns.eq(f.auth_refresh_tokens.session_id, f.auth_sessions.id),
        )
        .select((f) => ({
          sessionId: f.auth_refresh_tokens.session_id,
          userId: f.auth_sessions.user_id,
        }))
        .where((f, fns) => fns.eq(f.auth_refresh_tokens.token_digest, digest))
        .limit(1)
        .build(),
    );
    return row;
  }

  async lockRefreshToken(
    this: AuthRepository<Tx>,
    digest: string,
  ): Promise<{ id: string; sessionId: string; consumedAt: Date | null } | undefined> {
    const [row] = await this.db.query(
      this.tokens
        .select('id', 'session_id', 'consumed_at')
        .where((f, fns) => fns.eq(f.token_digest, digest))
        .forUpdate()
        .build(),
    );
    return row && { id: row.id, sessionId: row.session_id, consumedAt: row.consumed_at };
  }

  async consumeRefreshToken(this: AuthRepository<Tx>, id: string, at: Date): Promise<void> {
    await this.db.execute(
      this.tokens
        .update({ consumed_at: at })
        .where((f, fns) => fns.eq(f.id, id))
        .build(),
    );
  }
}

// CHECK constraints keep `provider` and `revoked_reason` inside these unions.
function toIdentity(row: IdentityRow): AuthIdentity {
  return {
    id: row.id,
    userId: row.user_id,
    provider: row.provider as AuthProvider,
    secretHash: row.secret_hash,
  };
}

function toSession(row: SessionRow): AuthSession {
  return {
    id: row.id,
    userId: row.user_id,
    remember: row.remember,
    createdAt: row.created_at,
    lastRefreshedAt: row.last_refreshed_at,
    idleExpiresAt: row.idle_expires_at,
    absoluteExpiresAt: row.absolute_expires_at,
    revokedAt: row.revoked_at,
    revokedReason: row.revoked_reason as SessionRevokedReason | null,
    userAgent: row.user_agent,
    ipAddress: row.ip_address,
  };
}
