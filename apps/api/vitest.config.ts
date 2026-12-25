import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  resolve: {
    alias: [
      {
        find: /^#\/(.*)\.js$/,
        replacement: `${fileURLToPath(new URL('./src', import.meta.url))}/$1.ts`,
      },
    ],
  },
  test: {
    setupFiles: ['reflect-metadata'],
    include: [mode === 'integration' ? 'test/**/*.int.test.ts' : 'test/**/*.test.ts'],
    exclude:
      mode === 'integration'
        ? configDefaults.exclude
        : [...configDefaults.exclude, '**/*.int.test.ts'],
  },
}));
