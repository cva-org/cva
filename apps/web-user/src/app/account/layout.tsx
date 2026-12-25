import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { RequireAuth } from '@repo/web-core/require-auth';
import { AccountLayout } from '@/features/account/account-layout';
import { AccountLoading } from '@/features/account/account-loading';

export const metadata: Metadata = { robots: { index: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth roles={['customer']} fallback={<AccountLoading />}>
      <AccountLayout>{children}</AccountLayout>
    </RequireAuth>
  );
}
