import { type CanActivate, type ExecutionContext, Injectable, UseGuards } from '@nestjs/common';
import type { Response } from 'express';

/** A guard, so the header is set before anything later in the request can throw. */
@Injectable()
export class NoStoreGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    context.switchToHttp().getResponse<Response>().setHeader('Cache-Control', 'no-store');
    return true;
  }
}

/** For responses with tokens or personal data, errors included. */
export const NoStore = () => UseGuards(NoStoreGuard);
