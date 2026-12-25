import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^next\/navigation$/, replacement: path('./src/testing/next-navigation.ts') },
      { find: /^next\/link$/, replacement: path('./src/testing/next-link.tsx') },
      { find: /^@repo\/web-core\//, replacement: path('./src/') },
    ],
    dedupe: ['react', 'react-dom', '@tanstack/react-query', 'react-hook-form'],
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/testing/setup.ts'],
    coverage: { include: ['src/**'], exclude: ['src/testing/**'] },
  },
});
