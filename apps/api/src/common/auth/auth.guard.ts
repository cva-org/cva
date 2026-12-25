import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ForbiddenException, readBearerToken, UnauthorizedException } from '@repo/backend';
import { can } from '@repo/contracts';
import type { Request, Response } from 'express';
import { ACCESS_POLICY, type AccessPolicy } from './access.decorators.js';
import { AccessTokenService } from './access-token.service.js';
import { SessionChecker } from './session-checker.js';

/** Global: authenticate, authorize, then check the session. A route without a mark is refused. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokenService,
    private readonly sessions: SessionChecker,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const policy = this.reflector.getAllAndOverride<AccessPolicy | undefined>(ACCESS_POLICY, [
      context.getHandler(),
      context.getClass(),
    ]) ?? { mode: 'authenticated' };

    if (policy.mode === 'public') return true;
    if (policy.mode === 'optional' && req.headers.authorization === undefined) return true;

    res.setHeader('Cache-Control', 'no-store');
    const token = readBearerToken(req);
    const auth = token ? await this.tokens.verify(token) : null;
    if (!auth) throw unauthorized(res);
    req.auth = auth;

    if (policy.permission && !can(auth.role, policy.permission)) throw new ForbiddenException();
    if ((policy.permission || policy.checkSession) && !(await this.sessions.isCurrent(auth))) {
      throw unauthorized(res);
    }
    return true;
  }
}

function unauthorized(res: Response) {
  res.setHeader('WWW-Authenticate', 'Bearer');
  return new UnauthorizedException();
}
