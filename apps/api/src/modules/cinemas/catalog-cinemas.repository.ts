import { Inject, Injectable } from '@nestjs/common';
import type { Experience, Page } from '@repo/contracts';
import { toOffset, toOrderBy } from '#/common/requests/index.js';
import { Database } from '#/database/database.service.js';
import type {
  CatalogCinema,
  CatalogCinemaRoom,
  CatalogCinemaSortField,
  ListCatalogCinemasParams,
} from './catalog-cinemas.model.js';
import { containsPattern, type DbSource } from './cinemas.sql.js';

const COLUMNS = ['id', 'name', 'slug', 'street_address', 'ward', 'province', 'phone'] as const;

const SORT_COLUMNS = {
  name: 'name',
  province: 'province',
} as const satisfies Record<CatalogCinemaSortField, string>;

/** Reads only active cinemas and active auditorium summaries; operational fields stay private. */
@Injectable()
export class CatalogCinemasRepository {
  constructor(@Inject(Database) private readonly source: DbSource) {}

  private get db() {
    return this.source.client;
  }

  private visible() {
    return this.db.sql.api.cinemas.select(...COLUMNS).where((f, fns) => fns.eq(f.status, 'active'));
  }

  async list(query: ListCatalogCinemasParams): Promise<Page<CatalogCinema>> {
    const { limit, offset } = toOffset(query);
    let rows = this.visible();
    let count = this.db.sql.api.cinemas
      .select('total', (_f, fns) => fns.count())
      .where((f, fns) => fns.eq(f.status, 'active'));
    const filter = (where: Parameters<typeof rows.where>[0]) => {
      rows = rows.where(where);
      count = count.where(where);
    };
    const { province, q } = query;
    if (province) filter((f, fns) => fns.eq(f.province, province));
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
    for (const { column, order } of toOrderBy(query.sort, SORT_COLUMNS))
      rows = rows.orderBy(column, { direction: order });

    const [items, [total]] = await Promise.all([
      // `id` last keeps paging stable across ties.
      this.db.query(rows.orderBy('id', { direction: 'asc' }).limit(limit).offset(offset).build()),
      this.db.query(count.build()),
    ]);
    return {
      items: items.map(toCatalogCinema),
      page: query.page,
      limit: query.limit,
      total: total?.total ?? 0,
    };
  }

  async findBySlug(slug: string): Promise<CatalogCinema | undefined> {
    const [row] = await this.db.query(
      this.visible()
        .where((f, fns) => fns.eq(f.slug, slug))
        .limit(1)
        .build(),
    );
    return row && toCatalogCinema(row);
  }

  /** Active auditoriums only, without internal room codes or full seat layouts. */
  async activeRooms(cinemaId: string): Promise<CatalogCinemaRoom[]> {
    const rows = await this.db.query(
      this.db.sql.api.rooms
        .select('id', 'name', 'experiences', 'supports_3d')
        .where((f, fns) => fns.and(fns.eq(f.cinema_id, cinemaId), fns.eq(f.status, 'active')))
        .orderBy('name', { direction: 'asc' })
        .orderBy('id', { direction: 'asc' })
        .build(),
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      experiences: [...row.experiences] as Experience[],
      supports3D: row.supports_3d,
    }));
  }
}

function toCatalogCinema(row: {
  id: string;
  name: string;
  slug: string;
  street_address: string;
  ward: string;
  province: string;
  phone: string | null;
}): CatalogCinema {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    streetAddress: row.street_address,
    ward: row.ward,
    province: row.province,
    phone: row.phone,
  };
}
