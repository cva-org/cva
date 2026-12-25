export type ErrorDetail = Readonly<{
  field?: string;
  resourceId?: string;
  message: string;
  code?: string;
}>;

export class ErrorResponse {
  readonly success = false;
  readonly message: string;
  readonly code: string;
  readonly errors?: ErrorDetail[];
  readonly timestamp = new Date().toISOString();
  readonly requestId?: string;

  constructor(code: string, message: string, errors?: ErrorDetail[], requestId?: string) {
    this.code = code;
    this.message = message;
    this.errors = errors;
    this.requestId = requestId;
  }
}

/** Checks the shape of an unknown response body. */
export function isErrorResponse(body: unknown): body is ErrorResponse {
  if (typeof body !== 'object' || body === null) return false;
  const { success, message, code, errors } = body as Record<string, unknown>;
  return (
    success === false &&
    typeof message === 'string' &&
    typeof code === 'string' &&
    (errors === undefined || Array.isArray(errors))
  );
}
