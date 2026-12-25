import { readFileSync } from 'node:fs';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import { createPool, type TransactionOptions, type Tx as ContractTx } from '@repo/backend/database';
import type { Pool } from 'pg';
import type { Contract } from '../../prisma/contract.js';

export const DB_SCHEMA = 'notification';
export const DATABASE_POOL = Symbol('DATABASE_POOL');

// Read at run time, so the build does not need a file outside `src`.
const contract = contractFromJson<Contract>(
  JSON.parse(readFileSync(new URL('../../prisma/contract.json', import.meta.url), 'utf8')),
);

function createClient(pool: Pool) {
  // The database is signed by the combined contract, so a service contract never matches.
  return postgres({ contract, pg: pool, verifyContractSignature: false });
}

export type Tx = ContractTx<Contract>;
export type Db = Database['client'] | Tx;

@Injectable()
export class Database implements OnApplicationShutdown {
  readonly client: ReturnType<typeof createClient>;

  constructor(@Inject(DATABASE_POOL) readonly pool: Pool) {
    this.client = createClient(pool);
  }

  static connect(url: string, statementTimeoutMs?: number): Database {
    return new Database(createPool({ url, schema: DB_SCHEMA, statementTimeoutMs }));
  }

  transaction<T>(work: (tx: Tx) => Promise<T>, options?: TransactionOptions): Promise<T> {
    return this.client.transaction(work, options);
  }

  /** One consistent snapshot for several reads. */
  readSnapshot<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.transaction(
      async (tx) => {
        await tx.execute(tx.raw.sql`SET TRANSACTION READ ONLY`.affectedCount().build());
        return work(tx);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  /** Fails when the database is unreachable or the connection would use another schema. */
  async check(): Promise<void> {
    const { rows } = await this.pool.query<{ schema: string | null }>(
      'SELECT current_schema() AS schema',
    );
    if (rows[0]?.schema !== DB_SCHEMA)
      throw new Error(`Expected schema ${DB_SCHEMA}. Run the migrations first.`);
  }

  async close(): Promise<void> {
    await this.client.close();
    if (!this.pool.ended) await this.pool.end();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.close();
  }
}
