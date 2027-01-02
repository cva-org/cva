import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  Optional,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, RequestHandler, Response } from 'express';
import { createRateLimit, type RateLimitRule, type RateLimitStore } from './rate-limit.js';

export const RATE_LIMIT_STORE = Symbol('RATE_LIMIT_STORE');
const RATE_LIMIT_RULES = 'rate-limit:rules';

/** Checked in order by the global `RateLimitGuard`, after authorization. */
export const RateLimit = (...rules: RateLimitRule[]) => SetMetadata(RATE_LIMIT_RULES, rules);

/** Register once per app as `APP_GUARD`, after the auth guard, so routes can share a counter. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly limits = new Map<string, RequestHandler>();

  constructor(
    private readonly reflector: Reflector,
    @Optional() @Inject(RATE_LIMIT_STORE) private readonly store?: RateLimitStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rules = this.reflector.getAllAndOverride<RateLimitRule[] | undefined>(RATE_LIMIT_RULES, [
      context.getHandler(),
      context.getClass(),
    ]);
    const http = context.switchToHttp();
    for (const rule of rules ?? []) {
      await run(this.limitFor(rule), http.getRequest<Request>(), http.getResponse<Response>());
    }
    return true;
  }

  private limitFor(rule: RateLimitRule): RequestHandler {
    let limit = this.limits.get(rule.name);
    if (!limit) {
      limit = createRateLimit({ ...rule, store: this.store });
      this.limits.set(rule.name, limit);
    }
    return limit;
  }
}

function run(limit: RequestHandler, req: Request, res: Response): Promise<void> {
  return new Promise((resolve, reject) => {
    void Promise.resolve(limit(req, res, (err?: unknown) => (err ? reject(err) : resolve()))).catch(
      reject,
    );
  });
}
