import { applyDecorators, HttpCode, type Type } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { type EnvelopeKind, envelopeOf } from './envelopes.js';
import { type DocumentedErrorStatus, errorResponse } from './error-responses.js';

const PAGINATED = Symbol('paginated');
type PaginatedType<T> = { [PAGINATED]: Type<T> };

/** Marks a list answered with `Paged.of(...)`. */
export function Paginated<T>(dto: Type<T>): PaginatedType<T> {
  return { [PAGINATED]: dto };
}

export type ResponseType = Type<unknown> | [Type<unknown>] | PaginatedType<unknown>;

export type OperationOptions = {
  /** Name of the generated web client function. */
  operationId: string;
  summary: string;
  description?: string;
  /** Default 200 with a response and 204 without. */
  status?: 200 | 201 | 202 | 204;
  /** The DTO inside the envelope; omit it for 202 and 204. */
  response?: ResponseType;
  /** Name of the envelope schema when the default one does not fit. */
  envelope?: string;
  /** Statuses of the route itself. 400, 401, 403, 413, 429 and 500 are added when they apply. */
  errors?: readonly DocumentedErrorStatus[];
};

/** Sets the success status and documents the operation. */
export function Operation({
  operationId,
  summary,
  description,
  response,
  envelope,
  status = response ? 200 : 204,
  errors = [],
}: OperationOptions): MethodDecorator {
  return (target, key, descriptor: PropertyDescriptor) => {
    const statuses = new Set<DocumentedErrorStatus>([
      ...errors,
      ...inputErrors(target.constructor, key),
      429,
      500,
    ]);
    applyDecorators(
      HttpCode(status),
      ApiOperation({ operationId, summary, description }),
      ApiResponse({
        status,
        description: status === 202 ? 'Accepted' : response ? 'OK' : 'No content',
        ...(response && { type: envelopeType(response, envelope) }),
      }),
      ...[...statuses].sort((a, b) => a - b).map((code) => ApiResponse(errorResponse(code))),
    )(target, key, descriptor);
  };
}

function envelopeType(response: ResponseType, name?: string) {
  const [dto, kind] = ((): [Type<unknown>, EnvelopeKind] => {
    if (Array.isArray(response)) return [response[0], 'list'];
    if (PAGINATED in response) return [response[PAGINATED], 'page'];
    return [response, 'single'];
  })();
  return envelopeOf(dto, kind, name);
}

// Nest stores handler parameters as `<type>:<index>`; its enum is internal.
const ROUTE_ARGS = '__routeArguments__';
const BODY = '3';
const INPUTS = [BODY, '4', '5'];

/** Parameter decorators run before method decorators, so the inputs are known here. */
function inputErrors(controller: object, key: string | symbol): DocumentedErrorStatus[] {
  const args = (Reflect.getMetadata(ROUTE_ARGS, controller, key) ?? {}) as Record<string, unknown>;
  const kinds = Object.keys(args).map((name) => name.split(':')[0] ?? '');
  if (kinds.includes(BODY)) return [400, 413];
  return kinds.some((kind) => INPUTS.includes(kind)) ? [400] : [];
}
