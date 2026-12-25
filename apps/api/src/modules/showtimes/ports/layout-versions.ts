import type { Db } from '#/database/database.service.js';

export abstract class LayoutVersions {
  /** Layout version number, keyed by layout id. */
  abstract layoutVersions(db: Db, layoutIds: readonly string[]): Promise<Map<string, number>>;
}
