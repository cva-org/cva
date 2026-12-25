import { Injectable } from '@nestjs/common';
import { optionalFilters, or } from '@prisma/orm-postgres/orm-client';
import { param } from '@prisma/orm-postgres/runtime';
import type { ConcessionType, Page } from '@repo/contracts';
import { LOCK_MODES, type LockMode } from '#/common/lock-mode.js';
import type { Db, Tx } from '#/database/database.service.js';
import type {
  ListPublicCinemaConcessionsParams,
  PublicCinemaConcession,
} from '#/modules/cinemas/ports/catalog-concessions.js';
import {
  CONCESSION_EDITABLE_FIELDS,
  type CinemaConcession,
  type CinemaConcessionOffering,
  type Concession,
  type ConcessionChanges,
  type ConcessionSortField,
  type ConcessionStatus,
  type ListCinemaConcessionsParams,
  type ListConcessionsParams,
  type NewConcession,
  type UpsertCinemaConcessionInput,
} from './concessions.model.js';

type SortColumns = Parameters<
  Extract<Parameters<Db['orm']['api']['Concession']['orderBy']>[0], (...args: never[]) => unknown>
>[0];

@Injectable()
export class ConcessionsRepository {
  async findById(db: Db, id: string): Promise<Concession | undefined> {
    const row = await db.orm.api.Concession.where({ id }).first();
    return row ? toConcession(row) : undefined;
  }

  async lockById(
    tx: Tx,
    id: string,
    mode: LockMode = LOCK_MODES.UPDATE,
  ): Promise<Concession | undefined> {
    const query = tx.orm.api.Concession.where({ id });
    const row = await (mode === LOCK_MODES.SHARE ? query.forShare() : query.forUpdate()).first();
    return row ? toConcession(row) : undefined;
  }

  /** Public items of a cinema: active concessions with an active offering. */
  async listAvailableByCinema(
    db: Db,
    cinemaId: string,
    { type, page, limit }: ListPublicCinemaConcessionsParams,
  ): Promise<Page<PublicCinemaConcession>> {
    let filtered = joined(db).where((f, fns) =>
      fns.and(
        fns.eq(f.cinema_concessions.cinema_id, cinemaId),
        fns.eq(f.cinema_concessions.active, true),
        fns.eq(f.concessions.status, 'active'),
      ),
    );
    if (type) filtered = filtered.where((f, fns) => fns.eq(f.concessions.type, type));

    const [rows, [count]] = await Promise.all([
      db.query(
        filtered
          .orderBy((f) => f.concessions.code)
          .orderBy((f) => f.concessions.id)
          .limit(limit)
          .offset((page - 1) * limit)
          .build(),
      ),
      db.query(countOf(db, cinemaId, { type, availableOnly: true })),
    ]);
    const items = rows.map((row) => ({
      id: row.concessionId,
      type: row.type as ConcessionType,
      code: row.code,
      name: row.name,
      description: row.description,
      imageUrl: row.imageUrl,
      effectivePrice: row.priceOverride ?? row.catalogPrice,
    }));
    return { items, page, limit, total: count?.total ?? 0 };
  }

  async listOfferingsByCinema(
    db: Db,
    cinemaId: string,
    { page, limit }: ListCinemaConcessionsParams,
  ): Promise<Page<CinemaConcessionOffering>> {
    const [rows, [count]] = await Promise.all([
      db.query(
        joined(db)
          .where((f, fns) => fns.eq(f.cinema_concessions.cinema_id, cinemaId))
          .orderBy((f) => f.concessions.code)
          .orderBy((f) => f.concessions.id)
          .limit(limit)
          .offset((page - 1) * limit)
          .build(),
      ),
      db.query(countOf(db, cinemaId)),
    ]);
    return { items: rows.map(toOffering), page, limit, total: count?.total ?? 0 };
  }

  async findOffering(
    db: Db,
    cinemaId: string,
    concessionId: string,
  ): Promise<CinemaConcessionOffering | undefined> {
    const [row] = await db.query(
      joined(db)
        .where((f, fns) =>
          fns.and(
            fns.eq(f.cinema_concessions.cinema_id, cinemaId),
            fns.eq(f.cinema_concessions.concession_id, concessionId),
          ),
        )
        .limit(1)
        .build(),
    );
    return row ? toOffering(row) : undefined;
  }

  async lockOffering(
    tx: Tx,
    cinemaId: string,
    concessionId: string,
  ): Promise<CinemaConcession | undefined> {
    const row = await tx.orm.api.CinemaConcession.where({ cinemaId, concessionId })
      .forUpdate()
      .first();
    return row ?? undefined;
  }

  /** The caller holds the cinema row, so no other PUT can insert the same offering in between. */
  async upsertOffering(
    tx: Tx,
    cinemaId: string,
    concessionId: string,
    { active, priceOverride }: UpsertCinemaConcessionInput,
  ): Promise<CinemaConcession> {
    const [row] = await tx.query(
      tx.raw.sql`
        INSERT INTO api.cinema_concessions (cinema_id, concession_id, active, price_override)
        VALUES (${cinemaId}::uuid, ${concessionId}::uuid, ${active}, ${param(priceOverride, { codecId: 'pg/int4@1' })})
        ON CONFLICT (cinema_id, concession_id) DO UPDATE
        SET active = EXCLUDED.active, price_override = EXCLUDED.price_override, updated_at = now()
        RETURNING cinema_id AS "cinemaId", concession_id AS "concessionId", active,
          price_override AS "priceOverride", created_at AS "createdAt", updated_at AS "updatedAt"
      `
        .returnsRow({
          cinemaId: 'pg/uuid@1',
          concessionId: 'pg/uuid@1',
          active: 'pg/bool@1',
          priceOverride: { codecId: 'pg/int4@1', nullable: true },
          createdAt: 'pg/timestamptz-date@1',
          updatedAt: 'pg/timestamptz-date@1',
        })
        .build(),
    );
    if (!row) throw new Error('Upsert returned no offering');
    return row;
  }

