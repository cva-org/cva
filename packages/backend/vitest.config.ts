import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  const integration = mode === 'integration';
  return {
    test: {
      setupFiles: ['reflect-metadata'],
      include: [integration ? 'test/**/*.int.test.ts' : 'test/**/*.test.ts'],
      exclude: [...configDefaults.exclude, ...(integration ? [] : ['**/*.int.test.ts'])],
    },
  };
});
