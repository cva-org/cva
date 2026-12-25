import type { Metadata } from 'next';
import { InternalForgotPasswordPage } from '@repo/web-core/internal-auth/internal-forgot-password-page';

export const metadata: Metadata = { title: 'Forgot password' };

export default function ForgotPasswordRoute() {
  return <InternalForgotPasswordPage appTitle="Administration" />;
}
