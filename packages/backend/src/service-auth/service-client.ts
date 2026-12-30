import { type ErrorResponse, isErrorResponse, REQUEST_ID_HEADER } from '@repo/contracts';
import type { ClassConstructor } from 'class-transformer';
import type { ServiceName } from '../config/service-name.js';
import { GatewayTimeoutException, ServiceUnavailableException } from '../errors/index.js';
import { validateDto } from '../validation/request-validation.pipe.js';
import type { ServiceScopeName, ServiceTokenSigner } from './service-token.js';

export type ServiceClientOptions = {
  /** The service being called; every token is issued for it alone. */
  audience: ServiceName;
  /** For example http://notification:3002/api/v1 */
  baseUrl: string;
  signToken: ServiceTokenSigner;
  timeoutMs?: number;
};

export type ServiceRequest = {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /** Appended to `baseUrl`, for example /internal/emails. Encode ids placed in it. */
  path: string;
  scope: ServiceScopeName;
  query?: Record<string, string | number | boolean | undefined>;
  /** Sent as JSON. */
  body?: object;
  /** Request id of the incoming request (`req.id`), forwarded so logs of both services match. */
  requestId?: string;
};

/** The other service answered with an error envelope. Unhandled, it becomes a 503. */
export class ServiceCallException extends ServiceUnavailableException {
  readonly status: number;
  readonly body: ErrorResponse;

  constructor(status: number, body: ErrorResponse) {
    super();
    this.status = status;
    this.body = body;
  }
}

/**
 * Calls another service with a fresh token and returns `data` of its success envelope, checked
 * against `dto`. Throws ServiceCallException for an error envelope (check `body.code`),
 * GatewayTimeoutException on timeout and ServiceUnavailableException for anything else. It never
 * retries: after a timeout the other service may still have done the work.
 */
export function createServiceClient({
  audience,
  baseUrl,
  signToken,
  timeoutMs = 5000,
}: ServiceClientOptions) {
  return async function call<T extends object>(
    dto: ClassConstructor<T>,
    { method, path, scope, query, body, requestId }: ServiceRequest,
  ): Promise<T> {
    const headers = new Headers({
      accept: 'application/json',
      authorization: `Bearer ${await signToken(audience, scope)}`,
    });
    if (body) headers.set('content-type', 'application/json');
    if (requestId) headers.set(REQUEST_ID_HEADER, requestId);

    try {
      const response = await fetch(urlOf(baseUrl, path, query), {
        method,
        headers,
        body: body && JSON.stringify(body),
        // The token is only meant for this host.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const answer: unknown = await response.json();
      if (!response.ok && isErrorResponse(answer)) {
        throw new ServiceCallException(response.status, answer);
      }
      return await validateDto(dto, readData(response, answer));
    } catch (error) {
      if (error instanceof ServiceCallException) throw error;
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new GatewayTimeoutException({ cause: error });
      }
      // Unreachable service, an answer in another shape (HTML 502, wrong data) or anything else.
      throw new ServiceUnavailableException({ cause: error });
    }
  };
}

export type ServiceClient = ReturnType<typeof createServiceClient>;

function urlOf(baseUrl: string, path: string, query: ServiceRequest['query'] = {}): URL {
  const url = new URL(baseUrl.replace(/\/+$/, '') + path);
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) url.searchParams.set(name, String(value));
  }
  return url;
}

function readData(response: Response, answer: unknown): object {
  const { success, data } = (answer ?? {}) as { success?: unknown; data?: unknown };
  if (!response.ok || success !== true || typeof data !== 'object' || data === null) {
    throw new Error(`Unexpected answer shape (status ${response.status})`);
  }
  return data;
}
