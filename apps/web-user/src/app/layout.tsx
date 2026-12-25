import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { fontVariables } from '@repo/web-core/fonts';
import { Providers } from '@repo/web-core/providers';
import { readRuntimeConfig } from '@repo/web-core/runtime-config-server';
import { MainLayout } from '@/layouts/main-layout';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'CVA', template: '%s | CVA' },
  description: 'Movies, showtimes and cinemas of CVA.',
  icons: { icon: '/favicon.svg' },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const config = await readRuntimeConfig();
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <Providers config={config}>
          <MainLayout>{children}</MainLayout>
        </Providers>
      </body>
    </html>
  );
}
