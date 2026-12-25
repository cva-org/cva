import { AppException, clientIpKey, type RateLimitRule } from '@repo/backend';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import type { ClientInfo } from './auth.model.js';

export function clientInfo(req: Request): ClientInfo {
  return {
    userAgent: req.get('user-agent')?.slice(0, 512) ?? null,
    ipAddress: req.ip ?? null,
  };
}

export function requestIdOf(req: Request): string | undefined {
  return req.id ? String(req.id) : undefined;
}

export function logFailure(req: Request, message: string) {
  return (err: unknown): never => {
    if (err instanceof AppException) {
      req.log.warn({ code: err.code, ip: req.ip, requestId: req.id }, message);
    }
    throw err;
  };
}

const FIFTEEN_MINUTES = 15 * 60_000;

/** SHA-256 of the typed email, never the address. Runs before validation: no email counts by IP. */
export function emailKey(req: Request): string {
  const email: unknown = (req.body as { email?: unknown } | undefined)?.email;
  if (typeof email !== 'string' || !email.trim()) return clientIpKey(req);
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

const ipLimit = (name: string, limit: number): RateLimitRule => ({
  name,
  limit,
  windowMs: FIFTEEN_MINUTES,
});

const emailLimit = (name: string, limit: number): RateLimitRule => ({
  ...ipLimit(name, limit),
  key: emailKey,
});

export const AUTH_RATE_LIMITS = {
  register: [ipLimit('register-ip', 10), emailLimit('register-email', 5)],
  verifyEmail: [emailLimit('verify-email', 10)],
  resendVerification: [ipLimit('verify-resend-ip', 10), emailLimit('verify-resend-email', 5)],
  // Per IP, and per email + IP.
  login: [
    ipLimit('login-ip', 20),
    { ...ipLimit('login-email', 5), key: (req) => `${emailKey(req)}:${clientIpKey(req)}` },
  ],
  google: [ipLimit('google-ip', 20)],
  refresh: [{ name: 'refresh', limit: 30 }],
  changePassword: [
    { ...ipLimit('password-change', 5), key: (req) => req.auth?.userId ?? clientIpKey(req) },
  ],
  forgotPassword: [ipLimit('password-forgot-ip', 10), emailLimit('password-forgot-email', 5)],
  resetPassword: [emailLimit('password-reset-email', 10)],
} as const satisfies Record<string, readonly RateLimitRule[]>;
