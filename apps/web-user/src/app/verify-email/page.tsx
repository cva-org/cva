import type { Metadata } from 'next';
import { VerifyEmailPage } from '@/features/auth/verify-email-page';

export const metadata: Metadata = { title: 'Verify your email', robots: { index: false } };

export default function Page() {
  return <VerifyEmailPage />;
}
