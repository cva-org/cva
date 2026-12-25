import type { NextRequest } from 'next/server';
import { fromLegacyAdminPath } from '@/features/admin/legacy-admin-path';

export function GET(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Relative on purpose: behind a proxy the request URL holds the container's own host.
  return new Response(null, {
    status: 308,
    headers: { Location: fromLegacyAdminPath(pathname) + search },
  });
}
