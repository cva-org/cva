import { Inject, Injectable } from '@nestjs/common';
import type { Page } from '@repo/contracts';
import { LOCK_MODES, type LockMode } from '#/common/lock-mode.js';
import { toOffset, toOrderBy } from '#/common/requests/index.js';
import { Database, type Tx } from '#/database/database.service.js';
import type {
  Cinema,
  CinemaChanges,
  CinemaSortField,
  CinemaStatus,
  ListCinemasParams,
  NewCinema,
} from './cinemas.model.js';
import { containsPattern, type DbSource, TIMESTAMP } from './cinemas.sql.js';

const COLUMNS = [
  'id',
  'name',
  'slug',
  'street_address',
  'ward',
  'province',
  'phone',
  'status',
  'created_at',
  'updated_at',
] as const;

const SORT_COLUMNS = {
  createdAt: 'created_at',
  name: 'name',
  province: 'province',
} as const satisfies Record<CinemaSortField, string>;

type CinemaRow = {
  id: string;
  name: string;
  slug: string;
  street_address: string;
  ward: string;
  province: string;
  phone: string | null;
  status: string;
  created_at: Date;
  updated_at: Date;
};

@Injectable()
export class CinemasRepository {
  constructor(@Inject(Database) private readonly source: DbSource) {}

  with(tx: Tx): CinemasRepository {
    return new CinemasRepository({ client: tx });
  }

  private get db() {
    return this.source.client;
  }

  private byId(id: string) {
    return this.db.sql.api.cinemas
      .select(...COLUMNS)
      .where((f, fns) => fns.eq(f.id, id))
      .limit(1);
  }

  async findById(id: string): Promise<Cinema | undefined> {
    const [row] = await this.db.query(this.byId(id).build());
    return row && toCinema(row);
  }

  /** Call through `with(tx)`: the lock lasts until the transaction ends. */
  async lockById(id: string, mode: LockMode = LOCK_MODES.UPDATE): Promise<Cinema | undefined> {
    const query = this.byId(id);
    const locked = mode === LOCK_MODES.SHARE ? query.forShare() : query.forUpdate();
    const [row] = await this.db.query(locked.build());
    return row && toCinema(row);
  }

  async list(query: ListCinemasParams): Promise<Page<Cinema>> {
    const { limit, offset } = toOffset(query);
    let rows = this.db.sql.api.cinemas.select(...COLUMNS);
    let count = this.db.sql.api.cinemas.select('total', (_f, fns) => fns.count());
    const filter = (where: Parameters<typeof rows.where>[0]) => {
      rows = rows.where(where);
      count = count.where(where);
    };
    const { cinemaId, q, status, province } = query;
    if (cinemaId) filter((f, fns) => fns.eq(f.id, cinemaId));
    if (q) {
      const pattern = containsPattern(q);
      filter((f, fns) =>
        fns.or(
          fns.ilike(f.name, pattern),
          fns.ilike(f.slug, pattern),
          fns.ilike(f.street_address, pattern),
          fns.ilike(f.ward, pattern),
          fns.ilike(f.province, pattern),
        ),
      );
    }
    if (status) filter((f, fns) => fns.eq(f.status, status));
    if (province) filter((f, fns) => fns.eq(f.province, province));
    for (const { column, order } of toOrderBy(query.sort, SORT_COLUMNS))
      rows = rows.orderBy(column, { direction: order });

    const [items, [total]] = await Promise.all([
      // `id` last keeps paging stable across ties.
      this.db.query(rows.orderBy('id', { direction: 'asc' }).limit(limit).offset(offset).build()),
      this.db.query(count.build()),
    ]);
    return {
      items: items.map(toCinema),
      page: query.page,
      limit: query.limit,
      total: total?.total ?? 0,
    };
  }

  /** Always creates a draft cinema. */
  async create(cinema: NewCinema): Promise<Cinema> {
    const [row] = await this.db.query(
      this.db.sql.api.cinemas
        .insert([
          {
            name: cinema.name,
            slug: cinema.slug,
            street_address: cinema.streetAddress,
            ward: cinema.ward,
            province: cinema.province,
            phone: cinema.phone ?? null,
            status: 'draft',
          },
        ])
        .returning(...COLUMNS)
        .build(),
    );
    return toCinema(row!);
  }

  async update(id: string, changes: CinemaChanges): Promise<Cinema> {
    const { name, slug, streetAddress, ward, province, phone, status } = changes;
    const [row] = await this.db.query(
      this.db.sql.api.cinemas
        .update((_f, fns) => ({
          ...(name !== undefined && { name: fns.raw`${name}`.returns('pg/text@1') }),
          ...(slug !== undefined && { slug: fns.raw`${slug}`.returns('pg/text@1') }),
          ...(streetAddress !== undefined && {
            street_address: fns.raw`${streetAddress}`.returns('pg/text@1'),
          }),
          ...(ward !== undefined && { ward: fns.raw`${ward}`.returns('pg/text@1') }),
          ...(province !== undefined && { province: fns.raw`${province}`.returns('pg/text@1') }),
          ...(phone !== undefined && {
            phone: (phone === null ? fns.raw`NULL::text` : fns.raw`${phone}`).returns('pg/text@1'),
          }),
          ...(status !== undefined && { status: fns.raw`${status}`.returns('pg/text@1') }),
          updated_at: fns.raw`now()`.returns(TIMESTAMP),
        }))
        .where((f, fns) => fns.eq(f.id, id))
        .returning(...COLUMNS)
        .build(),
    );
    return toCinema(row!);
  }

  async delete(id: string): Promise<void> {
    await this.db.execute(
      this.db.sql.api.cinemas
        .delete()
        .where((f, fns) => fns.eq(f.id, id))
        .build(),
    );
  }
}

function toCinema(row: CinemaRow): Cinema {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    streetAddress: row.street_address,
    ward: row.ward,
    province: row.province,
    phone: row.phone,
    status: row.status as CinemaStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
