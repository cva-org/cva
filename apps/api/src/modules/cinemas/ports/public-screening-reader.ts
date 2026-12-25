import type { Tx } from '#/database/database.service.js';

export type PublicScreening = {
  id: string;
  layoutId: string;
};

/** Reads public screening visibility and locked layout using showtimes catalog rules. */
export abstract class PublicScreeningReader {
  abstract findPublicById(
    tx: Tx,
    showtimeId: string,
    now: Date,
  ): Promise<PublicScreening | undefined>;
}
