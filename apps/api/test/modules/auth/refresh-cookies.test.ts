import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '#/config/config.service.js';
import { Env } from '#/config/env.js';
import { RefreshCookies } from '#/modules/auth/refresh-cookies.js';
import { newRefreshToken } from '#/modules/auth/refresh-token.js';
import { makeSession } from './support/sessions.js';

const cookies = new RefreshCookies(new ConfigService(new Env()));

const request = (origin?: string, sent: Record<string, unknown> = {}) =>
  ({ headers: { origin }, cookies: sent }) as unknown as Request;

function response() {
  const res = { cookie: vi.fn(), clearCookie: vi.fn() };
  return { ...res, asResponse: res as unknown as Response };
}

const FLAGS = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/v1/auth' };

describe('RefreshCookies', () => {
  it.each([
    ['http://localhost:4000', 'refresh_token_user'],
    ['http://localhost:4001', 'refresh_token_admin'],
    ['http://localhost:4002', 'refresh_token_staff'],
    ['http://unknown.example', 'refresh_token_user'],
    [undefined, 'refresh_token_user'],
  ])('uses for origin %s the cookie %s', (origin, name) => {
    const refreshToken = newRefreshToken();
    const { asResponse, cookie, clearCookie } = response();

    cookies.set(request(origin), asResponse, { refreshToken, session: makeSession() });
    cookies.clear(request(origin), asResponse);

    expect(cookie).toHaveBeenCalledWith(name, refreshToken, FLAGS);
    expect(clearCookie).toHaveBeenCalledWith(name, FLAGS);
    expect(cookies.read(request(origin, { [name]: refreshToken }))).toBe(refreshToken);
  });

  it('keeps a remembered session until its absolute expiry', () => {
    const { asResponse, cookie } = response();
    const session = makeSession({ remember: true });
    cookies.set(request(), asResponse, { refreshToken: 'x', session });
    expect(cookie).toHaveBeenCalledWith('refresh_token_user', 'x', {
      ...FLAGS,
      expires: session.absoluteExpiresAt,
    });
  });

  it('ignores a malformed cookie and the cookie of another web', () => {
    expect(cookies.read(request(undefined, { refresh_token_user: 'bad' }))).toBeUndefined();
    expect(
      cookies.read(request('http://localhost:4001', { refresh_token_user: newRefreshToken() })),
    ).toBeUndefined();
  });
});
