import { Inject, Injectable } from '@nestjs/common';
import type { Page } from '@repo/contracts';
import { toOffset, toOrderBy } from '#/common/requests/index.js';
import { Database, type Tx } from '#/database/database.service.js';
import { containsPattern, type DbSource, TIMESTAMP } from '../cinemas.sql.js';
import type {
  ListSeatTypesParams,
  NewSeatType,
  SeatType,
  SeatTypeChanges,
  SeatTypeSortField,
} from './seat-types.model.js';

const COLUMNS = ['code', 'name', 'width', 'max_occupancy', 'created_at', 'updated_at'] as const;

const SORT_COLUMNS = {
  code: 'code',
  name: 'name',
  width: 'width',
  maxOccupancy: 'max_occupancy',
  createdAt: 'created_at',
} as const satisfies Record<SeatTypeSortField, string>;

type SeatTypeRow = {
  code: string;
  name: string;
  width: number;
  max_occupancy: number;
  created_at: Date;
  updated_at: Date;
};

@Injectable()
export class SeatTypesRepository {
  constructor(@Inject(Database) private readonly source: DbSource) {}

  with(tx: Tx): SeatTypesRepository {
    return new SeatTypesRepository({ client: tx });
  }

  private get db() {
    return this.source.client;
  }

  /** Acquires FOR UPDATE so concurrent layout saves (`lockWidths` FOR SHARE) serialize cleanly. */
  async lockByCode(code: string): Promise<SeatType | undefined> {
    const [row] = await this.db.query(
      this.db.sql.api.seat_types
        .select(...COLUMNS)
        .where((f, fns) => fns.eq(f.code, code))
        .limit(1)
        .forUpdate()
        .build(),
    );
    return row && toSeatType(row);
  }

  async lockWidths(codes: readonly string[]): Promise<Map<string, number>> {
    if (!codes.length) return new Map();
    const rows = await this.db.query(
      this.db.sql.api.seat_types
        .select('code', 'width')
        .where((f, fns) => fns.in(f.code, [...new Set(codes)]))
        .orderBy('code', { direction: 'asc' })
        .forShare()
        .build(),
    );
    return new Map(rows.map((row) => [row.code, row.width]));
  }

  /** Checks whether any seat in any room layout (draft, published, or retired) uses this code. */
  async hasSeats(code: string): Promise<boolean> {
    const rows = await this.db.query(
      this.db.sql.api.seats
        .select('id')
        .where((f, fns) => fns.eq(f.seat_type_code, code))
        .limit(1)
        .build(),
    );
    return rows.length > 0;
  }

  async list(query: ListSeatTypesParams): Promise<Page<SeatType>> {
    const { limit, offset } = toOffset(query);
    const { q, width, maxOccupancy } = query;
    let rows = this.db.sql.api.seat_types.select(...COLUMNS);
    let count = this.db.sql.api.seat_types.select('total', (_f, fns) => fns.count());
    const filter = (where: Parameters<typeof rows.where>[0]) => {
      rows = rows.where(where);
      count = count.where(where);
    };
    if (q) {
      const pattern = containsPattern(q);
      filter((f, fns) => fns.or(fns.ilike(f.code, pattern), fns.ilike(f.name, pattern)));
    }
    if (width !== undefined) filter((f, fns) => fns.eq(f.width, width));
    if (maxOccupancy !== undefined) filter((f, fns) => fns.eq(f.max_occupancy, maxOccupancy));
    for (const { column, order } of toOrderBy(query.sort, SORT_COLUMNS))
      rows = rows.orderBy(column, { direction: order });

    const [items, [total]] = await Promise.all([
      this.db.query(rows.orderBy('code', { direction: 'asc' }).limit(limit).offset(offset).build()),
      this.db.query(count.build()),
    ]);
    return {
      items: items.map(toSeatType),
      page: query.page,
      limit: query.limit,
      total: total?.total ?? 0,
    };
  }

  async create(input: NewSeatType): Promise<SeatType> {
    const [row] = await this.db.query(
      this.db.sql.api.seat_types
        .insert([
          {
            code: input.code,
            name: input.name,
            width: input.width,
            max_occupancy: input.maxOccupancy,
          },
        ])
        .returning(...COLUMNS)
        .build(),
    );
    return toSeatType(row!);
  }

  async update(code: string, changes: SeatTypeChanges): Promise<SeatType> {
    const { name, width, maxOccupancy } = changes;
    const [row] = await this.db.query(
      this.db.sql.api.seat_types
        .update((_f, fns) => ({
          ...(name !== undefined && { name: fns.raw`${name}`.returns('pg/text@1') }),
          ...(width !== undefined && {
            width: fns.raw`${width}::smallint`.returns('pg/int2@1'),
          }),
          ...(maxOccupancy !== undefined && {
            max_occupancy: fns.raw`${maxOccupancy}::smallint`.returns('pg/int2@1'),
          }),
          updated_at: fns.raw`now()`.returns(TIMESTAMP),
        }))
        .where((f, fns) => fns.eq(f.code, code))
        .returning(...COLUMNS)
        .build(),
    );
    return toSeatType(row!);
  }

  async delete(code: string): Promise<void> {
    await this.db.execute(
      this.db.sql.api.seat_types
        .delete()
        .where((f, fns) => fns.eq(f.code, code))
        .build(),
    );
  }
}

function toSeatType(row: SeatTypeRow): SeatType {
  return {
    code: row.code,
    name: row.name,
    width: row.width,
    maxOccupancy: row.max_occupancy,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
