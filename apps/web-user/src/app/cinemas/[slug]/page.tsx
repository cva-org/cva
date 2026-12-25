import type { Metadata } from 'next';
import { getGetCatalogCinemaQueryKey } from '@/api/generated/endpoints/cinemas/cinemas';
import { loadCinema, Prefetched } from '@/features/catalog/prefetch';
import { CinemaDetailPage } from '@/features/public/cinema-detail-page';
import { formatCinemaAddress } from '@/features/public/cinemas.query';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const cinema = (await loadCinema((await params).slug))?.data;
  if (!cinema) return { title: 'Cinema' };
  return {
    title: cinema.name,
    description: `Showtimes at ${cinema.name}, ${formatCinemaAddress(cinema)}.`,
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const response = await loadCinema(slug);
  return (
    <Prefetched
      load={(client) => {
        if (response) client.setQueryData(getGetCatalogCinemaQueryKey(slug), response);
        return [];
      }}
    >
      <CinemaDetailPage />
    </Prefetched>
  );
}
