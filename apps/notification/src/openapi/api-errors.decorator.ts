import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { STATUS_CODES } from 'node:http';
import { ErrorResponseDto } from './error-response.dto.js';

/** Documents error answers, all with the shared error body. */
export function ApiErrors(...statuses: number[]) {
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: STATUS_CODES[status] ?? 'Error',
        type: ErrorResponseDto,
        headers: {
          'x-request-id': { schema: { type: 'string' }, required: true },
          ...(status === 401 && {
            'WWW-Authenticate': { schema: { type: 'string', enum: ['Bearer'] }, required: true },
          }),
          ...([429, 503].includes(status) && {
            'Retry-After': { schema: { type: 'string' }, required: false },
          }),
        },
      }),
    ),
  );
}
