import { describe, expect, it } from 'vitest';
import {
  adminModules,
  adminSiteRoles,
  canEnterAdmin,
  sectionTitle,
  visibleAdminModules,
} from '@/features/admin/admin-modules';
import { fromLegacyAdminPath } from '@/features/admin/legacy-admin-path';

describe('visibleAdminModules', () => {
  it('admin sees all modules', () => {
    expect(visibleAdminModules('admin').map((m) => m.path)).toEqual([
      'seat-types',
      'audit-logs',
      'users',
      'movies',
      'cinemas',
      'concessions',
      'showtimes',
      'pricing',
    ]);
  });

  it('manager sees operational modules', () => {
    expect(visibleAdminModules('manager').map((m) => m.path)).toEqual([
      'seat-types',
      'movies',
      'cinemas',
      'concessions',
      'showtimes',
    ]);
  });

  it('staff sees operational modules', () => {
    expect(visibleAdminModules('staff').map((m) => m.path)).toEqual([
      'seat-types',
      'movies',
      'cinemas',
      'concessions',
      'showtimes',
    ]);
  });

  it('customer sees nothing', () => {
    expect(visibleAdminModules('customer')).toEqual([]);
  });
});

describe('canEnterAdmin', () => {
  it.each(['admin', 'manager', 'staff'] as const)('%s can enter', (role) => {
    expect(canEnterAdmin(role)).toBe(true);
  });

  it('customer cannot enter', () => {
    expect(canEnterAdmin('customer')).toBe(false);
  });
});

describe('adminModules', () => {
  it('declares a read or manage permission per module', () => {
    for (const m of adminModules) {
      expect(m.permission).toMatch(/:(read|manage)$/);
      expect(m.path).toBeTruthy();
    }
  });
});

describe('adminSiteRoles', () => {
  it('lets every employee role sign in and leaves customers out', () => {
    expect(adminSiteRoles).toEqual(['staff', 'manager', 'admin']);
  });
});

describe('sectionTitle', () => {
  it.each([
    ['/', 'Overview'],
    ['/movies', 'Movies'],
    ['/movies/new', 'New movie'],
    ['/movies/42', 'Movie details'],
    ['/movies/42/versions', 'Movie versions'],
    ['/users/42', 'Users'],
    ['/rooms/42/layout', 'Seat layout'],
    ['/pricing/new', 'New price list'],
  ])('%s is titled %s', (pathname, title) => {
    expect(sectionTitle(pathname)).toBe(title);
  });
});

describe('fromLegacyAdminPath', () => {
  it.each([
    ['/admin', '/'],
    ['/admin/movies/42', '/movies/42'],
    ['/admin/admin', '/admin'],
    ['/admin//evil.example', '/evil.example'],
    ['/admin/\\evil.example', '/evil.example'],
  ])('%s becomes %s', (from, to) => {
    expect(fromLegacyAdminPath(from)).toBe(to);
  });
});
