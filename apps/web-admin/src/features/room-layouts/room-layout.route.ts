import type { AdminRoute } from '@/features/admin/admin-module';

export const roomLayoutRoute: AdminRoute = {
  path: 'rooms/:roomId/layout',
  label: 'Seat layout',
  permission: 'layouts:read',
};
