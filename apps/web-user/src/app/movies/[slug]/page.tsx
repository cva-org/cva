import type { Metadata } from 'next';
import { getGetCatalogMovieQueryKey } from '@/api/generated/endpoints/movies/movies';
import { loadMovie, Prefetched } from '@/features/catalog/prefetch';
import { PublicMovieDetailPage } from '@/features/movies/public-movie-detail-page';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const movie = (await loadMovie((await params).slug))?.data;
  if (!movie) return { title: 'Movie' };
  const description = movie.synopsis?.slice(0, 160) || `Showtimes for ${movie.title} at CVA.`;
  const image = movie.backdropUrl ?? movie.posterUrl;
  return {
    title: movie.title,
    description,
    openGraph: { title: movie.title, description, images: image ? [image] : [] },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const response = await loadMovie(slug);
  return (
    <Prefetched
      load={(client) => {
        if (response)
          client.setQueryData(getGetCatalogMovieQueryKey(decodeURIComponent(slug)), response);
        return [];
      }}
    >
      <PublicMovieDetailPage />
    </Prefetched>
  );
}
