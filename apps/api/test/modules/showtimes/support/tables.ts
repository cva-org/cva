import type { Pool } from 'pg';

type Row = Record<string, unknown>;

/** A few chained calls over plain SQL, so tests do not check the repositories with themselves. */
class Table<T extends Row = Row> implements PromiseLike<T[]> {
  private filters: string[] = [];
  private values: unknown[] = [];
  private order = '';

  constructor(
    private readonly pool: () => Pool,
    private readonly name: string,
  ) {}

  where(match: Row): this {
    for (const [column, value] of Object.entries(match))
      this.filters.push(`${column} = $${this.values.push(value)}`);
    return this;
  }

  whereIn(column: string, values: readonly unknown[]): this {
    this.filters.push(`${column}::text = ANY($${this.values.push(values)}::text[])`);
    return this;
  }

  orderBy(column: string, direction: 'asc' | 'desc' = 'asc'): this {
    this.order = ` ORDER BY ${column} ${direction}`;
    return this;
  }

  async first(): Promise<T | undefined> {
    return (await this.rows())[0];
  }

  async pluck(column: string): Promise<unknown[]> {
    return (await this.rows()).map((row) => row[column]);
  }

  async insert(input: Row | Row[]): Promise<T[]> {
    const result: T[] = [];
    for (const row of [input].flat()) {
      const columns = Object.keys(row);
      const { rows } = await this.pool().query<T>(
        `INSERT INTO api.${this.name} (${columns.join(', ')})
         VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
        Object.values(row),
      );
      result.push(...rows);
    }
    return result;
  }

  async update(changes: Row): Promise<void> {
    const sets = Object.entries(changes).map(
      ([column, value]) => `${column} = $${this.values.push(value)}`,
    );
    await this.pool().query(
      `UPDATE api.${this.name} SET ${sets.join(', ')}${this.condition()}`,
      this.values,
    );
  }

  async delete(): Promise<void> {
    await this.pool().query(`DELETE FROM api.${this.name}${this.condition()}`, this.values);
  }

  then<A = T[], B = never>(
    onfulfilled?: ((rows: T[]) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return this.rows().then(onfulfilled, onrejected);
  }

  private async rows(): Promise<T[]> {
    const sql = `SELECT * FROM api.${this.name}${this.condition()}${this.order}`;
    return (await this.pool().query<T>(sql, this.values)).rows;
  }

  private condition() {
    return this.filters.length ? ` WHERE ${this.filters.join(' AND ')}` : '';
  }
}

export function createTables(pool: () => Pool) {
  return <T extends Row = Row>(name: string) => new Table<T>(pool, name);
}

export type Tables = ReturnType<typeof createTables>;
