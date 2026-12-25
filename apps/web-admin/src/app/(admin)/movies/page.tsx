import type { Metadata } from 'next';
import { MoviesPage } from '@/features/movies/admin-movies-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Movies' };

export default function MoviesRoute() {
  return (
    <RequireAuth permission="movies:read">
      <MoviesPage />
    </RequireAuth>
  );
}
