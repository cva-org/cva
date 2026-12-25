import type { Role } from '@repo/contracts';
import { CalendarDaysIcon } from 'lucide-react';
import type { StaffModule } from '@/features/staff/staff-module';

/** Roles that may sign in to the staff web. */
export const STAFF_ROLES: readonly Role[] = ['staff', 'manager', 'admin'];

/**
 * The sidebar, the header title and the overview are built from this list.
 * To add a page: append a module here and create `src/app/(workspace)/<path>/page.tsx`.
 */
export const staffModules: StaffModule[] = [
  {
    path: 'showtimes',
    label: 'Showtimes',
    description: 'Screenings of the day, by room and start time.',
    icon: CalendarDaysIcon,
    roles: STAFF_ROLES,
  },
];

export function visibleStaffModules(role: Role): StaffModule[] {
  return staffModules.filter((m) => m.roles.includes(role));
}
