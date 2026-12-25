import type { Metadata } from 'next';
import { CinemaDetailPage } from '@/features/cinemas/cinema-detail-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Cinema details' };

export default function CinemasDetailRoute() {
  return (
    <RequireAuth permission="cinemas:read">
      <CinemaDetailPage />
    </RequireAuth>
  );
}
