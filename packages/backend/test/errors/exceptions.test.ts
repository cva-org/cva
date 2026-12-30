import { COMMON_ERROR_CODE } from '@repo/contracts';
import { expect, it } from 'vitest';
import * as errors from '../../src/errors/index.js';

it('has a status for every common code', () => {
  expect(Object.keys(errors.COMMON_ERROR_HTTP_STATUS).sort()).toEqual(
    Object.values(COMMON_ERROR_CODE).sort(),
  );
});

it('keeps the class name, details, cause and retry delay', () => {
  const cause = new Error('full');
  const error = new errors.TooManyRequestsException({
    cause,
    details: [{ message: 'slow down' }],
    retryAfterSeconds: 30,
  });
  expect(error).toBeInstanceOf(errors.AppException);
  expect(error).toMatchObject({
    name: 'TooManyRequestsException',
    code: 'TOO_MANY_REQUESTS',
    message: 'Too many requests',
    details: [{ message: 'slow down' }],
    retryAfterSeconds: 30,
    cause,
  });
});
