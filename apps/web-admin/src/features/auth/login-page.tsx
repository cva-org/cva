'use client';

import { InternalLoginPage } from '@repo/web-core/internal-auth/internal-login-page';
import { adminSiteRoles } from '@/features/admin/admin-modules';

export function LoginPage() {
  return <InternalLoginPage appTitle="Administration" allowedRoles={adminSiteRoles} homePath="/" />;
}
