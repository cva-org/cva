import {
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { ApiResponse, ApiSecurity } from '@nestjs/swagger';
import type { Permission } from '@repo/contracts';
import type { Request } from 'express';
import { errorResponse } from '#/common/openapi/error-responses.js';
import { SECURITY_SCHEME } from '#/common/openapi/security.js';
import type { AuthContext } from './auth-context.js';

export const ACCESS_POLICY = 'auth:access';

export const AUTH_MODES = ['public', 'optional', 'authenticated'] as const;
export type AuthMode = (typeof AUTH_MODES)[number];
export type AccessPolicy = Readonly<{
  mode: AuthMode;
  permission?: Permission;
  /** Also check the current session on every call; always done with a permission. */
  checkSession?: boolean;
}>;

const access = (policy: AccessPolicy) => SetMetadata(ACCESS_POLICY, policy);
const documented = (status: 401 | 403) => ApiResponse(errorResponse(status));
const bearer = () => ApiSecurity(SECURITY_SCHEME.BEARER);

export const Public = () => access({ mode: 'public' });

/** Guests too, but a sent token must be valid. */
export const OptionalAuth = (options: Pick<AccessPolicy, 'checkSession'> = {}) =>
  applyDecorators(
    access({ mode: 'optional', ...options }),
    ApiSecurity({}),
    bearer(),
    documented(401),
  );

export const Authenticated = () =>
  applyDecorators(access({ mode: 'authenticated' }), bearer(), documented(401));

/** Implies `@Authenticated()` and checks that the session and the role are still current. */
export const RequirePermission = (permission: Permission) =>
  applyDecorators(
    access({ mode: 'authenticated', permission }),
    bearer(),
    documented(401),
    documented(403),
  );

/** The caller; undefined only for guests of an `@OptionalAuth()` route. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContext | undefined =>
    context.switchToHttp().getRequest<Request>().auth,
);
