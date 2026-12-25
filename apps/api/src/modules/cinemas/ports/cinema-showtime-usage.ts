import type { Tx } from '#/database/database.service.js';

/** Which screenings still reference a cinema or room. A missing key means none ever did. */
export type ShowtimeUsage = {
  hasHistory: boolean;
  hasRunning: boolean;
  hasUpcoming: boolean;
};

export abstract class CinemaShowtimeUsage {
  abstract byCinemaIds(tx: Tx, ids: readonly string[]): Promise<Map<string, ShowtimeUsage>>;
}
