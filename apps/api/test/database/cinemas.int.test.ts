import { readFileSync } from 'node:fs';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import { databaseError } from '@repo/backend/database';
import { useTestDatabase } from '@repo/backend/testing';
import { describe, expect, it } from 'vitest';
import type { Contract } from '../../prisma/contract.js';
import { seedCinemas } from '../../src/database/seeds/cinemas.js';

const database = useTestDatabase('api');

const cinema = { name: 'A', slug: 'a', street_address: 'S', ward: 'W', province: 'P' };

function insert(values: Partial<Record<keyof typeof cinema | 'status', string>> = {}) {
  const row = { ...cinema, ...values };
  const columns = Object.keys(row);
  return database.pool.query(
    `INSERT INTO cinemas (${columns.join(', ')})
     VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')})`,
    Object.values(row),
  );
}

describe('cinemas', () => {
  it('starts as a draft', async () => {
    await insert();
    const { rows } = await database.pool.query('SELECT status, phone FROM cinemas');
    expect(rows).toEqual([{ status: 'draft', phone: null }]);
  });

  it.each([
    [{ name: ' ' }, 'cinemas_name_check'],
    [{ slug: 'Not a slug' }, 'cinemas_slug_check'],
    [{ slug: 'a--b' }, 'cinemas_slug_check'],
    [{ street_address: '' }, 'cinemas_street_address_check'],
    [{ ward: '' }, 'cinemas_ward_check'],
    [{ province: '' }, 'cinemas_province_check'],
    [{ status: 'open' }, 'cinemas_status_check'],
  ])('refuses %o', async (values, constraint) => {
    await expect(insert(values)).rejects.toMatchObject({ code: '23514', constraint });
  });

  it('keeps one of two cinemas created at the same time with one slug', async () => {
    const [first, second] = await Promise.all([database.pool.connect(), database.pool.connect()]);
    const sql = `INSERT INTO cinemas (name, slug, street_address, ward, province)
                 VALUES ('A', 'a', 'S', 'W', 'P')`;
    try {
      await first.query('BEGIN');
      await second.query('BEGIN');
      await first.query(sql);
      // Waits for the first transaction, which decides the outcome.
      const waiting = second.query(sql).then(
        () => undefined,
        (err: unknown) => databaseError(err),
      );
      await first.query('COMMIT');
      expect(await waiting).toEqual({ sqlState: '23505', constraint: 'cinemas_slug_key' });
      await second.query('ROLLBACK');
    } finally {
      first.release();
      second.release();
    }
    const { rows } = await database.pool.query('SELECT count(*)::int AS total FROM cinemas');
    expect(rows).toEqual([{ total: 1 }]);
  });
});

describe('Prisma client of the service contract', () => {
  it('writes a cinema and reports the violated constraint', async () => {
    const contract = contractFromJson<Contract>(
      JSON.parse(readFileSync(new URL('../../prisma/contract.json', import.meta.url), 'utf8')),
    );
    // The database is signed by the combined contract, not by the one of this service.
    const db = postgres({ contract, pg: database.pool, verifyContractSignature: false });
    const values = { name: 'A', slug: 'a', streetAddress: 'S', ward: 'W', province: 'P' };

    const created = await db.orm.api.Cinema.create(values);
    expect(created).toMatchObject({ ...values, status: 'draft' });

    const err: unknown = await Promise.resolve(db.orm.api.Cinema.create(values)).catch(
      (reason: unknown) => reason,
    );
    expect(databaseError(err)).toEqual({ sqlState: '23505', constraint: 'cinemas_slug_key' });
  });
});

describe('seedCinemas', () => {
  const all = async () =>
    (await database.pool.query('SELECT * FROM cinemas ORDER BY slug')).rows as { name: string }[];

  it('adds nothing and changes nothing on a second run', async () => {
    await seedCinemas(database.pool);
    await database.pool.query(`UPDATE cinemas SET name = 'Renamed' WHERE slug = 'cva-ha-noi'`);
    const before = await all();
    expect(before).toHaveLength(2);

    await seedCinemas(database.pool);
    expect(await all()).toEqual(before);
  });

  it('skips a cinema whose slug is already used', async () => {
    await insert({ slug: 'cva-sai-gon' });
    await seedCinemas(database.pool);
    expect(await all()).toHaveLength(2);
  });
});
