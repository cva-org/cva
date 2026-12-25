import type { Metadata } from 'next';
import { SeatTypesPage } from '@/features/seat-types/seat-types-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Seat types' };

export default function SeatTypesRoute() {
  return (
    <RequireAuth permission="seat-types:read">
      <SeatTypesPage />
    </RequireAuth>
  );
}
