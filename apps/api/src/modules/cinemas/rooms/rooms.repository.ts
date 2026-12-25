import { Inject, Injectable } from '@nestjs/common';
import { param } from '@prisma/orm-postgres/runtime';
import type { Experience, Page } from '@repo/contracts';
import { LOCK_MODES, type LockMode } from '#/common/lock-mode.js';
import { toOffset, toOrderBy } from '#/common/requests/index.js';
import { Database, type Tx } from '#/database/database.service.js';
import { containsPattern, type DbSource, TIMESTAMP } from '../cinemas.sql.js';
import type {
  ListRoomsParams,
  NewRoom,
  Room,
  RoomChanges,
  RoomSortField,
  RoomStatus,
} from './rooms.model.js';

const COLUMNS = [
  'id',
  'cinema_id',
  'code',
  'name',
  'experiences',
  'supports_3d',
  'status',
  'created_at',
  'updated_at',
] as const;

const SORT_COLUMNS = {
  createdAt: 'created_at',
  code: 'code',
  name: 'name',
} as const satisfies Record<RoomSortField, string>;

type RoomRow = {
  id: string;
  cinema_id: string;
  code: string;
  name: string;
  experiences: readonly string[];
  supports_3d: boolean;
  status: string;
  created_at: Date;
  updated_at: Date;
};

@Injectable()
export class RoomsRepository {
  constructor(@Inject(Database) private readonly source: DbSource) {}

  with(tx: Tx): RoomsRepository {
    return new RoomsRepository({ client: tx });
  }

  private get db() {
    return this.source.client;
  }

  private byId(id: string) {
    return this.db.sql.api.rooms
      .select(...COLUMNS)
      .where((f, fns) => fns.eq(f.id, id))
      .limit(1);
  }

  async findById(id: string): Promise<Room | undefined> {
    const [row] = await this.db.query(this.byId(id).build());
    return row && toRoom(row);
  }

  /** Call through `with(tx)`: the lock lasts until the transaction ends. */
  async lockById(id: string, mode: LockMode = LOCK_MODES.UPDATE): Promise<Room | undefined> {
    const query = this.byId(id);
    const locked = mode === LOCK_MODES.SHARE ? query.forShare() : query.forUpdate();
    const [row] = await this.db.query(locked.build());
    return row && toRoom(row);
  }

  async listByCinema(query: ListRoomsParams): Promise<Page<Room>> {
    const { limit, offset } = toOffset(query);
    const { cinemaId, q, status, experience, supports3D } = query;
    let rows = this.db.sql.api.rooms
      .select(...COLUMNS)
      .where((f, fns) => fns.eq(f.cinema_id, cinemaId));
    let count = this.db.sql.api.rooms
      .select('total', (_f, fns) => fns.count())
      .where((f, fns) => fns.eq(f.cinema_id, cinemaId));
    const filter = (where: Parameters<typeof rows.where>[0]) => {
      rows = rows.where(where);
      count = count.where(where);
    };
    if (q) {
      const pattern = containsPattern(q);
      filter((f, fns) => fns.or(fns.ilike(f.code, pattern), fns.ilike(f.name, pattern)));
    }
    if (status) filter((f, fns) => fns.eq(f.status, status));
    if (experience)
      filter((f, fns) => fns.raw`${experience} = ANY(${f.experiences})`.returns('pg/bool@1'));
    if (supports3D !== undefined) filter((f, fns) => fns.eq(f.supports_3d, supports3D));
    for (const { column, order } of toOrderBy(query.sort, SORT_COLUMNS))
      rows = rows.orderBy(column, { direction: order });

    const [items, [total]] = await Promise.all([
      // `id` last keeps paging stable across ties.
      this.db.query(rows.orderBy('id', { direction: 'asc' }).limit(limit).offset(offset).build()),
      this.db.query(count.build()),
    ]);
    return {
      items: items.map(toRoom),
      page: query.page,
      limit: query.limit,
      total: total?.total ?? 0,
    };
  }

  /** Always creates a draft room. */
  async create(cinemaId: string, room: NewRoom): Promise<Room> {
    const [row] = await this.db.query(
      this.db.sql.api.rooms
        .insert([
          {
            cinema_id: cinemaId,
            code: room.code,
            name: room.name,
            experiences: room.experiences,
            supports_3d: room.supports3D,
            status: 'draft',
          },
        ])
        .returning(...COLUMNS)
        .build(),
    );
    return toRoom(row!);
  }

  async update(id: string, changes: RoomChanges): Promise<Room> {
    const { code, name, experiences, supports3D, status } = changes;
    const [row] = await this.db.query(
      this.db.sql.api.rooms
        .update((_f, fns) => ({
          ...(code !== undefined && { code: fns.raw`${code}`.returns('pg/text@1') }),
          ...(name !== undefined && { name: fns.raw`${name}`.returns('pg/text@1') }),
          ...(experiences !== undefined && {
            experiences: fns.raw`string_to_array(${experiences.join(',')}, ',')`.returns({
              codecId: 'pg/text@1',
              many: { elementNullable: false },
            }),
          }),
          ...(supports3D !== undefined && {
            supports_3d: fns.raw`${param(supports3D, { codecId: 'pg/bool@1' })}`.returns(
              'pg/bool@1',
            ),
          }),
          ...(status !== undefined && { status: fns.raw`${status}`.returns('pg/text@1') }),
          updated_at: fns.raw`now()`.returns(TIMESTAMP),
        }))
        .where((f, fns) => fns.eq(f.id, id))
        .returning(...COLUMNS)
        .build(),
    );
    return toRoom(row!);
  }

  async delete(id: string): Promise<void> {
    await this.db.execute(
      this.db.sql.api.rooms
        .delete()
        .where((f, fns) => fns.eq(f.id, id))
        .build(),
    );
  }
}

function toRoom(row: RoomRow): Room {
  return {
    id: row.id,
    cinemaId: row.cinema_id,
    code: row.code,
    name: row.name,
    experiences: [...row.experiences] as Experience[],
    supports3D: row.supports_3d,
    status: row.status as RoomStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
