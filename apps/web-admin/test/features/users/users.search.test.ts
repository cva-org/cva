import { describe, expect, it } from 'vitest';
import { getGetUserQueryKey, getListUsersQueryKey } from '@/api/generated/endpoints/users/users';
import { userQueryKeys } from '@/features/users/users.queries';
import {
  DEFAULT_USER_SORT,
  isUuid,
  PAGE_SIZE,
  parseUsersParams,
  resolveUsersReturnTo,
  serializeUsersParams,
  toListUsersParams,
} from '@/features/users/users.search';

describe('parseUsersParams', () => {
  it('returns defaults for empty params', () => {
    expect(parseUsersParams(new URLSearchParams())).toEqual({
      q: undefined,
      role: undefined,
      status: undefined,
      page: 1,
      sort: DEFAULT_USER_SORT,
    });
  });

  it('parses q, role, status, page, and sort', () => {
    const parsed = parseUsersParams(
      new URLSearchParams('q= ada &role=manager&status=banned&page=3&sort=email'),
    );
    expect(parsed).toEqual({
      q: 'ada',
      role: 'manager',
      status: 'banned',
      page: 3,
      sort: { id: 'email', desc: false },
    });
  });

  it('falls back safely on invalid page, role, status, and sort', () => {
    const parsed = parseUsersParams(
      new URLSearchParams('page=0&role=owner&status=deleted&sort=-unknown'),
    );
    expect(parsed).toEqual({
      q: undefined,
      role: undefined,
      status: undefined,
      page: 1,
      sort: DEFAULT_USER_SORT,
    });
  });
});

describe('serializeUsersParams', () => {
  it('omits defaults', () => {
    expect(
      serializeUsersParams({
        page: 1,
        sort: DEFAULT_USER_SORT,
      }).toString(),
    ).toBe('');
  });

  it('round-trips with parseUsersParams', () => {
    const query = {
      q: 'linh',
      role: 'staff' as const,
      status: 'active' as const,
      page: 2,
      sort: { id: 'fullName', desc: false } as const,
    };
    expect(parseUsersParams(serializeUsersParams(query))).toEqual(query);
  });
});

describe('toListUsersParams', () => {
  it('produces OpenAPI-valid query params', () => {
    const params = toListUsersParams({
      q: 'linh',
      role: 'staff',
      status: 'active',
      page: 2,
      sort: { id: 'email', desc: true },
    });
    expect(params).toEqual({
      page: 2,
      limit: PAGE_SIZE,
      q: 'linh',
      role: 'staff',
      status: 'active',
      sort: ['email:desc'],
    });
  });
});

describe('resolveUsersReturnTo', () => {
  it('preserves valid /users URLs with query filters', () => {
    expect(resolveUsersReturnTo({ returnTo: '/users?role=staff&status=active&page=2' })).toBe(
      '/users?role=staff&status=active&page=2',
    );
    expect(resolveUsersReturnTo({ returnTo: '/users' })).toBe('/users');
  });

  it('falls back to /users for missing or unsafe values', () => {
    expect(resolveUsersReturnTo(null)).toBe('/users');
    expect(resolveUsersReturnTo({ returnTo: 'https://evil.example' })).toBe('/users');
    expect(resolveUsersReturnTo({ returnTo: '//evil.example' })).toBe('/users');
    expect(resolveUsersReturnTo({ returnTo: '/seat-types' })).toBe('/users');
  });
});

describe('isUuid and userQueryKeys', () => {
  it('validates UUID strings', () => {
    expect(isUuid('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isUuid('not-a-uuid')).toBe(false);
  });

  it('aligns canonical user query keys with Orval keys', () => {
    const params = { page: 1, limit: 20, role: 'staff' as const };
    const id = '11111111-1111-4111-8111-111111111111';
    expect(userQueryKeys.lists()).toEqual(getListUsersQueryKey());
    expect(userQueryKeys.list(params)).toEqual(getListUsersQueryKey(params));
    expect(userQueryKeys.detail(id)).toEqual(getGetUserQueryKey(id));
  });
});
