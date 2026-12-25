import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PaginatedResponse, SuccessResponse } from '@repo/contracts';
import { map, type Observable } from 'rxjs';
import { Paged } from './paged.js';
import { RAW_RESPONSE } from './raw-response.decorator.js';
import { Snapshot } from './snapshot.js';

/** Wraps what a controller returns; 202 and 204 handlers return nothing and stay empty. */
@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler<unknown>): Observable<unknown> {
    if (this.reflector.get<true | undefined>(RAW_RESPONSE, context.getHandler()))
      return next.handle();
    return next.handle().pipe(
      map((value) => {
        if (value === undefined) return undefined;
        if (value instanceof Snapshot)
          return { ...envelope(value.value), timestamp: value.now.toISOString() };
        return envelope(value);
      }),
    );
  }
}

function envelope(value: unknown) {
  return value instanceof Paged ? PaginatedResponse.of(value) : SuccessResponse.of(value);
}
