export const SQL_STATE = {
  uniqueViolation: '23505',
  foreignKeyViolation: '23503',
  checkViolation: '23514',
  exclusionViolation: '23P01',
} as const;
export type SqlState = (typeof SQL_STATE)[keyof typeof SQL_STATE];

/** SQLSTATE, then constraint name, to a module code, a message and the request field at fault. */
export type ConstraintErrors<Code extends string> = Readonly<
  Partial<Record<SqlState, Readonly<Record<string, readonly [Code, string, string?]>>>>
>;

export type DatabaseError = { sqlState: string; constraint?: string };

/** Reads a Prisma `SqlQueryError` or a raw `pg` error, also when it is wrapped as a cause. */
export function databaseError(err: unknown): DatabaseError | undefined {
  let current = err;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth++) {
    const { sqlState, severity, code, constraint, cause } = current as Record<string, unknown>;
    // Only `pg` errors carry a severity; other errors use `code` for their own names.
    const state = sqlState ?? (typeof severity === 'string' ? code : undefined);
    if (typeof state === 'string') {
      return typeof constraint === 'string' ? { sqlState: state, constraint } : { sqlState: state };
    }
    current = cause;
  }
  return undefined;
}

/** The exception of a known constraint, or undefined: then rethrow the original error. */
export function fromConstraint<Code extends string, E extends Error>(
  err: unknown,
  errors: ConstraintErrors<Code>,
  Exception: new (code: Code, message: string, field?: string, cause?: unknown) => E,
): E | undefined {
  const found = databaseError(err);
  if (!found?.constraint) return undefined;
  const group = errors[found.sqlState as SqlState];
  const mapped = group && Object.hasOwn(group, found.constraint) && group[found.constraint];
  if (!mapped) return undefined;
  const [code, message, field] = mapped;
  return new Exception(code, message, field, err);
}
