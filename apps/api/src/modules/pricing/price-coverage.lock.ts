import type { Tx } from '#/database/database.service.js';

/**
 * Serializes everything that can change which screenings on sale have a base price: price list
 * writes and the price check when a screening is published. Held until commit, so the second
 * writer checks against what the first one committed.
 *
 * Both sides take it last, after their row locks (price list, cinema, seat types; or cinema, room,
 * layout, movie, version, screening). Holding it, they only read, insert price rows and update their
 * own locked rows, so it never waits in a cycle.
 */
export async function lockPriceCoverage(tx: Tx): Promise<void> {
  await tx.execute(
    tx.raw.sql`SELECT pg_advisory_xact_lock(hashtext('api:price-coverage'))`
      .affectedCount()
      .build(),
  );
}
