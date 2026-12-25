import { Injectable } from '@nestjs/common';
import { optionalFilters } from '@prisma/orm-postgres/orm-client';
import type { Page } from '@repo/contracts';
import type { Db, Tx } from '#/database/database.service.js';
import type {
  ListPriceListsParams,
  PriceList,
  PriceListComponents,
  PriceListDetail,
  PriceListFieldChanges,
} from './price-lists.model.js';

const instant = 'pg/timestamptz-date@1';

// Aggregate each collection separately in one snapshot to avoid multiplying child rows.
const detail = (db: Db) =>
  db.raw.sql`p.id, p.cinema_id AS "cinemaId", p.name, p.valid_from AS "validFrom",
    p.valid_to AS "validTo", p.active, p.created_at AS "createdAt", p.updated_at AS "updatedAt",
    (SELECT coalesce(jsonb_agg(jsonb_build_object('priceListId', price_list_id,
        'seatTypeCode', seat_type_code, 'amount', amount) ORDER BY seat_type_code), '[]'::jsonb)
       FROM api.seat_prices WHERE price_list_id = p.id) AS "seatPrices",
    (SELECT coalesce(jsonb_agg(jsonb_build_object('priceListId', price_list_id,
        'dimension', dimension, 'amount', amount) ORDER BY dimension), '[]'::jsonb)
       FROM api.dimension_surcharges WHERE price_list_id = p.id) AS "dimensionSurcharges",
    (SELECT coalesce(jsonb_agg(jsonb_build_object('priceListId', price_list_id,
        'experience', experience, 'amount', amount) ORDER BY experience), '[]'::jsonb)
       FROM api.experience_surcharges WHERE price_list_id = p.id) AS "experienceSurcharges",
    (SELECT coalesce(jsonb_agg(jsonb_build_object('priceListId', price_list_id,
        'weekday', weekday, 'amount', amount) ORDER BY weekday), '[]'::jsonb)
       FROM api.weekday_surcharges WHERE price_list_id = p.id) AS "weekdaySurcharges"`.returnsRow({
    id: 'pg/uuid@1',
    cinemaId: { codecId: 'pg/uuid@1', nullable: true },
    name: 'pg/text@1',
    validFrom: 'pg/date-string@1',
    validTo: { codecId: 'pg/date-string@1', nullable: true },
    active: 'pg/bool@1',
    createdAt: instant,
    updatedAt: instant,
    seatPrices: 'pg/jsonb@1',
    dimensionSurcharges: 'pg/jsonb@1',
    experienceSurcharges: 'pg/jsonb@1',
    weekdaySurcharges: 'pg/jsonb@1',
  });

@Injectable()
export class PriceListsRepository {
  async lockById(tx: Tx, id: string): Promise<PriceList | undefined> {
    return (await tx.orm.api.PriceList.where({ id }).forUpdate().first()) ?? undefined;
  }

  async findDetailById(db: Db, id: string) {
    const columns = detail(db);
    const [row] = await db.query(
      db.raw.sql`SELECT ${columns} FROM api.price_lists p WHERE p.id = ${id}::uuid`
        .returnsRow(columns.returns)
        .build(),
    );
    return row as PriceListDetail | undefined;
  }

  async findEffectiveMany(
    tx: Tx,
    keys: { cinemaId: string; showDate: string; scopeKey: string }[],
  ) {
    const columns = detail(tx);
    const rows = await tx.query(
      tx.raw.sql`SELECT ${columns}, k."scopeKey"
          FROM api.price_lists p
          JOIN jsonb_to_recordset(${JSON.stringify(keys)}::jsonb)
            AS k("cinemaId" uuid, "showDate" date, "scopeKey" text)
            ON (p.cinema_id IS NULL OR p.cinema_id = k."cinemaId")
           AND daterange(p.valid_from, p.valid_to, '[]') @> k."showDate"
         WHERE p.active
         ORDER BY p.cinema_id NULLS LAST`
        .returnsRow({ ...columns.returns, scopeKey: 'pg/text@1' })
        .build(),
    );
    const result = new Map<string, PriceListDetail[]>();
    for (const row of rows as (PriceListDetail & { scopeKey: string })[]) {
      const lists = result.get(row.scopeKey) ?? [];
      lists.push(row);
      result.set(row.scopeKey, lists);
    }
    return result;
  }

