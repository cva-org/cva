import type { Pool } from 'pg';

type Row = Record<string, unknown>;
type Selected<T> = Promise<T[]> & { first(): Promise<T | undefined> };

/** Plain SQL on the `api` tables, so tests do not check the repositories with themselves. */
export function createTables(pool: () => Pool) {
  const run = <T extends Row>(sql: string, values: unknown[]) =>
    pool()
      .query<T>(sql, values)
      .then(({ rows }) => rows);

  const conditions = (where: Row, offset = 0) =>
    Object.keys(where)
      .map((name, i) => `${name} = $${i + 1 + offset}`)
      .join(' AND ') || 'true';

  return function table<T extends Row = Row>(name: string) {
    const select = (where: Row, order = ''): Selected<T> => {
      const rows = run<T>(
        `SELECT * FROM api.${name} WHERE ${conditions(where)} ${order}`,
        Object.values(where),
      );
      return Object.assign(rows, { first: () => rows.then(([row]) => row) });
    };
    return {
      async insert(input: Row | Row[]): Promise<void> {
        for (const row of [input].flat()) {
          const names = Object.keys(row);
          await run(
            `INSERT INTO api.${name} (${names.join(', ')}) VALUES (${names.map((_, i) => `$${i + 1}`).join(', ')})`,
            Object.values(row),
          );
        }
      },
      async count(): Promise<number> {
        return (await select({})).length;
      },
      where: (where: Row) => ({
        rows: (order?: string) => select(where, order && `ORDER BY ${order}`),
        first: () => select(where).first(),
        async delete(): Promise<void> {
          await run(`DELETE FROM api.${name} WHERE ${conditions(where)}`, Object.values(where));
        },
        async update(values: Row): Promise<void> {
          const names = Object.keys(values);
          await run(
            `UPDATE api.${name} SET ${names.map((column, i) => `${column} = $${i + 1}`).join(', ')}
             WHERE ${conditions(where, names.length)}`,
            [...Object.values(values), ...Object.values(where)],
          );
        },
      }),
    };
  };
}

export type Tables = ReturnType<typeof createTables>;
