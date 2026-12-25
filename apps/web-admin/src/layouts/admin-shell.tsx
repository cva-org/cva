'use client';

import { PageLoading } from '@repo/ui/page-loading';
import { RequireAuth } from '@repo/web-core/require-auth';
import { Suspense, type ReactNode } from 'react';
import { adminEntryPermissions } from '@/features/admin/admin-modules';
import { AdminLayout } from '@/layouts/admin-layout';

/** Guards every signed-in page and frames it with the sidebar and topbar. */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    // Pages read the query string, which Next allows only under a Suspense boundary.
    <Suspense fallback={<PageLoading />}>
      <RequireAuth anyPermission={adminEntryPermissions()}>
        <AdminLayout>
          <Suspense fallback={<PageLoading />}>{children}</Suspense>
        </AdminLayout>
      </RequireAuth>
    </Suspense>
  );
}
