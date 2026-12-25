import type { Metadata } from 'next';
import { getListCatalogCinemasQueryOptions } from '@/api/generated/endpoints/cinemas/cinemas';
import { catalogRequest, Prefetched } from '@/features/catalog/prefetch';
import { toUrlSearchParams, type SearchParams } from '@/features/catalog/search-params';
import { CinemasPage } from '@/features/public/cinemas-page';
import { parseCinemaListQuery, toListCatalogCinemasParams } from '@/features/public/cinemas.query';

export const metadata: Metadata = {
  title: 'Cinemas',
  description: 'Find a CVA cinema near you.',
};

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = toListCatalogCinemasParams(
    parseCinemaListQuery(toUrlSearchParams(await searchParams)),
  );
  return (
    <Prefetched
      load={(client) => [
        client.prefetchQuery(getListCatalogCinemasQueryOptions(params, catalogRequest)),
      ]}
    >
      <CinemasPage />
    </Prefetched>
  );
}
