import type { Metadata } from 'next';
import { MovieNewPage } from '@/features/movies/movie-new-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'New movie' };

export default function MoviesNewRoute() {
  return (
    <RequireAuth permission="movies:manage">
      <MovieNewPage />
    </RequireAuth>
  );
}
