/** Map SQLSTATE and constraint name to a module code, message and optional field. */
export type ConstraintErrors<Code extends string> = Readonly<
  Record<string, Readonly<Record<string, readonly [Code, string, string?]>>>
>;

export const SQL_STATE = {
  uniqueViolation: '23505',
  foreignKeyViolation: '23503',
  checkViolation: '23514',
  exclusionViolation: '23P01',
} as const;

export type SqlState = (typeof SQL_STATE)[keyof typeof SQL_STATE];

export type DatabaseError = { sqlState: string; constraint?: string };

/** Reads a Prisma `SqlQueryError`, or a raw `pg` error, also when it is wrapped as a cause. */
export function databaseError(err: unknown): DatabaseError | undefined {
  let current = err;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth++) {
    const { sqlState, severity, code, constraint, cause } = current as Record<string, unknown>;
    // Only `pg` errors carry a severity; other errors use `code` for their own names.
    const state = sqlState ?? (typeof severity === 'string' ? code : undefined);
    if (typeof state === 'string')
      return typeof constraint === 'string' ? { sqlState: state, constraint } : { sqlState: state };
    current = cause;
  }
  return undefined;
}

/** Leaves unknown errors to the shared HTTP exception filter. */
export function fromConstraint<Code extends string, E extends Error>(
  err: unknown,
  errors: ConstraintErrors<Code>,
  Exception: new (code: Code, message: string, field?: string, cause?: unknown) => E,
): E | undefined {
  const found = databaseError(err);
  if (!found?.constraint) return undefined;
  const group = errors[found.sqlState];
  if (!group || !Object.hasOwn(group, found.constraint)) return undefined;
  const mapped = group[found.constraint];
  if (!mapped) return undefined;
  const [code, message, field] = mapped;
  return new Exception(code, message, field, err);
}

type Transactional<Tx> = { transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> };

export function constraintTransaction<Code extends string>(
  errors: ConstraintErrors<Code>,
  Exception: new (code: Code, message: string, field?: string, cause?: unknown) => Error,
) {
  return async function write<Tx, T>(
    db: Transactional<Tx>,
    work: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    try {
      return await db.transaction(work);
    } catch (err) {
      throw fromConstraint(err, errors, Exception) ?? err;
    }
  };
}

export function isUniqueViolation(err: unknown): boolean {
  return databaseError(err)?.sqlState === SQL_STATE.uniqueViolation;
}
