import type { AdminRoute } from '@/features/admin/admin-module';

export const cinemaRoomsRoute: AdminRoute = {
  path: 'cinemas/:id/rooms',
  label: 'Rooms',
  permission: 'rooms:read',
};
