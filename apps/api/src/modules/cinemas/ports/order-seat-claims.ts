import type { Tx } from '#/database/database.service.js';

export const SEAT_CLAIM_STATUSES = ['held', 'sold'] as const;
export type SeatClaimStatus = (typeof SEAT_CLAIM_STATUSES)[number];

/** Batch seat claims owned by booking, for the seat inventory and seat-status checks. */
export abstract class OrderSeatClaims {
  /** Returns active claims (`held` or `sold`) keyed by `seatId` for one screening. */
  abstract byShowtimeSeats(
    tx: Tx,
    showtimeId: string,
    seatIds: readonly string[],
    now: Date,
  ): Promise<Map<string, SeatClaimStatus>>;

  /** Returns `seatIds` that have an active hold or unreleased paid ticket in `showtimeIds`. */
  abstract claimedSeatIdsInShowtimes(
    tx: Tx,
    showtimeIds: readonly string[],
    seatIds: readonly string[],
    now: Date,
  ): Promise<Set<string>>;
}
