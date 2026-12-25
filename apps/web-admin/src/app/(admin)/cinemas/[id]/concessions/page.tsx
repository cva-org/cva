import type { Metadata } from 'next';
import { CinemaConcessionsPage } from '@/features/concessions/cinema-concessions-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Cinema concessions' };

export default function CinemasDetailConcessionsRoute() {
  return (
    <RequireAuth permission="concessions:read">
      <CinemaConcessionsPage />
    </RequireAuth>
  );
}
