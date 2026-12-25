import { Providers } from '@repo/web-core/providers';
import { readRuntimeConfig } from '@repo/web-core/runtime-config-server';
import type { Metadata } from 'next';
import { Be_Vietnam_Pro, Tektur } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const bodyFont = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-be-vietnam-pro',
});
const displayFont = Tektur({ subsets: ['latin'], weight: '700', variable: '--font-tektur' });

export const metadata: Metadata = {
  title: { default: 'Staff workspace | CVA', template: '%s | CVA Staff' },
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const config = await readRuntimeConfig();
  return (
    <html lang="en" className={`${bodyFont.variable} ${displayFont.variable}`}>
      <body>
        <Providers config={config}>{children}</Providers>
      </body>
    </html>
  );
}
