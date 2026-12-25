import { Injectable, Module } from '@nestjs/common';
import {
  OrderSeatClaims,
  type SeatClaimStatus,
} from '#/modules/cinemas/ports/order-seat-claims.js';
import {
  ShowtimeBookings,
  type ShowtimeBookingClaims,
} from '#/modules/showtimes/ports/showtime-bookings.js';

/** No order tables exist yet, so no seat can be claimed. */
@Injectable()
export class NoOrderSeatClaims extends OrderSeatClaims {
  async byShowtimeSeats(): Promise<Map<string, SeatClaimStatus>> {
    return new Map();
  }

  async claimedSeatIdsInShowtimes(): Promise<Set<string>> {
    return new Set();
  }
}

@Injectable()
export class NoShowtimeBookings extends ShowtimeBookings {
  async claimsMany(): Promise<Map<string, ShowtimeBookingClaims>> {
    return new Map();
  }
}

/** Remove this module when booking arrives, or seats could be sold twice. */
@Module({
  providers: [
    { provide: OrderSeatClaims, useClass: NoOrderSeatClaims },
    { provide: ShowtimeBookings, useClass: NoShowtimeBookings },
  ],
  exports: [OrderSeatClaims, ShowtimeBookings],
})
export class BookingPlaceholderModule {}
