import type { Metadata } from 'next';
import { LayoutEditorPage } from '@/features/room-layouts/layout-editor-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Seat layout' };

export default function RoomsDetailLayoutRoute() {
  return (
    <RequireAuth permission="layouts:read">
      <LayoutEditorPage />
    </RequireAuth>
  );
}
