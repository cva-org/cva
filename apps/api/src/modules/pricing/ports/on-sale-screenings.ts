import type { Dimension, Experience } from '@repo/contracts';
import type { Tx } from '#/database/database.service.js';

/** Business dates and cinemas a price list covers; `cinemaId: null` means every cinema. */
export type PriceListCoverage = { cinemaId: string | null; from: string; to: string | null };

export type OnSaleScreening = {
  id: string;
  cinemaId: string;
  showDate: string;
  dimension: Dimension;
  experience: Experience;
  /** Active seat types of the layout the screening sells. */
  seatTypes: { code: string; maxOccupancy: number }[];
};

/** Implemented by the showtimes module. */
export abstract class OnSaleScreenings {
  /** Published screenings whose sales have not closed, inside any of the coverages. */
  abstract within(tx: Tx, coverages: readonly PriceListCoverage[]): Promise<OnSaleScreening[]>;
}
