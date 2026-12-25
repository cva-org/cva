import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@\//, replacement: path('./src/') },
      // The App Router is not running in tests; these stand-ins work on window.location.
      {
        find: /^next\/navigation$/,
        replacement: path('../../packages/web-core/src/testing/next-navigation.ts'),
      },
      {
        find: /^next\/link$/,
        replacement: path('../../packages/web-core/src/testing/next-link.tsx'),
      },
      { find: /^@repo\/web-core\//, replacement: path('../../packages/web-core/src/') },
    ],
    dedupe: ['react', 'react-dom', '@tanstack/react-query', 'react-hook-form'],
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
    setupFiles: [path('../../packages/web-core/src/testing/setup.ts')],
    testTimeout: 15_000,
    coverage: { include: ['src/**'], exclude: ['src/api/generated/**'] },
  },
});
