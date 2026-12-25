import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageLoading } from '@repo/ui/page-loading';
import { LoginPage } from '@/features/auth/login-page';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginRoute() {
  return (
    <Suspense fallback={<PageLoading />}>
      <LoginPage />
    </Suspense>
  );
}
