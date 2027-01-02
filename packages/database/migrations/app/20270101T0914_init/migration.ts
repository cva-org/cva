#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/e8e5941e8eaf274e31f136ea08da1227a7c9e430e3333c7809b842e8886e73c4/contract';
import endContract from '../../snapshots/e8e5941e8eaf274e31f136ea08da1227a7c9e430e3333c7809b842e8886e73c4/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'api' }),
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'api',
        table: 'cinemas',
        columns: [
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('province', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('street_address', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('ward', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'cinemas_pkey' }),
          checkExpression('cinemas_name_check', sql`(btrim(name) <> ''::text)`),
          checkExpression('cinemas_province_check', sql`(btrim(province) <> ''::text)`),
          checkExpression('cinemas_slug_check', sql`(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)`),
          checkExpression(
            'cinemas_status_check',
            sql`(status = ANY (ARRAY['draft'::text, 'active'::text, 'inactive'::text, 'closed'::text]))`,
          ),
          checkExpression('cinemas_street_address_check', sql`(btrim(street_address) <> ''::text)`),
          checkExpression('cinemas_ward_check', sql`(btrim(ward) <> ''::text)`),
        ],
      }),
      this.addUnique({
        schema: 'api',
        table: 'cinemas',
        constraint: 'cinemas_slug_key',
        columns: ['slug'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
