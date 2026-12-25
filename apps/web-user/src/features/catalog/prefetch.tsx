import { dehydrate, HydrationBoundary, type QueryClient } from '@tanstack/react-query';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { cache, type ReactNode } from 'react';
import { ApiError } from '@repo/web-core/api-client';
import { createQueryClient } from '@repo/web-core/query-client';
import { getCatalogCinema } from '@/api/generated/endpoints/cinemas/cinemas';
import { getCatalogMovie } from '@/api/generated/endpoints/movies/movies';

/** All server requests come from one IP address; a short cache keeps them under the rate limit. */
const catalogFetch = { next: { revalidate: 60 } } satisfies RequestInit;
export const catalogRequest = { request: catalogFetch, query: { retry: false } } as const;

type PrefetchedProps = {
  load: (client: QueryClient) => Promise<unknown>[];
  children: ReactNode;
};

/** Runs the queries on the server. A failed one is left out, so the browser tries it again. */
export async function Prefetched({ load, children }: PrefetchedProps) {
  await connection();
  const client = createQueryClient();
  await Promise.all(load(client));
  return <HydrationBoundary state={dehydrate(client)}>{children}</HydrationBoundary>;
}

/** Undefined when the API cannot answer; the browser then loads the data itself. */
async function load<T>(request: () => Promise<T>): Promise<T | undefined> {
  await connection();
  try {
    return await request();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    return undefined;
  }
}

export const loadMovie = cache((slug: string) => load(() => getCatalogMovie(slug, catalogFetch)));
export const loadCinema = cache((slug: string) => load(() => getCatalogCinema(slug, catalogFetch)));
