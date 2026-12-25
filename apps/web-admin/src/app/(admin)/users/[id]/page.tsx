import type { Metadata } from 'next';
import { UserDetailPage } from '@/features/users/user-detail-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'User details' };

export default function UsersDetailRoute() {
  return (
    <RequireAuth permission="users:read">
      <UserDetailPage />
    </RequireAuth>
  );
}
