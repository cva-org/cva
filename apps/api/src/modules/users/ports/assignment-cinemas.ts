import type { Tx } from '#/database/database.service.js';

/** Cinemas an employee can be assigned to, owned by the cinemas module. */
export abstract class AssignmentCinemas {
  abstract lockAssignable(tx: Tx, ids: readonly string[]): Promise<Set<string>>;
}
