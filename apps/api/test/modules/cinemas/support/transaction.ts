import { expect, vi } from 'vitest';
import type { Tx } from '#/database/database.service.js';

// Expose writes only on the bound repository. A different transaction fails at the call site.
export function transactionRepo<T extends object>(
  tx: Tx,
  bound: T,
  reads: readonly (keyof T)[] = [],
) {
  const root = Object.fromEntries(reads.map((key) => [key, bound[key]]));
  return {
    ...root,
    with: vi.fn((actual: Tx) => {
      expect(actual).toBe(tx);
      return bound;
    }),
  };
}
