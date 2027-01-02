import { describe, expect, it } from 'vitest';
import {
  can,
  ErrorResponse,
  isCinemaRole,
  isErrorResponse,
  PaginatedResponse,
  PERMISSIONS,
  ROLES,
  SuccessResponse,
} from '../src/index.js';

describe('permissions', () => {
  it('gives admins everything and customers nothing', () => {
    expect(PERMISSIONS.every((permission) => can('admin', permission))).toBe(true);
    expect(PERMISSIONS.some((permission) => can('customer', permission))).toBe(false);
  });

  it.each(['staff', 'manager'] as const)('lets %s read cinemas but not manage them', (role) => {
    expect(can(role, 'cinemas:read')).toBe(true);
    expect(can(role, 'cinemas:manage')).toBe(false);
    expect(can(role, 'users:read')).toBe(false);
  });

  it('ties only staff and managers to a cinema', () => {
    expect(ROLES.filter(isCinemaRole)).toEqual(['staff', 'manager']);
  });
});

describe('responses', () => {
  it('wraps data in the success envelope', () => {
    expect(SuccessResponse.of({ id: 1 })).toMatchObject({
      success: true,
      data: { id: 1 },
      message: 'OK',
      timestamp: expect.any(String),
    });
  });

  it.each([
    { page: 1, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
    { page: 1, total: 3, totalPages: 2, hasNextPage: true, hasPreviousPage: false },
    { page: 2, total: 3, totalPages: 2, hasNextPage: false, hasPreviousPage: true },
  ])('computes the meta of page $page of $total items', ({ page, total, ...expected }) => {
    const { meta } = PaginatedResponse.of({ items: [], page, limit: 2, total });
    expect(meta).toEqual({ page, limit: 2, total, ...expected });
  });

  it('recognizes an error envelope', () => {
    expect(isErrorResponse(new ErrorResponse('CONFLICT', 'Conflict'))).toBe(true);
    expect(isErrorResponse(SuccessResponse.of({}))).toBe(false);
    expect(isErrorResponse({ success: false })).toBe(false);
    expect(isErrorResponse('<html>')).toBe(false);
    expect(isErrorResponse(null)).toBe(false);
  });
});
