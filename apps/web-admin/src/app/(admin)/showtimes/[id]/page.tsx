import type { Metadata } from 'next';
import { ShowtimeDetailPage } from '@/features/showtimes-admin/showtime-detail-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Screening' };

export default function ShowtimesDetailRoute() {
  return (
    <RequireAuth permission="showtimes:read">
      <ShowtimeDetailPage />
    </RequireAuth>
  );
}
