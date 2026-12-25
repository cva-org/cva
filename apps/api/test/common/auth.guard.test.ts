import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import {
  AccessTokenService,
  type AuthContext,
  Authenticated,
  AuthGuard,
  OptionalAuth,
  Public,
  RequirePermission,
} from '#/common/auth/index.js';
import type { ConfigService } from '#/config/index.js';

class Routes {
  @Public() open() {}
  @OptionalAuth() optional() {}
  @Authenticated() signedIn() {}
  @RequirePermission('movies:manage') manage() {}
  unmarked() {}
}

const jwt = { secret: 'x'.repeat(32), issuer: 'api', audience: 'web' };
const tokens = new AccessTokenService({ auth: { jwt } } as ConfigService);
const userId = '3f1c1f5e-8a43-4c3a-9d0e-0a5b3c1d2e4f';
const caller = (role: AuthContext['role'], cinemaId?: string): AuthContext => ({
  userId,
  sessionId: userId,
  role,
  cinemaId,
});

async function call(route: keyof Routes, auth?: AuthContext | string, current = true) {
  const authorization =
    auth === undefined
      ? undefined
      : `Bearer ${typeof auth === 'string' ? auth : await tokens.issue(auth)}`;
  const req: { headers: object; auth?: AuthContext } = { headers: { authorization } };
  const res = { setHeader: vi.fn() };
  const isCurrent = vi.fn(async () => current);
  const context = {
    getHandler: () => Routes.prototype[route],
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
  const guard = new AuthGuard(new Reflector(), tokens, { isCurrent });
  const outcome = await guard.canActivate(context).catch((err: { code: string }) => err.code);
  return { outcome, req, res, isCurrent };
}

describe('AuthGuard', () => {
  it('lets anyone reach a public route', async () => {
    expect((await call('open')).outcome).toBe(true);
    expect((await call('open', 'a.b.c')).outcome).toBe(true);
  });

  it('lets guests reach an optional route, but not with a bad token', async () => {
    expect((await call('optional')).outcome).toBe(true);
    expect((await call('optional', 'a.b.c')).outcome).toBe('UNAUTHORIZED');
    expect((await call('optional', caller('customer'))).req.auth?.userId).toBe(userId);
  });

  it('refuses a missing token on signed-in and unmarked routes', async () => {
    const { outcome, res } = await call('signedIn');
    expect(outcome).toBe('UNAUTHORIZED');
    expect(res.setHeader).toHaveBeenCalledWith('WWW-Authenticate', 'Bearer');
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect((await call('unmarked')).outcome).toBe('UNAUTHORIZED');
  });

  it('checks the permission before the session', async () => {
    const refused = await call('manage', caller('staff', userId));
    expect(refused.outcome).toBe('FORBIDDEN');
    expect(refused.isCurrent).not.toHaveBeenCalled();
    expect((await call('manage', caller('admin'))).outcome).toBe(true);
    expect((await call('manage', caller('admin'), false)).outcome).toBe('UNAUTHORIZED');
  });

  it('does not check the session without a permission', async () => {
    const { outcome, isCurrent } = await call('signedIn', caller('customer'), false);
    expect(outcome).toBe(true);
    expect(isCurrent).not.toHaveBeenCalled();
  });
});
