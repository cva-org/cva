import type { ConcessionType, Page } from '@repo/contracts';

export type PublicCinemaConcession = {
  id: string;
  type: ConcessionType;
  code: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  /** Effective selling price at this cinema; 0 is valid. */
  effectivePrice: number;
};

export type ListPublicCinemaConcessionsParams = {
  type?: ConcessionType;
  page: number;
  limit: number;
};

export abstract class CatalogConcessions {
  abstract listPublic(
    cinemaId: string,
    query: ListPublicCinemaConcessionsParams,
  ): Promise<Page<PublicCinemaConcession>>;
}
