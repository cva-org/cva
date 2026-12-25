import { Injectable } from '@nestjs/common';
import type { Tx } from '#/database/database.service.js';
import type { SeatPricingCoverage } from '#/modules/cinemas/ports/seat-pricing-coverage.js';
import type { OnSaleScreeningDate } from '#/modules/cinemas/ports/seat-showtime-usage.js';
import type {
  SchedulePricing,
  ScreeningPriceInput,
} from '#/modules/showtimes/ports/schedule-pricing.js';
import type { ScheduleSeatType } from '#/modules/showtimes/ports/schedule-rooms.js';
import { effectivePricesFor } from './effective-prices.js';
import { lockPriceCoverage } from './price-coverage.lock.js';
import { PriceListsRepository } from './price-lists.repository.js';
import { MissingPriceException } from './pricing.errors.js';
import { calculateSeatPrice, hasSeatTypeBasePrice } from './pricing.policy.js';

type PublishCandidate = ScreeningPriceInput & { id: string; layoutId: string };

@Injectable()
export class SchedulePricingReader implements SchedulePricing, SeatPricingCoverage {
  constructor(private readonly lists: PriceListsRepository) {}

  async quote(tx: Tx, screening: ScreeningPriceInput, seats: readonly ScheduleSeatType[]) {
    const lists = await this.lists.findEffective(tx, screening.cinemaId, screening.showDate);
    return seats.map((seat) => {
      const price = calculateSeatPrice(screening, seat, lists);
      if (!price) throw new MissingPriceException(seat.code);
      const { total, ...breakdown } = price;
      return { seatTypeCode: seat.code, maxOccupancy: seat.maxOccupancy, amount: total, breakdown };
    });
  }

  /**
   * Publish calls this after locking the screening. The lock keeps a price list write from removing
   * the price between this check and the commit, and makes such a write see the new screening.
   */
  async coversMany(
    tx: Tx,
    screenings: PublishCandidate[],
    readSeats: () => Promise<Map<string, ScheduleSeatType[]>>,
  ) {
    await lockPriceCoverage(tx);
    const seats = await readSeats();
    const keyOf = ({ cinemaId, showDate }: Pick<ScreeningPriceInput, 'cinemaId' | 'showDate'>) =>
      cinemaId + ':' + showDate;
    const keys = new Map(
      screenings.map(({ cinemaId, showDate }) => [
        keyOf({ cinemaId, showDate }),
        { cinemaId, showDate },
      ]),
    );
    const lists = await this.lists.findEffectiveMany(
      tx,
      Array.from(keys, ([scopeKey, key]) => ({ ...key, scopeKey })),
    );
    const covered = new Set<string>();
    for (const show of screenings) {
      const effective = lists.get(keyOf(show)) ?? [];
      const types = seats.get(show.layoutId);
      if (
        types?.length &&
        types.every((seat) => calculateSeatPrice(show, seat, effective) !== null)
      )
        covered.add(show.id);
    }
    return covered;
  }

  async ensureSeatTypePriced(
    tx: Tx,
    seatTypeCode: string,
    readScreenings: () => Promise<readonly OnSaleScreeningDate[]>,
  ): Promise<boolean> {
    await lockPriceCoverage(tx);
    const screenings = await readScreenings();
    if (!screenings.length) return true;

    const effective = effectivePricesFor(this.lists, tx);
    for (const screening of screenings) {
      const lists = await effective(screening);
      if (!hasSeatTypeBasePrice(screening, seatTypeCode, lists)) return false;
    }
    return true;
  }
}
