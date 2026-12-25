import { useQuery } from '@tanstack/react-query';
import { getListCinemasQueryKey, listCinemas } from '@/api/generated/endpoints/cinemas/cinemas';
import {
  getListShowtimesQueryKey,
  listShowtimes,
} from '@/api/generated/endpoints/showtimes/showtimes';
import type { CinemaAdmin, ListShowtimesParams, ShowtimeSchedule } from '@/api/generated/model';

const PAGE_LIMIT = 100;

/** List endpoints cap at 100 rows, so walk pages until a short page. */
async function fetchAllPages<T>(
  load: (page: number, signal?: AbortSignal) => Promise<{ data: T[] }>,
  signal?: AbortSignal,
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page += 1) {
    const next = await load(page, signal);
    all.push(...next.data);
    if (next.data.length < PAGE_LIMIT) break;
  }
  return all;
}

export function useAllCinemas() {
  return useQuery<CinemaAdmin[]>({
    queryKey: [...getListCinemasQueryKey({ limit: PAGE_LIMIT }), 'all'],
    queryFn: ({ signal }) =>
      fetchAllPages((page, s) => listCinemas({ limit: PAGE_LIMIT, page }, { signal: s }), signal),
  });
}

export function useAllShowtimes(
  params: Omit<ListShowtimesParams, 'limit' | 'page'>,
  enabled = true,
) {
  return useQuery<ShowtimeSchedule[]>({
    queryKey: [...getListShowtimesQueryKey({ ...params, limit: PAGE_LIMIT }), 'all'],
    enabled,
    queryFn: ({ signal }) =>
      fetchAllPages(
        (page, s) => listShowtimes({ ...params, limit: PAGE_LIMIT, page }, { signal: s }),
        signal,
      ),
  });
}
