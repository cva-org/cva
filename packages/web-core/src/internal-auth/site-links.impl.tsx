'use client';

import type { Role } from '@repo/contracts';
import { DropdownMenuItem } from '@repo/ui/dropdown-menu';
import { useRuntimeConfig } from '../runtime-config';

const ADMIN_SITE_ROLES: readonly Role[] = ['staff', 'manager', 'admin'];
const STAFF_SITE_ROLES: readonly Role[] = ['staff', 'manager', 'admin'];

/** User menu links to the other webs the role may enter. A web without an address has no link. */
export function SiteLinks({ current, role }: { current: 'user' | 'admin' | 'staff'; role: Role }) {
  const { userWebUrl, adminWebUrl, staffWebUrl } = useRuntimeConfig();
  const links = [
    { site: 'user', label: 'Back to site', href: userWebUrl, allowed: true },
    { site: 'admin', label: 'Admin', href: adminWebUrl, allowed: ADMIN_SITE_ROLES.includes(role) },
    {
      site: 'staff',
      label: 'Staff workspace',
      href: staffWebUrl,
      allowed: STAFF_SITE_ROLES.includes(role),
    },
  ];

  return links.map(({ site, label, href, allowed }) =>
    site !== current && href && allowed ? (
      <DropdownMenuItem key={site} asChild>
        <a href={href}>{label}</a>
      </DropdownMenuItem>
    ) : null,
  );
}
