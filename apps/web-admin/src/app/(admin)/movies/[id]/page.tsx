import type { Metadata } from 'next';
import { MovieDetailPage } from '@/features/movies/movie-detail-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Movie details' };

export default function MoviesDetailRoute() {
  return (
    <RequireAuth permission="movies:read">
      <MovieDetailPage />
    </RequireAuth>
  );
}
