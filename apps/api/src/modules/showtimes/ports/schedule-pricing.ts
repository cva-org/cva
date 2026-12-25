import type { Tx } from '#/database/database.service.js';
import type { ScheduleSeatType } from './schedule-rooms.js';
import type { ScheduleVersion } from './schedule-versions.js';

export type ScreeningPriceInput = Pick<ScheduleVersion, 'dimension' | 'experience'> & {
  cinemaId: string;
  showDate: string;
};
export type ScreeningPrice = {
  seatTypeCode: string;
  maxOccupancy: number;
  amount: number;
  breakdown: {
    base: number;
    dimensionAmount: number;
    experienceAmount: number;
    weekdayAmount: number;
  };
};

export abstract class SchedulePricing {
  abstract quote(
    tx: Tx,
    screening: ScreeningPriceInput,
    seats: readonly ScheduleSeatType[],
  ): Promise<ScreeningPrice[]>;
  abstract coversMany(
    tx: Tx,
    screenings: (ScreeningPriceInput & { id: string; layoutId: string })[],
    readSeats: () => Promise<Map<string, ScheduleSeatType[]>>,
  ): Promise<Set<string>>;
}
