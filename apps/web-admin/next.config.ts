import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: repoRoot,
  turbopack: { root: repoRoot },
  transpilePackages: ['@repo/ui', '@repo/web-core'],
  poweredByHeader: false,
  // Local use only: with API_BASE_URL set to the API host, browsers never call this path.
  rewrites: async () => [
    {
      source: '/api/v1/:path*',
      destination: `${process.env.API_ORIGIN || 'http://localhost:3000'}/api/v1/:path*`,
    },
  ],
};

export default nextConfig;
