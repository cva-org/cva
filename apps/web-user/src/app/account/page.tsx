import type { Metadata } from 'next';
import { AccountProfilePage } from '@/features/account/profile-page';

export const metadata: Metadata = { title: 'Account' };

export default function Page() {
  return <AccountProfilePage />;
}
