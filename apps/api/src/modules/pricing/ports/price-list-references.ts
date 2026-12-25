import type { Tx } from '#/database/database.service.js';

/** Implemented by the cinemas module, which owns cinemas and seat types. */
export abstract class PriceListReferences {
  /** Cinemas that exist and are not closed, locked FOR SHARE so they stay that way. */
  abstract lockCinemas(tx: Tx, ids: readonly string[]): Promise<Set<string>>;
  /** Seat type codes that exist, locked FOR SHARE until the price rows are written. */
  abstract lockSeatTypeCodes(tx: Tx, codes: readonly string[]): Promise<Set<string>>;
}