  async findEffective(tx: Tx, cinemaId: string, showDate: string) {
    const columns = detail(tx);
    const rows = await tx.query(
      tx.raw.sql`SELECT ${columns}
          FROM api.price_lists p
         WHERE p.active AND (p.cinema_id IS NULL OR p.cinema_id = ${cinemaId}::uuid)
           AND daterange(p.valid_from, p.valid_to, '[]') @> ${showDate}::date
         ORDER BY p.cinema_id NULLS LAST`
        .returnsRow(columns.returns)
        .build(),
    );
    return rows as PriceListDetail[];
  }

  /** Newest ranges first, chain-wide before cinema lists on the same start date. */
  async list(db: Db, query: ListPriceListsParams): Promise<Page<PriceList>> {
    const { page, limit, cinemaId, scope, active, date } = query;
    const filtered = db.orm.api.PriceList.with(optionalFilters({ cinemaId, active }))
      .with((q) => scope === 'chain' && q.where((p) => p.cinemaId.isNull()))
      .with((q) => scope === 'cinema' && q.where((p) => p.cinemaId.isNotNull()))
      .with(
        (q) =>
          date &&
          q.where((p, { fns }) =>
            fns.raw`daterange(${p.validFrom}, ${p.validTo}, '[]') @> ${date}::date`.returns(
              'pg/bool@1',
            ),
          ),
      );
    const items = await filtered
      .orderBy([
        (p) => p.validFrom.desc(),
        (p) => p.cinemaId.asc({ nulls: 'first' }),
        (p) => p.id.asc(),
      ])
      .limit(limit)
      .offset((page - 1) * limit)
      .all();
    const { total } = await filtered.aggregate((a) => ({ total: a.count() }));
    return { items, page, limit, total };
  }

  async create(
    tx: Tx,
    fields: Pick<PriceList, 'cinemaId' | 'name' | 'validFrom' | 'validTo'> & PriceListFieldChanges,
  ): Promise<PriceList> {
    const { cinemaId, name, validFrom, validTo, active = true } = fields;
    return tx.orm.api.PriceList.create({ cinemaId, name, validFrom, validTo, active });
  }

  async update(tx: Tx, id: string, fields: PriceListFieldChanges): Promise<void> {
    await tx.orm.api.PriceList.where({ id }).updateAll((_p, { fns }) => ({
      ...fields,
      updatedAt: fns.raw`now()`.returns(instant),
    }));
  }

  /** Replaces only the groups present in `components`; `[]` clears a group. */
  async replaceComponents(
    tx: Tx,
    priceListId: string,
    components: Partial<PriceListComponents>,
  ): Promise<void> {
    const { SeatPrice, DimensionSurcharge, ExperienceSurcharge, WeekdaySurcharge } = tx.orm.api;
    const { seatPrices, dimensionSurcharges, experienceSurcharges, weekdaySurcharges } = components;
    if (seatPrices) {
      await SeatPrice.where({ priceListId }).deleteAll();
      if (seatPrices.length)
        await SeatPrice.createAll(
          seatPrices.map(({ seatTypeCode, amount }) => ({ priceListId, seatTypeCode, amount })),
        );
    }
    if (dimensionSurcharges) {
      await DimensionSurcharge.where({ priceListId }).deleteAll();
      if (dimensionSurcharges.length)
        await DimensionSurcharge.createAll(
          dimensionSurcharges.map(({ dimension, amount }) => ({ priceListId, dimension, amount })),
        );
    }
    if (experienceSurcharges) {
      await ExperienceSurcharge.where({ priceListId }).deleteAll();
      if (experienceSurcharges.length)
        await ExperienceSurcharge.createAll(
          experienceSurcharges.map(({ experience, amount }) => ({
            priceListId,
            experience,
            amount,
          })),
        );
    }
    if (weekdaySurcharges) {
      await WeekdaySurcharge.where({ priceListId }).deleteAll();
      if (weekdaySurcharges.length)
        await WeekdaySurcharge.createAll(
          weekdaySurcharges.map(({ weekday, amount }) => ({ priceListId, weekday, amount })),
        );
    }
  }

  /** Child rows go with it through ON DELETE CASCADE. */
  async delete(tx: Tx, id: string): Promise<void> {
    await tx.orm.api.PriceList.where({ id }).deleteAll();
  }
}
