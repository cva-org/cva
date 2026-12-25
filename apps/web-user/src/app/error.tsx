'use client';

import { RouteError } from '@/features/public/route-error';

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return <RouteError onRetry={reset} />;
}
