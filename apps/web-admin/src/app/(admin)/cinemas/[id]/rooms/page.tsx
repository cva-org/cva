import type { Metadata } from 'next';
import { RoomsPage } from '@/features/rooms/rooms-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Rooms' };

export default function CinemasDetailRoomsRoute() {
  return (
    <RequireAuth permission="rooms:read">
      <RoomsPage />
    </RequireAuth>
  );
}
