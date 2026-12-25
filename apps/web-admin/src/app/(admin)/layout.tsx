import type { ReactNode } from 'react';
import { AdminShell } from '@/layouts/admin-shell';

export default function AdminAreaLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
