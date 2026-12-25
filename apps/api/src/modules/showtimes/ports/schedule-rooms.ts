import type { Experience } from '@repo/contracts';
import type { Tx } from '#/database/database.service.js';

export type ScheduleSeatType = { code: string; maxOccupancy: number };
export type ScheduleRoom = {
  cinemaId: string;
  active: boolean;
  supports3D: boolean;
  experiences: Experience[];
  layoutId: string | null;
  seatTypes: ScheduleSeatType[];
};

export abstract class ScheduleRooms {
  abstract seatTypesByLayout(
    tx: Tx,
    ids: readonly string[],
    publicOnly: boolean,
  ): Promise<Map<string, ScheduleSeatType[]>>;
  abstract lockRooms(
    tx: Tx,
    ids: readonly string[],
    cinemaId?: string,
  ): Promise<Map<string, ScheduleRoom>>;
}
