import { ListCatalogMoviesStatus, type ListCatalogMoviesParams } from '@/api/generated/model';

const HERO_LIMIT = 6;
const SHELF_LIMIT = 12;

/** Shared by the server prefetch and the page, so both use the same cache keys. */
export const homeQueries = {
  featured: { isFeatured: true, page: 1, limit: HERO_LIMIT },
  nowShowing: { status: ListCatalogMoviesStatus.now_showing, page: 1, limit: SHELF_LIMIT },
  comingSoon: { status: ListCatalogMoviesStatus.coming_soon, page: 1, limit: SHELF_LIMIT },
} satisfies Record<string, ListCatalogMoviesParams>;
