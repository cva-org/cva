import type { Metadata } from 'next';
import { CinemasPage } from '@/features/cinemas/cinemas-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Cinemas' };

export default function CinemasRoute() {
  return (
    <RequireAuth permission="cinemas:read">
      <CinemasPage />
    </RequireAuth>
  );
}
