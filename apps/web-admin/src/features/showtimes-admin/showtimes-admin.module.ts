import { CalendarClockIcon } from 'lucide-react';
import type { AdminModule, AdminRoute } from '@/features/admin/admin-module';

export const showtimesAdminModule: AdminModule = {
  path: 'showtimes',
  label: 'Showtimes',
  description: 'Schedule, publish and cancel screenings.',
  icon: CalendarClockIcon,
  permission: 'showtimes:read',
};

export const showtimeDetailRoute: AdminRoute = {
  path: 'showtimes/:id',
  label: 'Screening',
  permission: 'showtimes:read',
};
