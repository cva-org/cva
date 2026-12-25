import { randomUUID } from 'node:crypto';
import type { AuthSession } from '#/modules/auth/auth.model.js';
import { newSessionExpiry } from '#/modules/auth/auth.policy.js';

export function makeSession(overrides: Partial<AuthSession> = {}): AuthSession {
  const createdAt = overrides.createdAt ?? new Date('2026-12-01T00:00:00.000Z');
  const remember = overrides.remember ?? false;
  return {
    id: randomUUID(),
    userId: randomUUID(),
    remember,
    createdAt,
    lastRefreshedAt: createdAt,
    ...newSessionExpiry(remember, createdAt),
    revokedAt: null,
    revokedReason: null,
    userAgent: null,
    ipAddress: null,
    ...overrides,
  };
}
