import type { Metadata } from 'next';
import { AccountSecurityPage } from '@/features/account/security-page';

export const metadata: Metadata = { title: 'Account security' };

export default function Page() {
  return <AccountSecurityPage />;
}
