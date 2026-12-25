'use client';

import { Button } from '@repo/ui/button';
import { Link } from '@repo/web-core/navigation';
import { ErrorPage } from '@/features/public/error-page';

export default function ForbiddenPage() {
  return (
    <ErrorPage
      code="403"
      title="Access Denied"
      description="You do not have permission to view this page."
    >
      {/* The sign-in page signs out an account that may not use this site. */}
      <Button asChild>
        <Link to="/login">Go to sign in</Link>
      </Button>
    </ErrorPage>
  );
}
