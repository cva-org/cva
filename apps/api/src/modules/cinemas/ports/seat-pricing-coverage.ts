import type { Tx } from '#/database/database.service.js';
import type { OnSaleScreeningDate } from './seat-showtime-usage.js';

/** Implemented by pricing to guard seat activation. */
export abstract class SeatPricingCoverage {
  /**
   * Acquires the price-coverage lock and checks that `seatTypeCode` has an effective base price
   * (including 0 and chain-wide fallback) for every screening returned by `readScreenings`.
   */
  abstract ensureSeatTypePriced(
    tx: Tx,
    seatTypeCode: string,
    readScreenings: () => Promise<readonly OnSaleScreeningDate[]>,
  ): Promise<boolean>;
}
