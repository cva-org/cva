import type { Role } from './roles.js';

/** Each feature adds its own permissions here when it is built. */
export const PERMISSIONS = [
  'cinemas:read',
  'cinemas:manage',
  'users:read',
  'users:create',
  'users:update',
  'users:update-role',
  'users:update-cinema',
  'users:ban',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Which cinemas a permission reaches is not listed here: it follows the role (see `CINEMA_ROLES`). */
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  customer: [],
  staff: ['cinemas:read'],
  manager: ['cinemas:read'],
  admin: PERMISSIONS,
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
