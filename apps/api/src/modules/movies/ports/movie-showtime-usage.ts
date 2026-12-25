import type { Tx } from '#/database/database.service.js';

export type ShowtimeUsage = {
  hasHistory: boolean;
  hasRunning: boolean;
  hasUpcoming: boolean;
};

/** Screenings that reference a movie or a version, cancelled ones included. */
export abstract class MovieShowtimeUsage {
  abstract byMovieIds(tx: Tx, ids: readonly string[]): Promise<Map<string, ShowtimeUsage>>;
  abstract byVersionIds(tx: Tx, ids: readonly string[]): Promise<Map<string, ShowtimeUsage>>;
}
