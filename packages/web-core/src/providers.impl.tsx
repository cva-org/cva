'use client';

import { Toaster } from '@repo/ui/sonner';
import { QueryClientProvider } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import './errors';
import { createQueryClient } from './query-client';
import { RuntimeConfigProvider, type RuntimeConfig } from './runtime-config.impl';
import { initSession } from './session';

/** Everything a web needs around its pages. Render it in the root layout. */
export function Providers({ config, children }: { config: RuntimeConfig; children: ReactNode }) {
  const router = useRouter();
  const [queryClient] = useState(createQueryClient);

  useEffect(() => {
    initSession({ navigate: (to) => router.push(to), queryClient });
  }, [router, queryClient]);

  return (
    <RuntimeConfigProvider config={config}>
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster />
      </QueryClientProvider>
    </RuntimeConfigProvider>
  );
}
