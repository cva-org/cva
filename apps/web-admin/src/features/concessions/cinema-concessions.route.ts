import type { AdminRoute } from '@/features/admin/admin-module';

export const cinemaConcessionsRoute: AdminRoute = {
  path: 'cinemas/:id/concessions',
  label: 'Cinema concessions',
  permission: 'concessions:read',
};
