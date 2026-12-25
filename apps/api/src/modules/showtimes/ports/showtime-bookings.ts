import type { Tx } from '#/database/database.service.js';

/** What still holds seats of a screening; anything above zero blocks cancelling it. */
export type ShowtimeBookingClaims = { activeHolds: number; activeOrders: number };

/** Read live order claims after acquiring the screening lock. Pending bills count as holds. */
export abstract class ShowtimeBookings {
  abstract claimsMany(tx: Tx, ids: string[]): Promise<Map<string, ShowtimeBookingClaims>>;
}
