import { describe, expect, it } from 'vitest';
import {
  can,
  isErrorResponse,
  ErrorResponse,
  PaginatedResponse,
  passwordProblem,
  PERMISSIONS,
} from '../src/index.js';

describe('permissions', () => {
  it('gives admins everything and customers nothing', () => {
    expect(PERMISSIONS.every((permission) => can('admin', permission))).toBe(true);
    expect(PERMISSIONS.some((permission) => can('customer', permission))).toBe(false);
  });

  it('lets managers manage showtimes and staff only read', () => {
    expect(can('manager', 'showtimes:manage')).toBe(true);
    expect(can('manager', 'movies:manage')).toBe(false);
    expect(can('staff', 'showtimes:manage')).toBe(false);
    expect(can('staff', 'showtimes:read')).toBe(true);
  });
});

describe('passwordProblem', () => {
  it.each(['1234567', 'ếế'])('refuses %s as too short', (value) => {
    expect(passwordProblem(value)).toBe('Password must be at least 8 bytes');
  });

  it('counts UTF-8 bytes', () => {
    expect(passwordProblem('ếếế')).toBeUndefined();
    expect(passwordProblem('ế'.repeat(24))).toBeUndefined();
    expect(passwordProblem('ế'.repeat(25))).toBe('Password must be at most 72 bytes');
  });
});

describe('responses', () => {
  it('computes the page meta', () => {
    const page = PaginatedResponse.of({ items: ['a'], page: 2, limit: 1, total: 3 });
    expect(page).toMatchObject({
      success: true,
      data: ['a'],
      message: 'OK',
      meta: {
        total: 3,
        page: 2,
        limit: 1,
        totalPages: 3,
        hasNextPage: true,
        hasPreviousPage: true,
      },
    });
  });

  it('recognizes an error envelope', () => {
    expect(isErrorResponse(new ErrorResponse('CONFLICT', 'Conflict'))).toBe(true);
    expect(isErrorResponse({ success: false })).toBe(false);
    expect(isErrorResponse('<html>')).toBe(false);
  });
});
