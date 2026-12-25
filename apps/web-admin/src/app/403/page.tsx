import type { Metadata } from 'next';
import { ErrorPage } from '@/components/error-page';

export const metadata: Metadata = { title: 'Access denied' };

export default function ForbiddenRoute() {
  return (
    <ErrorPage
      code="403"
      title="Access Denied"
      description="You do not have permission to view this page."
    />
  );
}
