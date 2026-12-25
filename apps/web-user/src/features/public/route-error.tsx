'use client';

import { Button } from '@repo/ui/button';
import { ErrorPage } from '@/features/public/error-page';

/** Shown inside the site layout when a page throws. */
export function RouteError({ onRetry }: { onRetry: () => void }) {
  return (
    <ErrorPage
      code="500"
      title="Something Went Wrong"
      description="An unexpected error occurred. Please try again."
    >
      <Button type="button" onClick={onRetry}>
        Try again
      </Button>
    </ErrorPage>
  );
}
