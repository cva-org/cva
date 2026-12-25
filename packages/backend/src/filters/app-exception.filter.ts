import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { ErrorResponse } from '@repo/contracts';
import type { ErrorRequestHandler, Request, Response } from 'express';
import { databaseError, SQL_STATE } from '../database/constraint-errors.js';
import {
  AppException,
  BadRequestException,
  COMMON_ERROR_HTTP_STATUS,
  ConflictException,
  ForbiddenException,
  InternalException,
  PayloadTooLargeException,
  ResourceNotFoundException,
  ServiceUnavailableException,
  TooManyRequestsException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '../errors/index.js';

type ToClientError = (cause: unknown) => AppException;

const NOT_NULL_VIOLATION = '23502';
const INVALID_TEXT_REPRESENTATION = '22P02';

/** SQLSTATE codes mapped to client errors; anything else stays a 500. */
const PG_ERRORS = new Map<string, ToClientError>([
  [
    SQL_STATE.uniqueViolation,
    (cause) => new ConflictException({ message: 'Resource already exists', cause }),
  ],
  [
    SQL_STATE.foreignKeyViolation,
    (cause) =>
      new ConflictException({ message: 'Related resource missing or still in use', cause }),
  ],
  [
    SQL_STATE.checkViolation,
    (cause) => new UnprocessableEntityException({ message: 'Value not allowed', cause }),
  ],
  [
    NOT_NULL_VIOLATION,
    (cause) => new UnprocessableEntityException({ message: 'Missing required value', cause }),
  ],
  [
    INVALID_TEXT_REPRESENTATION,
    (cause) => new BadRequestException({ message: 'Malformed value', cause }),
  ],
]);

const HTTP_ERRORS = new Map<number, ToClientError>([
  [400, (cause) => new BadRequestException({ cause })],
  [401, (cause) => new UnauthorizedException({ cause })],
  [403, (cause) => new ForbiddenException({ cause })],
  [404, (cause) => new ResourceNotFoundException({ cause })],
  [413, (cause) => new PayloadTooLargeException({ cause })],
  [429, (cause) => new TooManyRequestsException({ cause })],
  [503, (cause) => new ServiceUnavailableException({ cause })],
]);

/** Turns anything thrown into an AppException; unknown errors become InternalException. */
export function toAppException(err: unknown): AppException {
  if (err instanceof AppException) return err;

  // Only the router throws Nest's own 404.
  if (err instanceof NotFoundException) {
    return new ResourceNotFoundException({ message: 'Route not found' });
  }
  if (err instanceof HttpException) {
    return HTTP_ERRORS.get(err.getStatus())?.(err) ?? new InternalException({ cause: err });
  }

  // express.json() marks its errors with `type`.
  if (err instanceof Error && 'type' in err) {
    if (err.type === 'entity.too.large') return new PayloadTooLargeException();
    if (err.type === 'entity.parse.failed') {
      return new BadRequestException({ message: 'Malformed JSON body' });
    }
  }

  // The client never sees the SQL, table or constraint; `cause` keeps them for the log.
  const found = databaseError(err);
  return PG_ERRORS.get(found?.sqlState ?? '')?.(err) ?? new InternalException({ cause: err });
}

/** Mount right after the body parsers, so Nest does not rewrite their errors. */
export const bodyParserErrorHandler: ErrorRequestHandler = (err, _req, _res, next) => {
  next(toAppException(err));
};

/** Answers every error with the shared envelope. `moduleStatuses` maps module codes to statuses. */
@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  private readonly statuses: Map<string, number>;

  constructor(moduleStatuses: Readonly<Record<string, number>> = {}) {
    // Common codes win, so a module cannot remap them.
    this.statuses = new Map(Object.entries({ ...moduleStatuses, ...COMMON_ERROR_HTTP_STATUS }));
  }

  catch(err: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const exception = toAppException(err);
    const status = this.statuses.get(exception.code) ?? 500;

    if (status >= 500) req.log?.error({ err }, 'unhandled error');
    else if (exception !== err && exception.cause) {
      const pg = databaseError(err);
      if (pg) req.log?.warn({ pg }, 'database error');
    }
    if (res.headersSent) {
      res.end();
      return;
    }

    const { retryAfterSeconds } = exception;
    if (retryAfterSeconds && retryAfterSeconds > 0) {
      res.setHeader('Retry-After', String(Math.ceil(retryAfterSeconds)));
    }
    const requestId = req.id === undefined ? undefined : String(req.id);
    res
      .status(status)
      .json(new ErrorResponse(exception.code, exception.message, exception.details, requestId));
  }
}
