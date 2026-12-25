import type { Metadata } from 'next';
import { getListCatalogMoviesQueryOptions } from '@/api/generated/endpoints/movies/movies';
import { catalogRequest, Prefetched } from '@/features/catalog/prefetch';
import { toUrlSearchParams, type SearchParams } from '@/features/catalog/search-params';
import { MoviesPage } from '@/features/movies/movies-page';
import { parseMoviesParams, toListCatalogMoviesParams } from '@/features/movies/movies.search';

export const metadata: Metadata = {
  title: 'Movies',
  description: 'Browse movies showing now and coming soon at CVA.',
};

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = toListCatalogMoviesParams(
    parseMoviesParams(toUrlSearchParams(await searchParams)),
  );
  return (
    <Prefetched
      load={(client) => [
        client.prefetchQuery(getListCatalogMoviesQueryOptions(params, catalogRequest)),
      ]}
    >
      <MoviesPage />
    </Prefetched>
  );
}
