import { UsersIcon } from 'lucide-react';
import type { AdminModule, AdminRoute } from '@/features/admin/admin-module';

export const usersModule: AdminModule = {
  path: 'users',
  label: 'Users',
  description: 'Browse customer and employee accounts, roles and account statuses.',
  icon: UsersIcon,
  permission: 'users:read',
};

export const userNewRoute: AdminRoute = {
  path: 'users/new',
  label: 'New employee',
  permission: 'users:create',
};
