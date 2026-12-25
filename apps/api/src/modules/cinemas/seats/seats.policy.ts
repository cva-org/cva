import type { SeatAvailability, SeatStatus } from '../layouts/layouts.model.js';
import type { SeatClaimStatus } from '../ports/order-seat-claims.js';

/** Inactive physical seats are never sellable; active seats reflect live order claims. */
export function resolveSeatAvailability(
  seatStatus: SeatStatus,
  claim: SeatClaimStatus | undefined,
): SeatAvailability {
  if (seatStatus === 'inactive') return 'unavailable';
  if (claim === 'sold') return 'sold';
  if (claim === 'held') return 'held';
  return 'available';
}
