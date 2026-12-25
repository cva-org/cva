import { Injectable, type NestMiddleware } from '@nestjs/common';
import { ForbiddenException } from '@repo/backend';
import type { NextFunction, Request, Response } from 'express';
import { ConfigService } from '#/config/config.service.js';

/** Every auth answer, a rate-limited one included. */
export function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

/**
 * CSRF check for cookie-only endpoints: browsers always send `Origin` on a cross-site POST.
 * A middleware, so a refused request does not count against the rate limit.
 */
@Injectable()
export class RequireAllowedOrigin implements NestMiddleware {
  private readonly allowed: ReadonlySet<string>;

  constructor(config: ConfigService) {
    this.allowed = new Set(config.app.corsOrigins);
  }

  use(req: Request, _res: Response, next: NextFunction): void {
    const { origin } = req.headers;
    if (origin && origin !== 'null' && origin !== '*' && this.allowed.has(origin)) return next();
    throw new ForbiddenException({ message: 'Origin not allowed' });
  }
}
