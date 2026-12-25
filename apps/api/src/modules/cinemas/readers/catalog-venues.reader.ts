import { Injectable } from '@nestjs/common';
import type { Db } from '#/database/database.service.js';
import { type CatalogVenue, CatalogVenues } from '#/modules/showtimes/ports/catalog-venues.js';
import type { IdSubquery } from '#/modules/showtimes/ports/id-subquery.js';

/** The same visibility as public prices: active room and cinema, at least one active seat. */
@Injectable()
export class CatalogVenuesReader extends CatalogVenues {
  publicLayoutIds(db: Db): IdSubquery {
    return db.raw.sql`
      SELECT l.id
      FROM api.room_layouts l
      JOIN api.rooms r ON r.id = l.room_id
      JOIN api.cinemas c ON c.id = r.cinema_id
      WHERE r.status = 'active' AND c.status = 'active'
        AND EXISTS (SELECT 1 FROM api.seats s WHERE s.layout_id = l.id AND s.status = 'active')
    `.returnsRow({ id: 'pg/uuid@1' });
  }

  async venues(db: Db, roomIds: readonly string[]): Promise<Map<string, CatalogVenue>> {
    if (!roomIds.length) return new Map();
    const { rooms, cinemas } = db.sql.api;
    const rows = await db.query(
      rooms
        .innerJoin(cinemas, (f, fns) => fns.eq(f.cinemas.id, f.rooms.cinema_id))
        .select((f) => ({
          roomId: f.rooms.id,
          roomName: f.rooms.name,
          cinemaId: f.cinemas.id,
          cinemaName: f.cinemas.name,
          slug: f.cinemas.slug,
          province: f.cinemas.province,
        }))
        .where((f, fns) => fns.in(f.rooms.id, [...roomIds]))
        .build(),
    );
    return new Map(
      rows.map((row) => [
        row.roomId,
        {
          cinema: {
            id: row.cinemaId,
            name: row.cinemaName,
            slug: row.slug,
            province: row.province,
          },
          room: { id: row.roomId, name: row.roomName },
        },
      ]),
    );
  }
}
