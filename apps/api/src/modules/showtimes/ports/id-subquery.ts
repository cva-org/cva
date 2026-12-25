import type { RawSqlInterpolation } from '@prisma/orm-family-sql/relational-core/expression';

/**
 * One uuid column, embedded as `IN (${subquery})` so the caller keeps a single SQL statement.
 * Return an unbuilt `db.raw.sql` query with `.returnsRow({ id: 'pg/uuid@1' })` or an unbuilt select.
 */
export type IdSubquery = Extract<
  Exclude<RawSqlInterpolation, number | bigint | string | boolean | Uint8Array>,
  { buildAst(): unknown }
>;
