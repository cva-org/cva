import type { Db } from '#/database/database.service.js';

/** What a repository runs on: the shared client, or one transaction. */
export type DbSource = { client: Db };

export const TIMESTAMP = 'pg/timestamptz-date@1';

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** `%term%` with the wildcards in the term escaped. */
export function containsPattern(term: string): string {
  return `%${escapeLike(term)}%`;
}
