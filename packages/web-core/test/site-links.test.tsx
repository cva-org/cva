import type { Role } from '@repo/contracts';
import { DropdownMenu, DropdownMenuContent } from '@repo/ui/dropdown-menu';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SiteLinks } from '../src/internal-auth/site-links';
import { RuntimeConfigProvider } from '../src/runtime-config';

const urls = {
  userWebUrl: 'http://user.test',
  adminWebUrl: 'http://admin.test',
  staffWebUrl: 'http://staff.test',
};

function links(current: 'user' | 'admin' | 'staff', role: Role, config = {}) {
  render(
    <RuntimeConfigProvider config={{ apiBaseUrl: '/api/v1', googleClientId: '', ...config }}>
      <DropdownMenu open>
        <DropdownMenuContent>
          <SiteLinks current={current} role={role} />
        </DropdownMenuContent>
      </DropdownMenu>
    </RuntimeConfigProvider>,
  );
  return screen.queryAllByRole('menuitem').map((a) => [a.textContent, a.getAttribute('href')]);
}

const site = ['Back to site', 'http://user.test'];
const admin = ['Admin', 'http://admin.test'];
const staff = ['Staff workspace', 'http://staff.test'];

describe('SiteLinks', () => {
  it.each([
    ['user', 'customer', []],
    ['user', 'staff', [admin, staff]],
    ['user', 'manager', [admin, staff]],
    ['staff', 'staff', [site, admin]],
    ['staff', 'admin', [site, admin]],
    ['admin', 'manager', [site, staff]],
  ] as const)('on the %s web for %s', (current, role, expected) => {
    expect(links(current, role, urls)).toEqual(expected);
  });

  it('hides every link without addresses', () => {
    expect(links('admin', 'admin')).toEqual([]);
  });
});
