import type { ApiResponseOptions } from '@nestjs/swagger';
import { ErrorResponseDto } from '#/common/responses/error-response.dto.js';

const DESCRIPTIONS = {
  400: 'Validation failed',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not found',
  409: 'Conflict',
  413: 'Payload too large',
  422: 'Unprocessable entity',
  429: 'Too many requests',
  500: 'Internal server error',
  502: 'Bad gateway',
  503: 'Service unavailable',
  504: 'Gateway timeout',
} as const;
export type DocumentedErrorStatus = keyof typeof DESCRIPTIONS;

export function errorResponse(status: DocumentedErrorStatus): ApiResponseOptions {
  return { status, description: DESCRIPTIONS[status], type: ErrorResponseDto };
}
