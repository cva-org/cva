import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BookingPlaceholderModule,
  NoOrderSeatClaims,
  NoShowtimeBookings,
} from '#/modules/booking/booking-placeholder.module.js';

const contract = readFileSync(new URL('../../../prisma/contract.json', import.meta.url), 'utf8');

describe('BookingPlaceholderModule', () => {
  it('reports no claims', async () => {
    const seats = new NoOrderSeatClaims();
    await expect(seats.byShowtimeSeats()).resolves.toEqual(new Map());
    await expect(seats.claimedSeatIdsInShowtimes()).resolves.toEqual(new Set());
    await expect(new NoShowtimeBookings().claimsMany()).resolves.toEqual(new Map());
  });

  // With order tables in place, empty claims would let one seat be sold twice.
  it('is gone once the contract has order tables', () => {
    expect(BookingPlaceholderModule).toBeDefined();
    expect(contract).not.toMatch(/"(orders|order_seats|tickets)"/);
  });
});
