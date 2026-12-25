import { Injectable } from '@nestjs/common';
import type { Tx } from '#/database/database.service.js';
import type { CinemaShowtimeUsage } from '#/modules/cinemas/ports/cinema-showtime-usage.js';
import type { RoomShowtimeUsage } from '#/modules/cinemas/ports/room-showtime-usage.js';
import type { SeatShowtimeUsage } from '#/modules/cinemas/ports/seat-showtime-usage.js';
import type { MovieShowtimeUsage } from '#/modules/movies/ports/movie-showtime-usage.js';
import type { PriceListCoverage } from '#/modules/pricing/ports/on-sale-screenings.js';
import type { ShowtimeUsage } from './showtimes.model.js';

type ResourceColumn = 'cinema_id' | 'room_id' | 'movie_id' | 'movie_version_id';

/** A missing key means no references. Even a cancelled showtime prevents deletion. */
@Injectable()
export class ShowtimeUsageReader
  implements CinemaShowtimeUsage, RoomShowtimeUsage, MovieShowtimeUsage, SeatShowtimeUsage
{
  byCinemaIds(tx: Tx, ids: readonly string[]) {
    return this.byResource(tx, 'cinema_id', ids);
  }

  byRoomIds(tx: Tx, ids: readonly string[]) {
    return this.byResource(tx, 'room_id', ids);
  }

  byMovieIds(tx: Tx, ids: readonly string[]) {
    return this.byResource(tx, 'movie_id', ids);
  }

  byVersionIds(tx: Tx, ids: readonly string[]) {
    return this.byResource(tx, 'movie_version_id', ids);
  }

  async scheduledVersionIds(tx: Tx, roomId: string): Promise<string[]> {
    const rows = await tx.query(
      tx.raw.sql`SELECT DISTINCT movie_version_id AS "versionId"
          FROM api.showtimes
         WHERE room_id = ${roomId}::uuid AND status <> 'cancelled'
           AND (start_at > statement_timestamp()
             OR (status = 'published' AND end_at > statement_timestamp()))`
        .returnsRow({ versionId: 'pg/uuid@1' })
        .build(),
    );
    return rows.map((row) => row.versionId);
  }

  async lockActiveShowtimeIdsByLayout(tx: Tx, layoutId: string, now: Date): Promise<string[]> {
    const rows = await tx.orm.api.Showtime.where({ layoutId })
      .where((s) => s.status.neq('cancelled'))
      .where((s) => s.endAt.gt(now))
      .orderBy((s) => s.id.asc())
      .select('id')
      .forShare()
      .all();
    return rows.map((row) => row.id);
  }

  async onSaleScreeningDatesByLayout(tx: Tx, layoutId: string, now: Date) {
    return tx.query(
      tx.raw.sql`SELECT DISTINCT cinema_id AS "cinemaId", show_date AS "showDate"
          FROM api.showtimes
         WHERE layout_id = ${layoutId}::uuid AND status = 'published'
           AND sales_close_at > ${now.toISOString()}::timestamptz`
        .returnsRow({ cinemaId: 'pg/uuid@1', showDate: 'pg/date-string@1' })
        .build(),
    );
  }

  /** Published screenings whose sales have not closed, inside any of the coverages. */
  async onSaleWithin(tx: Tx, coverages: readonly PriceListCoverage[]) {
    return tx.query(
      tx.raw.sql`SELECT s.id, s.cinema_id AS "cinemaId", s.show_date AS "showDate",
            s.layout_id AS "layoutId", s.movie_version_id AS "versionId"
          FROM api.showtimes s
         WHERE s.status = 'published' AND s.sales_close_at > statement_timestamp()
           AND EXISTS (
             SELECT 1 FROM jsonb_to_recordset(${JSON.stringify(coverages)}::jsonb)
               AS c("cinemaId" uuid, "from" date, "to" date)
              WHERE (c."cinemaId" IS NULL OR c."cinemaId" = s.cinema_id)
                AND s.show_date >= c."from" AND (c."to" IS NULL OR s.show_date <= c."to")
           )
         ORDER BY s.show_date, s.id`
        .returnsRow({
          id: 'pg/uuid@1',
          cinemaId: 'pg/uuid@1',
          showDate: 'pg/date-string@1',
          layoutId: 'pg/uuid@1',
          versionId: 'pg/uuid@1',
        })
        .build(),
    );
  }

  private async byResource(tx: Tx, column: ResourceColumn, ids: readonly string[]) {
    if (!ids.length) return new Map<string, ShowtimeUsage>();
    const resource = {
      cinema_id: tx.raw.sql`cinema_id`,
      room_id: tx.raw.sql`room_id`,
      movie_id: tx.raw.sql`movie_id`,
      movie_version_id: tx.raw.sql`movie_version_id`,
    }[column].returnsRow({ resourceId: 'pg/uuid@1' });

    const rows = await tx.query(
      tx.raw.sql`SELECT ${resource} AS "resourceId",
            bool_or(status = 'cancelled' OR end_at <= statement_timestamp()
              OR (status = 'draft' AND start_at <= statement_timestamp())) AS "hasHistory",
            bool_or(status = 'published' AND start_at <= statement_timestamp()
              AND end_at > statement_timestamp()) AS "hasRunning",
            bool_or(status <> 'cancelled' AND start_at > statement_timestamp()) AS "hasUpcoming"
          FROM api.showtimes
         WHERE ${resource} IN (
           SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)
         )
         GROUP BY ${resource}`
        .returnsRow({
          resourceId: 'pg/uuid@1',
          hasHistory: 'pg/bool@1',
          hasRunning: 'pg/bool@1',
          hasUpcoming: 'pg/bool@1',
        })
        .build(),
    );
    return new Map(
      rows.map(({ resourceId, ...usage }): [string, ShowtimeUsage] => [resourceId, usage]),
    );
  }
}
