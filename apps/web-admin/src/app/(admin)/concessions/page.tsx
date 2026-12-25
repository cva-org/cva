import type { Metadata } from 'next';
import { ConcessionsPage } from '@/features/concessions/concessions-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Concessions' };

export default function ConcessionsRoute() {
  return (
    <RequireAuth permission="concessions:read">
      <ConcessionsPage />
    </RequireAuth>
  );
}
