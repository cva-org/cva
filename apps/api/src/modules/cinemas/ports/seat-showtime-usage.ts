import type { Tx } from '#/database/database.service.js';

export type OnSaleScreeningDate = {
  cinemaId: string;
  showDate: string;
};

export abstract class SeatShowtimeUsage {
  /** Locks non-cancelled screenings of the layout that have not ended yet, in `id` asc order. */
  abstract lockActiveShowtimeIdsByLayout(tx: Tx, layoutId: string, now: Date): Promise<string[]>;

  /** Returns distinct (cinemaId, showDate) pairs for published screenings on sale using `layoutId`. */
  abstract onSaleScreeningDatesByLayout(
    tx: Tx,
    layoutId: string,
    now: Date,
  ): Promise<OnSaleScreeningDate[]>;
}
