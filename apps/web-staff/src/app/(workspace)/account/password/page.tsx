import type { Metadata } from 'next';
import { InternalChangePasswordPage } from '@repo/web-core/internal-auth/internal-change-password-page';

export const metadata: Metadata = { title: 'Change password' };

export default function ChangePasswordRoute() {
  return <InternalChangePasswordPage />;
}
