import type { Dimension, Experience } from '@repo/contracts';
import type { Tx } from '#/database/database.service.js';

export abstract class RoomVersionReader {
  abstract findVersions(
    tx: Tx,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, { experience: Experience; dimension: Dimension }>>;
}
