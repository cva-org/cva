import { ApiError } from '@repo/web-core/api-client';

/** Seconds to wait before resending a code: server Retry-After wins, else the local cooldown. */
export function resendCooldownSeconds(
  error: unknown,
  lastSentAt: number | undefined,
  now: number,
  cooldown = 60,
): number | undefined {
  if (error instanceof ApiError && error.retryAfterSeconds !== undefined) {
    return error.retryAfterSeconds;
  }
  if (lastSentAt === undefined) return undefined;
  const remaining = Math.ceil((lastSentAt + cooldown * 1000 - now) / 1000);
  return remaining > 0 ? remaining : undefined;
}

const CODE_SENT_KEY = 'verify-email:code-sent';

/** Keeps the send time across the page change, so the resend cooldown can resume. */
export function rememberCodeSent(email: string, sentAt: number): void {
  try {
    sessionStorage.setItem(CODE_SENT_KEY, JSON.stringify({ email, sentAt }));
  } catch {
    // Storage can be blocked. The API still enforces the cooldown.
  }
}

export function readCodeSent(email: string | null): number | undefined {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(CODE_SENT_KEY) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return undefined;
    const { email: savedEmail, sentAt } = saved as { email?: unknown; sentAt?: unknown };
    return savedEmail === email && typeof sentAt === 'number' ? sentAt : undefined;
  } catch {
    return undefined;
  }
}
