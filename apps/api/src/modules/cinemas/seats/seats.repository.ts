import { Inject, Injectable } from '@nestjs/common';
import { Database, type Tx } from '#/database/database.service.js';
import type { CinemaStatus } from '../cinemas.model.js';
import { type DbSource, TIMESTAMP } from '../cinemas.sql.js';
import type { LayoutStatus, Seat, SeatStatus, SeatWithScope } from '../layouts/layouts.model.js';
import type { RoomStatus } from '../rooms/rooms.model.js';

const COLUMNS = [
  'id',
  'layout_id',
  'seat_type_code',
  'x',
  'y',
  'row_label',
  'column_number',
  'status',
  'created_at',
  'updated_at',
] as const;

type SeatRow = {
  id: string;
  layout_id: string;
  seat_type_code: string;
  x: number;
  y: number;
  row_label: string;
  column_number: number;
  status: string;
  created_at: Date;
  updated_at: Date;
};

export type LockedSeatParents = {
  cinemaStatus: CinemaStatus;
  roomStatus: RoomStatus;
  layoutStatus: LayoutStatus;
};

@Injectable()
export class SeatsRepository {
  constructor(@Inject(Database) private readonly source: DbSource) {}

  with(tx: Tx): SeatsRepository {
    return new SeatsRepository({ client: tx });
  }

  private get db() {
    return this.source.client;
  }

  async findWithScope(id: string): Promise<SeatWithScope | undefined> {
    const { seats, seat_types, room_layouts, rooms, cinemas } = this.db.sql.api;
    const [row] = await this.db.query(
      seats
        .innerJoin(seat_types, (f, fns) => fns.eq(f.seat_types.code, f.seats.seat_type_code))
        .innerJoin(room_layouts, (f, fns) => fns.eq(f.room_layouts.id, f.seats.layout_id))
        .innerJoin(rooms, (f, fns) => fns.eq(f.rooms.id, f.room_layouts.room_id))
        .innerJoin(cinemas, (f, fns) => fns.eq(f.cinemas.id, f.rooms.cinema_id))
        .select((f) => ({
          id: f.seats.id,
          layout_id: f.seats.layout_id,
          seat_type_code: f.seats.seat_type_code,
          x: f.seats.x,
          y: f.seats.y,
          row_label: f.seats.row_label,
          column_number: f.seats.column_number,
          status: f.seats.status,
          created_at: f.seats.created_at,
          updated_at: f.seats.updated_at,
          width: f.seat_types.width,
          max_occupancy: f.seat_types.max_occupancy,
          room_id: f.room_layouts.room_id,
          layout_status: f.room_layouts.status,
          cinema_id: f.rooms.cinema_id,
          room_status: f.rooms.status,
          cinema_status: f.cinemas.status,
        }))
        .where((f, fns) => fns.eq(f.seats.id, id))
        .limit(1)
        .build(),
    );
    if (!row) return undefined;
    return {
      ...toSeat(row),
      width: row.width,
      maxOccupancy: row.max_occupancy,
      roomId: row.room_id,
      layoutStatus: row.layout_status as LayoutStatus,
      cinemaId: row.cinema_id,
      roomStatus: row.room_status as RoomStatus,
      cinemaStatus: row.cinema_status as CinemaStatus,
    };
  }

  /** Locks cinema -> room -> layout in shared parent-to-child order. */
  async lockParents(ids: {
    cinemaId: string;
    roomId: string;
    layoutId: string;
  }): Promise<LockedSeatParents | undefined> {
    const { cinemas, rooms, room_layouts } = this.db.sql.api;
    const [cinema] = await this.db.query(
      cinemas
        .select('status')
        .where((f, fns) => fns.eq(f.id, ids.cinemaId))
        .forShare()
        .build(),
    );
    if (!cinema) return undefined;

    const [room] = await this.db.query(
      rooms
        .select('status')
        .where((f, fns) => fns.and(fns.eq(f.id, ids.roomId), fns.eq(f.cinema_id, ids.cinemaId)))
        .forShare()
        .build(),
    );
    if (!room) return undefined;

    const [layout] = await this.db.query(
      room_layouts
        .select('status')
        .where((f, fns) => fns.and(fns.eq(f.id, ids.layoutId), fns.eq(f.room_id, ids.roomId)))
        .forShare()
        .build(),
    );
    if (!layout) return undefined;

    return {
      cinemaStatus: cinema.status as CinemaStatus,
      roomStatus: room.status as RoomStatus,
      layoutStatus: layout.status as LayoutStatus,
    };
  }

  async lockById(id: string): Promise<Seat | undefined> {
    const [row] = await this.db.query(
      this.db.sql.api.seats
        .select(...COLUMNS)
        .where((f, fns) => fns.eq(f.id, id))
        .forUpdate()
        .build(),
    );
    return row && toSeat(row);
  }

  async updateStatus(id: string, status: SeatStatus): Promise<Seat> {
    const [row] = await this.db.query(
      this.db.sql.api.seats
        .update((_f, fns) => ({
          status: fns.raw`${status}`.returns('pg/text@1'),
          updated_at: fns.raw`now()`.returns(TIMESTAMP),
        }))
        .where((f, fns) => fns.eq(f.id, id))
        .returning(...COLUMNS)
        .build(),
    );
    return toSeat(row!);
  }
}

function toSeat(row: SeatRow): Seat {
  return {
    id: row.id,
    layoutId: row.layout_id,
    seatTypeCode: row.seat_type_code,
    x: row.x,
    y: row.y,
    rowLabel: row.row_label,
    columnNumber: row.column_number,
    status: row.status as SeatStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
