import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { UnauthorizedException } from '../errors/index.js';
import { readBearerToken } from '../http/bearer.js';
import {
  type ServiceScopeName,
  type ServiceTokenOptions,
  verifyServiceToken,
} from './service-token.js';

export const SERVICE_TOKEN_OPTIONS = Symbol('SERVICE_TOKEN_OPTIONS');
const SERVICE_SCOPE = 'service-auth:scope';

/** The scope a caller's token must carry. Use with `@UseGuards(ServiceTokenGuard)`. */
export const ServiceScope = (scope: ServiceScopeName) => SetMetadata(SERVICE_SCOPE, scope);

/** Needs a `SERVICE_TOKEN_OPTIONS` provider. A route without a scope is always refused. */
@Injectable()
export class ServiceTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(SERVICE_TOKEN_OPTIONS) private readonly options: ServiceTokenOptions,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const scope = this.reflector.getAllAndOverride<ServiceScopeName | undefined>(SERVICE_SCOPE, [
      context.getHandler(),
      context.getClass(),
    ]);
    const http = context.switchToHttp();
    const token = readBearerToken(http.getRequest<Request>());
    if (scope && token && (await verifyServiceToken(token, { ...this.options, scope })))
      return true;

    http.getResponse<Response>().setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException();
  }
}
