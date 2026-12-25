import type { Metadata } from 'next';
import { ForgotPassword } from '@/features/auth/forgot-password';

export const metadata: Metadata = { title: 'Forgot password', robots: { index: false } };

export default function Page() {
  return <ForgotPassword />;
}
