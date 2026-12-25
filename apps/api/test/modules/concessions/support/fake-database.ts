import { expect, vi } from 'vitest';
import type { Database, Tx } from '#/database/database.service.js';

export const fakeTx = { name: 'transaction' } as unknown as Tx;
const fakeClient = { name: 'client' };

export function fakeDatabase() {
  const transaction = vi.fn(<T>(work: (tx: Tx) => Promise<T>) => work(fakeTx));
  return { transaction, db: { client: fakeClient, transaction } as unknown as Database };
}

/** A repository whose methods lost their leading `db` argument. */
export type WithoutDb<Repo> = {
  [K in keyof Repo]: Repo[K] extends (db: never, ...args: infer Args) => infer Result
    ? (...args: Args) => Result
    : never;
};

type Methods = Record<string, (...args: never[]) => unknown>;

/**
 * Adds the leading `db` argument to an in-memory repository. Methods listed in `reads` run outside
 * a transaction too; every other call must pass the transaction.
 */
export function onDatabase(repo: object, reads: readonly string[] = []) {
  return Object.fromEntries(
    Object.entries(repo as Methods).map(([name, method]) => [
      name,
      (db: unknown, ...args: never[]) => {
        if (!(reads.includes(name) && db === fakeClient)) expect(db).toBe(fakeTx);
        return method(...args);
      },
    ]),
  );
}
