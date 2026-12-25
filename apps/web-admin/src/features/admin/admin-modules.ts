import { can, ROLES, type Permission, type Role } from '@repo/contracts';
import type { AdminModule, AdminRoute } from '@/features/admin/admin-module';
import { auditLogsModule } from '@/features/audit-logs/audit-logs.module';
import { cinemaDetailRoute, cinemasModule } from '@/features/cinemas/cinemas.module';
import { cinemaConcessionsRoute } from '@/features/concessions/cinema-concessions.route';
import { concessionsModule } from '@/features/concessions/concessions.module';
import {
  movieDetailRoute,
  movieNewRoute,
  moviesModule,
  movieVersionsRoute,
} from '@/features/movies/movies.module';
import {
  priceListDetailRoute,
  priceListNewRoute,
  pricingModule,
} from '@/features/pricing/pricing.module';
import { roomLayoutRoute } from '@/features/room-layouts/room-layout.route';
import { cinemaRoomsRoute } from '@/features/rooms/rooms.route';
import {
  showtimeDetailRoute,
  showtimesAdminModule,
} from '@/features/showtimes-admin/showtimes-admin.module';
import { seatTypesModule } from '@/features/seat-types/seat-types.module';
import { userNewRoute, usersModule } from '@/features/users/users.module';

/** The sidebar, overview and topbar are built from this list. */
export const adminModules: AdminModule[] = [
  seatTypesModule,
  auditLogsModule,
  usersModule,
  moviesModule,
  cinemasModule,
  concessionsModule,
  showtimesAdminModule,
  pricingModule,
];

/** Hidden admin pages (no sidebar/overview entry); listed for the topbar title. */
export const adminRoutes: AdminRoute[] = [
  roomLayoutRoute,
  userNewRoute,
  movieNewRoute,
  movieDetailRoute,
  movieVersionsRoute,
  cinemaDetailRoute,
  cinemaConcessionsRoute,
  cinemaRoomsRoute,
  showtimeDetailRoute,
  priceListNewRoute,
  priceListDetailRoute,
];

/** Modules the role is allowed to open (drives the sidebar and overview). */
export function visibleAdminModules(role: Role): AdminModule[] {
  return adminModules.filter(
    (m) => can(role, m.permission) && (!m.roles || m.roles.includes(role)),
  );
}

/** Whether the role may enter this site at all. */
export function canEnterAdmin(role: Role): boolean {
  return visibleAdminModules(role).length > 0;
}

/** Permissions any of which grants access to this site. */
export function adminEntryPermissions(): Permission[] {
  return adminModules.map((m) => m.permission);
}

/** Roles that may sign in here. */
export const adminSiteRoles: readonly Role[] = ROLES.filter(canEnterAdmin);

function matchesPath(pattern: string, pathname: string): boolean {
  const expected = pattern.split('/');
  const actual = pathname.replace(/^\/|\/$/g, '').split('/');
  return (
    expected.length === actual.length &&
    expected.every((part, i) => (part.startsWith(':') ? actual[i] !== '' : part === actual[i]))
  );
}

/** Topbar title for a URL path. */
export function sectionTitle(pathname: string): string {
  const hidden = adminRoutes.find((r) => matchesPath(r.path, pathname));
  if (hidden) return hidden.label;
  const segment = pathname.replace(/^\//, '').split('/')[0];
  return adminModules.find((m) => m.path === segment)?.label ?? 'Overview';
}
