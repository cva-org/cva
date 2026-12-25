import { existsSync } from 'node:fs';
import { defineConfig } from 'orval';

const surfaceFile = '../api/openapi/admin.json';

export default defineConfig({
  api: {
    input: { target: existsSync(surfaceFile) ? surfaceFile : '../../openapi/baseline.json' },
    output: {
      mode: 'tags-split',
      target: 'src/api/generated/endpoints',
      schemas: 'src/api/generated/model',
      client: 'react-query',
      httpClient: 'fetch',
      clean: true,
      override: {
        mutator: { path: 'src/api/client.ts', name: 'apiFetch' },
        fetch: { includeHttpResponseReturnType: false },
        query: { version: 5 },
      },
    },
  },
});
