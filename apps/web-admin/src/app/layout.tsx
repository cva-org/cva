import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { fontVariables } from '@repo/web-core/fonts';
import { Providers } from '@repo/web-core/providers';
import { readRuntimeConfig } from '@repo/web-core/runtime-config-server';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'CVA Administration', template: '%s | CVA Administration' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { colorScheme: 'dark' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const config = await readRuntimeConfig();
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <Providers config={config}>{children}</Providers>
      </body>
    </html>
  );
}
