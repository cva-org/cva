import { describe, expect, it } from 'vitest';
import {
  type ConstraintErrors,
  databaseError,
  fromConstraint,
  SQL_STATE,
} from '../../src/database/index.js';

class CinemaException extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly field?: string,
    cause?: unknown,
  ) {
    super(message, { cause });
  }
}

const ERRORS: ConstraintErrors<'CINEMA.SLUG_TAKEN'> = {
  [SQL_STATE.uniqueViolation]: {
    cinemas_slug_key: ['CINEMA.SLUG_TAKEN', 'Slug already taken', 'slug'],
  },
};

const pgError = { severity: 'ERROR', code: '23505', constraint: 'cinemas_slug_key' };

describe('databaseError', () => {
  it('reads pg errors, Prisma errors and wrapped ones', () => {
    const expected = { sqlState: '23505', constraint: 'cinemas_slug_key' };
    expect(databaseError(pgError)).toEqual(expected);
    expect(databaseError({ sqlState: '23505', constraint: 'cinemas_slug_key' })).toEqual(expected);
    expect(databaseError(new Error('failed', { cause: pgError }))).toEqual(expected);
  });

  it('ignores errors that do not come from the database', () => {
    expect(databaseError({ code: 'ECONNREFUSED' })).toBeUndefined();
    expect(databaseError(new Error('boom'))).toBeUndefined();
    expect(databaseError(undefined)).toBeUndefined();
  });
});

describe('fromConstraint', () => {
  it('maps a known constraint and keeps the cause', () => {
    const mapped = fromConstraint(pgError, ERRORS, CinemaException);
    expect(mapped).toBeInstanceOf(CinemaException);
    expect(mapped).toMatchObject({ code: 'CINEMA.SLUG_TAKEN', field: 'slug', cause: pgError });
  });

  it('leaves unknown constraints and other states alone', () => {
    const other = { ...pgError, constraint: 'cinemas_pkey' };
    expect(fromConstraint(other, ERRORS, CinemaException)).toBeUndefined();
    expect(fromConstraint({ ...pgError, constraint: 'toString' }, ERRORS, CinemaException)).toBe(
      undefined,
    );
    expect(fromConstraint({ ...pgError, code: '23514' }, ERRORS, CinemaException)).toBeUndefined();
  });
});
