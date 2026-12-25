import { Injectable } from '@nestjs/common';
import { isCinemaRole, ROLES, type Role } from '@repo/contracts';
import { isUUID } from 'class-validator';
import { type JWTPayload, jwtVerify, SignJWT } from 'jose';
import { ConfigService } from '#/config/config.service.js';
import type { AuthContext } from './auth-context.js';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const CLOCK_TOLERANCE_SECONDS = 2;

/** The only algorithm accepted (no `alg: none`). */
const JWT_ALGORITHM = 'HS256';

@Injectable()
export class AccessTokenService {
  readonly ttlSeconds = ACCESS_TOKEN_TTL_SECONDS;

  constructor(private readonly config: ConfigService) {}

  private get jwt() {
    return this.config.auth.jwt;
  }

  private get key(): Uint8Array {
    return new TextEncoder().encode(this.jwt.secret);
  }

  async issue({ userId, sessionId, role, cinemaId }: AuthContext): Promise<string> {
    if (isCinemaRole(role) !== (cinemaId !== undefined))
      throw new Error('Invalid role and cinema assignment');
    const issuedAt = Math.floor(Date.now() / 1000);
    return new SignJWT({ sid: sessionId, role, cid: cinemaId })
      .setProtectedHeader({ alg: JWT_ALGORITHM, typ: 'JWT' })
      .setSubject(userId)
      .setIssuer(this.jwt.issuer)
      .setAudience(this.jwt.audience)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + this.ttlSeconds)
      .sign(this.key);
  }

  /** Null for any invalid token, including one claiming a longer lifetime than ours. */
  async verify(token: string): Promise<AuthContext | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: [JWT_ALGORITHM],
        issuer: this.jwt.issuer,
        audience: this.jwt.audience,
        maxTokenAge: this.ttlSeconds,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        requiredClaims: ['sub', 'iat', 'exp'],
      });
      const claims = readClaims(payload);
      if (!claims) return null;
      const { sub, sid, role, cid, exp, iat } = claims;
      if (isCinemaRole(role) !== (cid !== undefined)) return null;
      const lifetime = exp - iat;
      if (lifetime <= 0 || lifetime > this.ttlSeconds) return null;
      return { userId: sub, sessionId: sid, role, cinemaId: cid };
    } catch {
      return null;
    }
  }
}

type Claims = { sub: string; sid: string; role: Role; cid?: string; iat: number; exp: number };

function readClaims({ sub, sid, role, cid, iat, exp }: JWTPayload): Claims | null {
  const knownRole = ROLES.find((name) => name === role);
  if (!knownRole || !isId(sub) || !isId(sid)) return null;
  if (cid !== undefined && !isId(cid)) return null;
  if (!isInteger(iat) || !isInteger(exp)) return null;
  return { sub, sid, role: knownRole, cid, iat, exp };
}

const isId = (value: unknown): value is string => isUUID(value);
const isInteger = (value: unknown): value is number => Number.isInteger(value);
