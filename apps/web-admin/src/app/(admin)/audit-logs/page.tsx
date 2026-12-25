import type { Metadata } from 'next';
import { AuditLogsPage } from '@/features/audit-logs/audit-logs-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Audit logs' };

export default function AuditLogsRoute() {
  return (
    <RequireAuth permission="audit-logs:read">
      <AuditLogsPage />
    </RequireAuth>
  );
}
