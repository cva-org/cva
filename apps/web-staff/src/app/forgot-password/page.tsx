import { InternalForgotPasswordPage } from '@repo/web-core/internal-auth/internal-forgot-password-page';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Forgot password' };

export default function ForgotPasswordPage() {
  return <InternalForgotPasswordPage appTitle="Staff workspace" />;
}
