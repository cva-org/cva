import { Injectable } from '@nestjs/common';
import type { Experience } from '@repo/contracts';
import type { Db, Tx } from '#/database/database.service.js';
import type { LayoutVersions } from '#/modules/showtimes/ports/layout-versions.js';
import type {
  ScheduleRoom,
  ScheduleRooms,
  ScheduleSeatType,
} from '#/modules/showtimes/ports/schedule-rooms.js';

@Injectable()
export class ScheduleRoomsReader implements ScheduleRooms, LayoutVersions {
  async lockRooms(
    tx: Tx,
    ids: readonly string[],
    cinemaId?: string,
  ): Promise<Map<string, ScheduleRoom>> {
    const result = new Map<string, ScheduleRoom>();
    if (!ids.length) return result;
    const roomIds = [...ids];
    const { cinemas, rooms, room_layouts } = tx.sql.api;
    // Layout publication takes the room's update lock. Read the current layout
    // in a new statement after acquiring our share lock to see the winner.
    let parents = cinemas.select('id').where((f, fns) =>
      fns.in(
        f.id,
        rooms.select('cinema_id').where((r, rFns) => rFns.in(r.id, roomIds)),
      ),
    );
    if (cinemaId) parents = parents.where((f, fns) => fns.eq(f.id, cinemaId));
    const locked = await tx.query(parents.orderBy('id', { direction: 'asc' }).forShare().build());
    if (!locked.length) return result;
    const cinemaIds = locked.map((row) => row.id);

    const lockedRooms = await tx.query(
      rooms
        .innerJoin(cinemas, (f, fns) => fns.eq(f.cinemas.id, f.rooms.cinema_id))
        .select((f, fns) => ({
          id: f.rooms.id,
          cinemaId: f.rooms.cinema_id,
          experiences: f.rooms.experiences,
          supports3D: f.rooms.supports_3d,
          active:
            fns.raw`(${f.rooms.status} = 'active' AND ${f.cinemas.status} = 'active')`.returns(
              'pg/bool@1',
            ),
        }))
        .where((f, fns) => fns.and(fns.in(f.rooms.id, roomIds), fns.in(f.cinemas.id, cinemaIds)))
        .orderBy((f) => f.rooms.id, { direction: 'asc' })
        .forShare()
        .build(),
    );
    for (const { id, experiences, ...room } of lockedRooms)
      result.set(id, {
        ...room,
        experiences: [...experiences] as Experience[],
        layoutId: null,
        seatTypes: [],
      });
    if (!result.size) return result;

    const layouts = await tx.query(
      room_layouts
        .select('id', 'room_id')
        .where((f, fns) =>
          fns.and(fns.in(f.room_id, [...result.keys()]), fns.eq(f.status, 'published')),
        )
        .orderBy('id', { direction: 'asc' })
        .forShare()
        .build(),
    );
    const byLayout = new Map<string, ScheduleRoom>();
    for (const layout of layouts) {
      const room = result.get(layout.room_id)!;
      room.layoutId = layout.id;
      byLayout.set(layout.id, room);
    }
    if (!byLayout.size) return result;
    const types = await this.seatTypesByLayout(tx, [...byLayout.keys()], false);
    for (const [id, seatTypes] of types) byLayout.get(id)!.seatTypes = seatTypes;
    return result;
  }

  async seatTypesByLayout(
    tx: Tx,
    ids: readonly string[],
    publicOnly: boolean,
  ): Promise<Map<string, ScheduleSeatType[]>> {
    const result = new Map<string, ScheduleSeatType[]>();
    if (!ids.length) return result;
    const { seats, seat_types, room_layouts, rooms, cinemas } = tx.sql.api;
    let query = seats
      .innerJoin(seat_types, (f, fns) => fns.eq(f.seat_types.code, f.seats.seat_type_code))
      .select((f) => ({
        layoutId: f.seats.layout_id,
        code: f.seat_types.code,
        maxOccupancy: f.seat_types.max_occupancy,
      }))
      .where((f, fns) =>
        fns.and(fns.in(f.seats.layout_id, [...ids]), fns.eq(f.seats.status, 'active')),
      );
    if (publicOnly)
      query = query.where((f, fns) =>
        fns.in(
          f.seats.layout_id,
          room_layouts
            .innerJoin(rooms, (l, lFns) => lFns.eq(l.rooms.id, l.room_layouts.room_id))
            .innerJoin(cinemas, (l, lFns) => lFns.eq(l.cinemas.id, l.rooms.cinema_id))
            .select((l) => ({ id: l.room_layouts.id }))
            .where((l, lFns) =>
              lFns.and(lFns.eq(l.rooms.status, 'active'), lFns.eq(l.cinemas.status, 'active')),
            ),
        ),
      );
    const rows = await tx.query(
      query
        .orderBy((f) => f.seat_types.code, { direction: 'asc' })
        .distinct()
        .build(),
    );
    for (const { layoutId, ...seat } of rows) {
      const types = result.get(layoutId) ?? [];
      types.push(seat);
      result.set(layoutId, types);
    }
    return result;
  }

  /** Version numbers of any layouts, retired ones included, keyed by layout id. */
  async layoutVersions(db: Db, ids: readonly string[]): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rows = await db.query(
      db.sql.api.room_layouts
        .select('id', 'version')
        .where((f, fns) => fns.in(f.id, [...ids]))
        .build(),
    );
    return new Map(rows.map((row) => [row.id, row.version]));
  }
}
