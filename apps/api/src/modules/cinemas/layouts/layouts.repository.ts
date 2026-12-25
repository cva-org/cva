import { Inject, Injectable } from '@nestjs/common';
import type { Page, SeatStatus } from '@repo/contracts';
import { toOffset } from '#/common/requests/index.js';
import { Database, type Tx } from '#/database/database.service.js';
import { type DbSource, TIMESTAMP } from '../cinemas.sql.js';
import type {
  DraftInput,
  LabelledSeat,
  Layout,
  LayoutSeat,
  LayoutStatus,
  LayoutSummary,
  ListLayoutsParams,
  PublishedLayout,
  RoomLayout,
} from './layouts.model.js';

const COLUMNS = [
  'id',
  'room_id',
  'version',
  'grid_rows',
  'grid_cols',
  'status',
  'published_at',
  'created_at',
  'updated_at',
] as const;

type LayoutRow = {
  id: string;
  room_id: string;
  version: number;
  grid_rows: number;
  grid_cols: number;
  status: string;
  published_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

@Injectable()
export class LayoutsRepository {
  constructor(@Inject(Database) private readonly source: DbSource) {}

  with(tx: Tx): LayoutsRepository {
    return new LayoutsRepository({ client: tx });
  }

  private get db() {
    return this.source.client;
  }

  async findPublishedByRoomIds(roomIds: readonly string[]): Promise<Map<string, PublishedLayout>> {
    if (!roomIds.length) return new Map();
    const rows = await this.db.query(
      this.summaries()
        .where((f, fns) =>
          fns.and(
            fns.eq(f.room_layouts.status, 'published'),
            fns.in(f.room_layouts.room_id, [...roomIds]),
          ),
        )
        .groupBy((f) => f.room_layouts.id)
        .build(),
    );
    return new Map(
      rows.map(({ id, room_id, version, seat_count, capacity }) => [
        room_id,
        { layoutId: id, version, seatCount: seat_count, capacity },
      ]),
    );
  }

  /** The newest layout of the room with this status. */
  async find(roomId: string, status: LayoutStatus): Promise<RoomLayout | undefined> {
    const [row] = await this.db.query(
      this.db.sql.api.room_layouts
        .select(...COLUMNS)
        .where((f, fns) => fns.and(fns.eq(f.room_id, roomId), fns.eq(f.status, status)))
        .orderBy('version', { direction: 'desc' })
        .limit(1)
        .build(),
    );
    return row && toLayout(row);
  }

  async listSummaries(roomId: string, offset: number, limit: number): Promise<LayoutSummary[]> {
    const rows = await this.db.query(
      this.summaries()
        .where((f, fns) => fns.eq(f.room_layouts.room_id, roomId))
        .groupBy((f) => f.room_layouts.id)
        .orderBy((f) => f.room_layouts.version, { direction: 'desc' })
        .orderBy((f) => f.room_layouts.id, { direction: 'asc' })
        .offset(offset)
        .limit(limit)
        .build(),
    );
    return rows.map((row) => ({
      ...toLayout(row),
      seatCount: row.seat_count,
      capacity: row.capacity,
    }));
  }

  async listPage(params: ListLayoutsParams): Promise<Page<LayoutSummary>> {
    const { limit, offset } = toOffset(params);
    const items = await this.listSummaries(params.roomId, offset, limit);
    const [count] = await this.db.query(
      this.db.sql.api.room_layouts
        .select('total', (_f, fns) => fns.count())
        .where((f, fns) => fns.eq(f.room_id, params.roomId))
        .build(),
    );
    return { items, page: params.page, limit: params.limit, total: count?.total ?? 0 };
  }

  async findHeaderById(id: string): Promise<RoomLayout | undefined> {
    const [row] = await this.db.query(
      this.db.sql.api.room_layouts
        .select(...COLUMNS)
        .where((f, fns) => fns.eq(f.id, id))
        .limit(1)
        .build(),
    );
    return row && toLayout(row);
  }

  async findLayoutById(id: string): Promise<Layout | undefined> {
    const header = await this.findHeaderById(id);
    return header && this.detail(header);
  }

  /** Layout columns with the count and capacity of active seats; the caller filters and groups. */
  private summaries() {
    const { room_layouts, seats, seat_types } = this.db.sql.api;
    return room_layouts
      .outerLeftJoin(seats, (f, fns) => fns.eq(f.seats.layout_id, f.room_layouts.id))
      .outerLeftJoin(seat_types, (f, fns) => fns.eq(f.seat_types.code, f.seats.seat_type_code))
      .select((f, fns) => ({
        id: f.room_layouts.id,
        room_id: f.room_layouts.room_id,
        version: f.room_layouts.version,
        grid_rows: f.room_layouts.grid_rows,
        grid_cols: f.room_layouts.grid_cols,
        status: f.room_layouts.status,
        published_at: f.room_layouts.published_at,
        created_at: f.room_layouts.created_at,
        updated_at: f.room_layouts.updated_at,
        seat_count: fns.raw`(count(*) FILTER (WHERE ${f.seats.status} = 'active'))::int`.returns(
          'pg/int4@1',
        ),
        capacity:
          fns.raw`coalesce(sum(${f.seat_types.max_occupancy}) FILTER (WHERE ${f.seats.status} = 'active'), 0)::int`.returns(
            'pg/int4@1',
          ),
      }));
  }

  async findById(roomId: string, id: string): Promise<Layout | undefined> {
    const header = await this.findHeaderById(id);
    return header?.roomId === roomId ? this.detail(header) : undefined;
  }

  async countSeats(layoutId: string): Promise<number> {
    const [row] = await this.db.query(
      this.db.sql.api.seats
        .select('total', (_f, fns) => fns.count())
        .where((f, fns) => fns.eq(f.layout_id, layoutId))
        .build(),
    );
    return row?.total ?? 0;
  }

  async detail(header: RoomLayout): Promise<Layout> {
    const { seats: seatsTable, seat_types } = this.db.sql.api;
    const rows = await this.db.query(
      seatsTable
        .innerJoin(seat_types, (f, fns) => fns.eq(f.seat_types.code, f.seats.seat_type_code))
        .select((f) => ({
          id: f.seats.id,
          x: f.seats.x,
          y: f.seats.y,
          seatTypeCode: f.seats.seat_type_code,
          rowLabel: f.seats.row_label,
          columnNumber: f.seats.column_number,
          status: f.seats.status,
          width: f.seat_types.width,
          maxOccupancy: f.seat_types.max_occupancy,
        }))
        .where((f, fns) => fns.eq(f.seats.layout_id, header.id))
        .orderBy((f) => f.seats.y, { direction: 'asc' })
        .orderBy((f) => f.seats.x, { direction: 'asc' })
        .build(),
    );
    const seats: LayoutSeat[] = rows.map((row) => ({ ...row, status: row.status as SeatStatus }));
    const active = seats.filter((seat) => seat.status === 'active');
    return {
      ...header,
      seats,
      seatCount: active.length,
      capacity: active.reduce((total, seat) => total + seat.maxOccupancy, 0),
    };
  }

  /** The caller holds the room lock until audit and commit. */
  async save(
    roomId: string,
    input: DraftInput,
    seats: LabelledSeat[],
    draft?: RoomLayout,
  ): Promise<Layout> {
    const header = draft
      ? await this.resizeDraft(roomId, input, draft)
      : await this.createDraft(roomId, input);
    if (!header) throw new Error('Draft changed while holding room lock');
    if (draft) await this.deleteSeats(header.id);
    if (seats.length)
      await this.db.execute(
        this.db.sql.api.seats
          .insert(
            seats.map((seat) => ({
              layout_id: header.id,
              x: seat.x,
              y: seat.y,
              seat_type_code: seat.seatTypeCode,
              row_label: seat.rowLabel,
              column_number: seat.columnNumber,
            })),
          )
          .build(),
      );
    return this.detail(header);
  }

  private async createDraft(roomId: string, input: DraftInput): Promise<RoomLayout | undefined> {
    // The room lock serializes writers, so the next version cannot be taken in between.
    const [latest] = await this.db.query(
      this.db.sql.api.room_layouts
        .select('version')
        .where((f, fns) => fns.eq(f.room_id, roomId))
        .orderBy('version', { direction: 'desc' })
        .limit(1)
        .build(),
    );
    const [row] = await this.db.query(
      this.db.sql.api.room_layouts
        .insert([
          {
            room_id: roomId,
            version: (latest?.version ?? 0) + 1,
            grid_rows: input.gridRows,
            grid_cols: input.gridCols,
          },
        ])
        .returning(...COLUMNS)
        .build(),
    );
    return row && toLayout(row);
  }

  // PostgreSQL now() is fixed at transaction start. Keep the revision increasing
  // even after a lock wait or two saves in the same JavaScript millisecond.
  private async resizeDraft(
    roomId: string,
    input: DraftInput,
    draft: RoomLayout,
  ): Promise<RoomLayout | undefined> {
    const [row] = await this.db.query(
      this.db.sql.api.room_layouts
        .update((f, fns) => ({
          grid_rows: fns.raw`${input.gridRows}::smallint`.returns('pg/int2@1'),
          grid_cols: fns.raw`${input.gridCols}::smallint`.returns('pg/int2@1'),
          updated_at:
            fns.raw`greatest(clock_timestamp(), ${f.updated_at} + interval '1 millisecond')`.returns(
              TIMESTAMP,
            ),
        }))
        .where((f, fns) =>
          fns.and(fns.eq(f.id, draft.id), fns.eq(f.room_id, roomId), fns.eq(f.status, 'draft')),
        )
        .returning(...COLUMNS)
        .build(),
    );
    return row && toLayout(row);
  }

  async publish(draft: RoomLayout): Promise<{ layout: Layout; previousId: string | null }> {
    const [previous] = await this.db.query(
      this.db.sql.api.room_layouts
        .update((f, fns) => ({
          status: fns.raw`'retired'`.returns('pg/text@1'),
          updated_at:
            fns.raw`greatest(clock_timestamp(), ${f.updated_at} + interval '1 millisecond')`.returns(
              TIMESTAMP,
            ),
        }))
        .where((f, fns) => fns.and(fns.eq(f.room_id, draft.roomId), fns.eq(f.status, 'published')))
        .returning('id')
        .build(),
    );
    const [published] = await this.db.query(
      this.db.sql.api.room_layouts
        .update((f, fns) => {
          const now =
            fns.raw`greatest(clock_timestamp(), ${f.updated_at} + interval '1 millisecond')`.returns(
              TIMESTAMP,
            );
          return {
            status: fns.raw`'published'`.returns('pg/text@1'),
            published_at: now,
            updated_at: now,
          };
        })
        .where((f, fns) => fns.and(fns.eq(f.id, draft.id), fns.eq(f.status, 'draft')))
        .returning(...COLUMNS)
        .build(),
    );
    if (!published) throw new Error('Draft changed while holding room lock');
    return {
      layout: await this.detail(toLayout(published)),
      previousId: previous?.id ?? null,
    };
  }

  /** Deletes only the draft and its seats; published/retired layouts are untouched. */
  async deleteDraft(draft: RoomLayout): Promise<number> {
    if (draft.status !== 'draft') {
      throw new Error('Only draft layouts can be deleted');
    }
    const deletedSeats = await this.deleteSeats(draft.id);
    const { affectedRows } = await this.db.execute(
      this.db.sql.api.room_layouts
        .delete()
        .where((f, fns) =>
          fns.and(
            fns.eq(f.id, draft.id),
            fns.eq(f.room_id, draft.roomId),
            fns.eq(f.status, 'draft'),
          ),
        )
        .build(),
    );
    if (Number(affectedRows) !== 1) throw new Error('Draft changed while holding room lock');
    return deletedSeats;
  }

  private async deleteSeats(layoutId: string): Promise<number> {
    const { affectedRows } = await this.db.execute(
      this.db.sql.api.seats
        .delete()
        .where((f, fns) => fns.eq(f.layout_id, layoutId))
        .build(),
    );
    return Number(affectedRows);
  }
}

function toLayout(row: LayoutRow): RoomLayout {
  return {
    id: row.id,
    roomId: row.room_id,
    version: row.version,
    gridRows: row.grid_rows,
    gridCols: row.grid_cols,
    status: row.status as LayoutStatus,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
