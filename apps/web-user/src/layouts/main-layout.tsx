import { Suspense, type ReactNode } from 'react';
import { SiteFooter } from '@/layouts/site-footer';
import { SiteHeader } from '@/layouts/site-header';

export function MainLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <Suspense>
        <SiteHeader />
      </Suspense>
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
