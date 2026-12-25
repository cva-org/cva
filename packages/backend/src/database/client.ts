import type { SqlStorage } from '@prisma/orm-family-sql/contract/types';
import type { Contract } from '@prisma/orm-framework/contract/types';
import type {
  PostgresClient,
  PostgresTransactionContext,
  PostgresTransactionOptions,
} from '@prisma/orm-postgres/runtime';

export type AnyContract = Contract<SqlStorage>;

/** The transaction handle of a client built from contract `C`. */
export type Tx<C extends AnyContract = AnyContract> = PostgresTransactionContext<C>;
export type DatabaseClient<C extends AnyContract = AnyContract> = PostgresClient<C>;
export type TransactionOptions = PostgresTransactionOptions;