  async deleteOffering(tx: Tx, cinemaId: string, concessionId: string): Promise<void> {
    await tx.orm.api.CinemaConcession.where({ cinemaId, concessionId }).deleteAndCount();
  }

  async list(db: Db, query: ListConcessionsParams): Promise<Page<Concession>> {
    const { q, type, status, sort, page, limit } = query;
    const pattern = q ? `%${escapeLike(q)}%` : undefined;
    const filtered = db.orm.api.Concession.with(optionalFilters({ type, status })).with(
      (concessions) =>
        pattern !== undefined &&
        concessions.where((c) => or(c.code.ilike(pattern), c.name.ilike(pattern))),
    );

    const [rows, { total }] = await Promise.all([
      filtered
        // `id` last keeps paging stable across ties.
        .orderBy([
          ...sort.map((value) => {
            const [field, order] = value.split(':') as [ConcessionSortField, 'asc' | 'desc'];
            return (c: SortColumns) => c[field][order]();
          }),
          (c) => c.id.asc(),
        ])
        .limit(limit)
        .offset((page - 1) * limit)
        .all(),
      filtered.aggregate((a) => ({ total: a.count() })),
    ]);
    return { items: rows.map(toConcession), page, limit, total };
  }

  async create(tx: Tx, concession: NewConcession): Promise<Concession> {
    return toConcession(
      await tx.orm.api.Concession.create({
        ...editable(concession),
        status: concession.status ?? 'active',
      }),
    );
  }

  async update(tx: Tx, id: string, changes: ConcessionChanges): Promise<Concession> {
    const row = await tx.orm.api.Concession.where({ id }).updateFirst((_c, { fns }) => ({
      ...editable(changes),
      ...(changes.status === undefined ? {} : { status: changes.status }),
      updatedAt: fns.raw`now()`.returns('pg/timestamptz-date@1'),
    }));
    if (!row) throw new Error(`Concession ${id} disappeared while locked`);
    return toConcession(row);
  }

  async delete(tx: Tx, id: string): Promise<void> {
    await tx.orm.api.Concession.where({ id }).deleteAndCount();
  }
}

function joined(db: Db) {
  return db.sql.api.cinema_concessions
    .innerJoin(db.sql.api.concessions, (f, fns) =>
      fns.eq(f.concessions.id, f.cinema_concessions.concession_id),
    )
    .select((f) => ({
      cinemaId: f.cinema_concessions.cinema_id,
      concessionId: f.cinema_concessions.concession_id,
      active: f.cinema_concessions.active,
      priceOverride: f.cinema_concessions.price_override,
      createdAt: f.cinema_concessions.created_at,
      updatedAt: f.cinema_concessions.updated_at,
      code: f.concessions.code,
      name: f.concessions.name,
      type: f.concessions.type,
      description: f.concessions.description,
      imageUrl: f.concessions.image_url,
      catalogPrice: f.concessions.price,
      concessionStatus: f.concessions.status,
    }));
}

function countOf(
  db: Db,
  cinemaId: string,
  { type, availableOnly = false }: { type?: ConcessionType; availableOnly?: boolean } = {},
) {
  let query = db.sql.api.cinema_concessions
    .innerJoin(db.sql.api.concessions, (f, fns) =>
      fns.eq(f.concessions.id, f.cinema_concessions.concession_id),
    )
    .select((_f, fns) => ({ total: fns.count() }))
    .where((f, fns) => fns.eq(f.cinema_concessions.cinema_id, cinemaId));
  if (availableOnly)
    query = query.where((f, fns) =>
      fns.and(fns.eq(f.cinema_concessions.active, true), fns.eq(f.concessions.status, 'active')),
    );
  if (type) query = query.where((f, fns) => fns.eq(f.concessions.type, type));
  return query.build();
}

type OfferingRow = Omit<CinemaConcessionOffering, 'type' | 'concessionStatus' | 'effectivePrice'> &
  Record<'type' | 'concessionStatus', string>;

function toOffering(row: OfferingRow): CinemaConcessionOffering {
  return {
    ...row,
    type: row.type as ConcessionType,
    concessionStatus: row.concessionStatus as ConcessionStatus,
    effectivePrice: row.priceOverride ?? row.catalogPrice,
  };
}

function toConcession(
  row: Omit<Concession, 'type' | 'status'> & Record<'type' | 'status', string>,
): Concession {
  return row as Concession;
}

/** The only catalog fields a request can write directly; undefined ones are left out. */
function editable<T extends ConcessionChanges>(fields: T): T {
  return Object.fromEntries(
    CONCESSION_EDITABLE_FIELDS.filter((field) => fields[field] !== undefined).map((field) => [
      field,
      fields[field],
    ]),
  ) as T;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
