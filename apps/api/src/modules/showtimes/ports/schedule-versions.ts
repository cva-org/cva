import type { Dimension, Experience } from '@repo/contracts';
import type { Tx } from '#/database/database.service.js';

export type ScheduleVersion = {
  movieId: string;
  published: boolean;
  active: boolean;
  durationMinutes: number | null;
  dimension: Dimension;
  experience: Experience;
};

export abstract class ScheduleVersions {
  abstract findVersions(tx: Tx, ids: readonly string[]): Promise<Map<string, ScheduleVersion>>;
  abstract lockVersions(tx: Tx, ids: readonly string[]): Promise<Map<string, ScheduleVersion>>;
}
