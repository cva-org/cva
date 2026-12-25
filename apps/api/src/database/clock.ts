import type { Db } from './database.service.js';

export type DatabaseClock = (db: Db) => Date | Promise<Date>;

/** The wall clock of the database. Read it after taking row locks: `now()` is the transaction start. */
export async function databaseNow(db: Db): Promise<Date> {
  const [row] = await db.query(
    db.raw.sql`SELECT clock_timestamp() AS now`
      .returnsRow({ now: 'pg/timestamptz-date@1' })
      .build(),
  );
  if (!row) throw new Error('The database did not return its clock');
  return row.now;
}
