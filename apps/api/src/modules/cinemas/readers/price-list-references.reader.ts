import { Injectable } from '@nestjs/common';
import type { Tx } from '#/database/database.service.js';
import { PriceListReferences } from '#/modules/pricing/ports/price-list-references.js';

/** What a price list may reference: open cinemas and existing seat types. */
@Injectable()
export class PriceListReferencesReader extends PriceListReferences {
  async lockCinemas(tx: Tx, ids: readonly string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await tx.query(
      tx.sql.api.cinemas
        .select('id')
        .where((f, fns) => fns.and(fns.in(f.id, [...new Set(ids)]), fns.ne(f.status, 'closed')))
        .orderBy('id', { direction: 'asc' })
        .forShare()
        .build(),
    );
    return new Set(rows.map((row) => row.id));
  }

  async lockSeatTypeCodes(tx: Tx, codes: readonly string[]): Promise<Set<string>> {
    if (!codes.length) return new Set();
    const rows = await tx.query(
      tx.sql.api.seat_types
        .select('code')
        .where((f, fns) => fns.in(f.code, [...new Set(codes)]))
        .orderBy('code', { direction: 'asc' })
        .forShare()
        .build(),
    );
    return new Set(rows.map((row) => row.code));
  }
}
