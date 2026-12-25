import { applyDecorators, Injectable } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { ConfigService, type WebApp } from '#/config/config.service.js';
import { API_PREFIX } from '#/config/constants.js';
import type { SignInResult } from './auth.service.js';
import { REFRESH_TOKEN_PATTERN } from './refresh-token.js';

/** One name per web, so a sign-in on one never replaces the session of another. */
export const REFRESH_COOKIE = {
  user: 'refresh_token_user',
  admin: 'refresh_token_admin',
  staff: 'refresh_token_staff',
} as const satisfies Record<WebApp, string>;

const COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: `${API_PREFIX}/auth`,
};

@Injectable()
export class RefreshCookies {
  constructor(private readonly config: ConfigService) {}

  /** A malformed cookie reads as absent. */
  read(req: Request): string | undefined {
    const value: unknown = (req.cookies as Record<string, unknown> | undefined)?.[
      this.nameFor(req)
    ];
    return typeof value === 'string' && REFRESH_TOKEN_PATTERN.test(value) ? value : undefined;
  }

  /** Without "remember me" it is a browser-session cookie. */
  set(
    req: Request,
    res: Response,
    { refreshToken, session }: Pick<SignInResult, 'refreshToken' | 'session'>,
  ): void {
    res.cookie(this.nameFor(req), refreshToken, {
      ...COOKIE_OPTIONS,
      ...(session.remember && { expires: session.absoluteExpiresAt }),
    });
  }

  clear(req: Request, res: Response): void {
    res.clearCookie(this.nameFor(req), COOKIE_OPTIONS);
  }

  /** Requests without a known Origin use the cookie of the user web. */
  private nameFor(req: Request): string {
    return REFRESH_COOKIE[this.config.webOf(req.headers.origin)];
  }
}

const cookieHeader = (description: string) => ({
  headers: { 'Set-Cookie': { description, schema: { type: 'string' as const } } },
});

/** Documents the cookie. Goes below `@Operation`, which adds the type of the same response. */
export const SetsRefreshCookie = () =>
  applyDecorators(
    ApiResponse({
      status: 200,
      ...cookieHeader(
        `The new refresh token: \`refresh_token_<web>=<token>; Path=${COOKIE_OPTIONS.path}; HttpOnly; ` +
          'Secure; SameSite=Strict`, plus `Expires` when "remember me" is on. `<web>` is user, admin ' +
          'or staff, chosen from the Origin header. It replaces the previous one.',
      ),
    }),
  );

export const ClearsRefreshCookie = () =>
  applyDecorators(ApiResponse({ status: 204, ...cookieHeader('Clears `refresh_token_<web>`.') }));
