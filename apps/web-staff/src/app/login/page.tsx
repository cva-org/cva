import { InternalLoginPage } from '@repo/web-core/internal-auth/internal-login-page';
import type { Metadata } from 'next';
import { STAFF_ROLES } from '@/features/staff/staff-modules';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return <InternalLoginPage appTitle="Staff workspace" allowedRoles={STAFF_ROLES} homePath="/" />;
}
