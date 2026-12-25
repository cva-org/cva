import { type ErrorResponse, isErrorResponse, REQUEST_ID_HEADER } from '@repo/contracts';
import axios, { type AxiosRequestConfig, isAxiosError } from 'axios';
import type { ClassConstructor } from 'class-transformer';
import {
  AppException,
  GatewayTimeoutException,
  ServiceUnavailableException,
} from '../errors/index.js';
import { validateDto } from '../validation/request-validation.pipe.js';

export type ServiceClientOptions = {
  /** Base URL of the other service, for example http://notification:3002/api/v1 */
  baseUrl: string;
  timeoutMs?: number;
  /** Headers sent on every call. */
  headers?: Record<string, string>;
};

export type ServiceRequest = AxiosRequestConfig & {
  /** Request id of the incoming request (`req.id`), forwarded so logs of both services match. */
  requestId?: string;
};

export type ServiceErrorBody = ErrorResponse;

/** The other service answered with an error envelope. Unhandled, it becomes a 503. */
export class ServiceCallException extends ServiceUnavailableException {
  readonly status: number;
  readonly body: ServiceErrorBody;

  constructor(status: number, body: ServiceErrorBody, cause: unknown) {
    super({ cause });
    this.status = status;
    this.body = body;
  }
}

/**
 * Calls another service and returns `data` of its success envelope, checked against `dto`.
 * Throws ServiceCallException for an error envelope (check `body.code`), GatewayTimeoutException
 * on timeout and ServiceUnavailableException for anything else.
 */
export function createServiceClient({ baseUrl, timeoutMs = 5000, headers }: ServiceClientOptions) {
  const http = axios.create({ baseURL: baseUrl, timeout: timeoutMs, headers });

  return async function call<T extends object>(
    dto: ClassConstructor<T>,
    { requestId, ...config }: ServiceRequest,
  ): Promise<T> {
    const requestHeaders = requestId
      ? { ...config.headers, [REQUEST_ID_HEADER]: requestId }
      : config.headers;
    try {
      const response = await http.request<unknown>({ ...config, headers: requestHeaders });
      return await validateDto(dto, readData(response.data));
    } catch (error) {
      throw toServiceException(error);
    }
  };
}

function readData(body: unknown): object {
  const { success, data } = (body ?? {}) as { success?: unknown; data?: unknown };
  if (success !== true || typeof data !== 'object' || data === null) {
    throw new Error('Unexpected answer shape');
  }
  return data;
}

function toServiceException(error: unknown): AppException {
  if (isAxiosError(error)) {
    if (error.code === 'ECONNABORTED') return new GatewayTimeoutException({ cause: error });

    const { response } = error;
    if (response && isErrorResponse(response.data)) {
      return new ServiceCallException(response.status, response.data, error);
    }
  }
  // Unreachable service, an answer in another shape (HTML 502, wrong data) or anything else.
  return new ServiceUnavailableException({ cause: error });
}

export type ServiceClient = ReturnType<typeof createServiceClient>;
