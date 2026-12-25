import type { Metadata } from 'next';
import { UsersPage } from '@/features/users/users-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Users' };

export default function UsersRoute() {
  return (
    <RequireAuth permission="users:read">
      <UsersPage />
    </RequireAuth>
  );
}
