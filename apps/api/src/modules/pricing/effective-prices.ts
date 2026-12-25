import type { Tx } from '#/database/database.service.js';
import type { PriceListDetail } from './price-lists.model.js';
import type { PriceListsRepository } from './price-lists.repository.js';

/** Discard the lookup when this transaction ends. */
export function effectivePricesFor(lists: PriceListsRepository, tx: Tx) {
  const cache = new Map<string, PriceListDetail[]>();
  return async ({ cinemaId, showDate }: { cinemaId: string; showDate: string }) => {
    const key = cinemaId + '|' + showDate;
    let rows = cache.get(key);
    if (!rows) {
      rows = await lists.findEffective(tx, cinemaId, showDate);
      cache.set(key, rows);
    }
    return rows;
  };
}
