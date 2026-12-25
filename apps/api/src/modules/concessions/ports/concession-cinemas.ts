import type { Tx } from '#/database/database.service.js';
import type { LockMode } from '#/common/lock-mode.js';

export type ConcessionCinema = { id: string; status: 'draft' | 'active' | 'inactive' | 'closed' };

export abstract class ConcessionCinemas {
  abstract findById(id: string): Promise<ConcessionCinema | undefined>;
  abstract lockById(tx: Tx, id: string, mode?: LockMode): Promise<ConcessionCinema | undefined>;
}
