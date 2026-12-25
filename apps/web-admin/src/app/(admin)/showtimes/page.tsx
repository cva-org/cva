import type { Metadata } from 'next';
import { ShowtimesAdminPage } from '@/features/showtimes-admin/showtimes-admin-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Showtimes' };

export default function ShowtimesRoute() {
  return (
    <RequireAuth permission="showtimes:read">
      <ShowtimesAdminPage />
    </RequireAuth>
  );
}
