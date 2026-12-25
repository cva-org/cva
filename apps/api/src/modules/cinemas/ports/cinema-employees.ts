import type { Tx } from '#/database/database.service.js';

export abstract class CinemaEmployees {
  /** Cinema IDs that still have any assigned staff or manager, including banned accounts. */
  abstract assignedCinemaIds(tx: Tx, ids: readonly string[]): Promise<Set<string>>;
}
