'use client';

import { RequireAuth } from '@repo/web-core/require-auth';
import type { ReactNode } from 'react';
import { STAFF_ROLES } from '@/features/staff/staff-modules';
import { StaffLayout } from '@/layouts/staff-layout';

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth roles={STAFF_ROLES}>
      <StaffLayout>{children}</StaffLayout>
    </RequireAuth>
  );
}
