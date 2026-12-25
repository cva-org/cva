'use client';

import { Button } from '@repo/ui/button';
import { ErrorPage } from '@/features/public/error-page';

export default function RouteError({ reset }: { error: Error; reset: () => void }) {
  return (
    <ErrorPage
      code="500"
      title="Something Went Wrong"
      description="An unexpected error occurred. Please try again."
    >
      <Button onClick={reset}>Try again</Button>
    </ErrorPage>
  );
}
