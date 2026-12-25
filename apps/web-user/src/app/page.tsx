import type { Metadata } from 'next';
import { getListCatalogMoviesQueryOptions } from '@/api/generated/endpoints/movies/movies';
import { catalogRequest, Prefetched } from '@/features/catalog/prefetch';
import { Home } from '@/features/public/home';
import { homeQueries } from '@/features/public/home.query';

export const metadata: Metadata = {
  title: { absolute: 'CVA - Movies and showtimes' },
  description: 'See what is showing now and coming soon at CVA cinemas.',
};

export default function Page() {
  return (
    <Prefetched
      load={(client) =>
        Object.values(homeQueries).map((params) =>
          client.prefetchQuery(getListCatalogMoviesQueryOptions(params, catalogRequest)),
        )
      }
    >
      <Home />
    </Prefetched>
  );
}
