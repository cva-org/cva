import type { Metadata } from 'next';
import { UserNewPage } from '@/features/users/user-new-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'New employee' };

export default function UsersNewRoute() {
  return (
    <RequireAuth permission="users:create">
      <UserNewPage />
    </RequireAuth>
  );
}
