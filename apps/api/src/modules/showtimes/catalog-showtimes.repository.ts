import { Injectable } from '@nestjs/common';
import type { Page } from '@repo/contracts';
import type { Tx } from '#/database/database.service.js';
import type { IdSubquery } from './ports/id-subquery.js';
import { BUSINESS_DAY_START_MINUTES, type Showtime } from './showtimes.model.js';

export type PublicShowtime = Pick<
  Showtime,
  | 'id'
  | 'cinemaId'
  | 'roomId'
  | 'movieId'
  | 'movieVersionId'
  | 'showDate'
  | 'startAt'
  | 'endAt'
  | 'salesOpenAt'
  | 'salesCloseAt'
  | 'status'
>;

/** Subqueries from the ports that own the catalog tables. */
export type Visible = { layoutIds: IdSubquery; versionIds: IdSubquery };

export type PublicShowtimeFilters = {
  movieId?: string;
  cinemaId?: string;
  showDate?: string;
  /** Business minutes, start inclusive and end exclusive. */
  fromMinute?: number;
  toMinute?: number;
};

const instant = 'pg/timestamptz-date@1';

const publicColumns = (tx: Tx) =>
  tx.raw.sql`id, cinema_id AS "cinemaId", room_id AS "roomId", movie_id AS "movieId",
    movie_version_id AS "movieVersionId", show_date AS "showDate", start_at AS "startAt",
    end_at AS "endAt", sales_open_at AS "salesOpenAt", sales_close_at AS "salesCloseAt",
    status`.returnsRow({
    id: 'pg/uuid@1',
    cinemaId: 'pg/uuid@1',
    roomId: 'pg/uuid@1',
    movieId: 'pg/uuid@1',
    movieVersionId: 'pg/uuid@1',
    showDate: 'pg/date-string@1',
    startAt: instant,
    endAt: instant,
    salesOpenAt: { codecId: instant, nullable: true },
    salesCloseAt: instant,
    status: 'pg/text@1',
  });

@Injectable()
export class CatalogShowtimesRepository {
  async list(
    tx: Tx,
    filters: PublicShowtimeFilters & { page: number; limit: number },
    now: Date,
    visible: Visible,
  ): Promise<Page<PublicShowtime>> {
    const { page, limit } = filters;
    const where = this.filtered(tx, filters, now, visible);
    const columns = publicColumns(tx);
    const items = await tx.query(
      tx.raw.sql`SELECT ${columns} FROM api.showtimes WHERE ${where}
          ORDER BY start_at, id LIMIT ${limit} OFFSET ${(page - 1) * limit}`
        .returnsRow(columns.returns)
        .build(),
    );
    const [count] = await tx.query(
      tx.raw.sql`SELECT count(*)::int AS total FROM api.showtimes WHERE ${where}`
        .returnsRow({ total: 'pg/int4@1' })
        .build(),
    );
    return { items: items as PublicShowtime[], page, limit, total: count?.total ?? 0 };
  }

  async find(tx: Tx, id: string, now: Date, visible: Visible) {
    const columns = publicColumns(tx);
    const [row] = await tx.query(
      tx.raw.sql`SELECT ${columns} FROM api.showtimes
          WHERE id = ${id}::uuid AND ${this.visible(tx, now, visible)}`
        .returnsRow(columns.returns)
        .build(),
    );
    return row as PublicShowtime | undefined;
  }

  async findLayout(tx: Tx, id: string, now: Date, visible: Visible) {
    const [row] = await tx.query(
      tx.raw.sql`SELECT id, layout_id AS "layoutId" FROM api.showtimes
          WHERE id = ${id}::uuid AND ${this.visible(tx, now, visible)}`
        .returnsRow({ id: 'pg/uuid@1', layoutId: 'pg/uuid@1' })
        .build(),
    );
    return row;
  }

  /**
   * The SQL form of `isPublicShowtime` plus the catalog rules, all in one statement so hidden
   * screenings never reach the count. `now` is the request's clock, not the database's.
   */
  private visible(tx: Tx, now: Date, { layoutIds, versionIds }: Visible) {
    return tx.raw.sql`(status = 'published' AND sales_close_at > ${now.toISOString()}::timestamptz
      AND layout_id IN (${layoutIds}) AND movie_version_id IN (${versionIds}))`.returns(
      'pg/bool@1',
    );
  }

  private filtered(tx: Tx, filters: PublicShowtimeFilters, now: Date, visible: Visible) {
    const { movieId, cinemaId, showDate, fromMinute, toMinute } = filters;
    const { sql } = tx.raw;
    const minute = sql`(EXTRACT(EPOCH FROM ((start_at AT TIME ZONE 'Asia/Ho_Chi_Minh')
      - make_interval(mins => ${BUSINESS_DAY_START_MINUTES}))::time) / 60)`.returns('pg/numeric@1');
    const conditions = [
      this.visible(tx, now, visible),
      movieId && sql`movie_id = ${movieId}::uuid`.returns('pg/bool@1'),
      cinemaId && sql`cinema_id = ${cinemaId}::uuid`.returns('pg/bool@1'),
      showDate && sql`show_date = ${showDate}::date`.returns('pg/bool@1'),
      fromMinute !== undefined && sql`${minute} >= ${fromMinute}`.returns('pg/bool@1'),
      toMinute !== undefined && sql`${minute} < ${toMinute}`.returns('pg/bool@1'),
    ].filter((condition) => typeof condition === 'object');
    return conditions.reduce((left, right) => sql`${left} AND ${right}`.returns('pg/bool@1'));
  }
}
