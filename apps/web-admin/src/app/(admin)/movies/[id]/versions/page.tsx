import type { Metadata } from 'next';
import { MovieVersionsPage } from '@/features/movies/movie-versions-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Movie versions' };

export default function MoviesDetailVersionsRoute() {
  return (
    <RequireAuth permission="movie-versions:read">
      <MovieVersionsPage />
    </RequireAuth>
  );
}
