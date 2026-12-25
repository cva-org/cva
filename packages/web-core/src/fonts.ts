import { Be_Vietnam_Pro, Tektur } from 'next/font/google';

const sans = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-be-vietnam-pro',
  display: 'swap',
});

const display = Tektur({
  subsets: ['latin', 'vietnamese'],
  weight: '700',
  variable: '--font-tektur',
  display: 'swap',
});

/** Put it on `<html>`; styles.css of @repo/ui reads the two variables. */
export const fontVariables = `${sans.variable} ${display.variable}`;
