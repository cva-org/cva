import { Injectable } from '@nestjs/common';
import { optionalFilters } from '@prisma/orm-postgres/orm-client';
import type { Page } from '@repo/contracts';
import type { Tx } from '#/database/database.service.js';
import type { ListShowtimesParams, Showtime } from './showtimes.model.js';

export type ShowtimeDraft = Pick<
  Showtime,
  | 'cinemaId'
  | 'roomId'
  | 'layoutId'
  | 'movieId'
  | 'movieVersionId'
  | 'startAt'
  | 'durationMinutes'
  | 'prerollMinutes'
  | 'endAt'
  | 'blockedUntil'
  | 'salesOpenAt'
  | 'salesCloseAt'
>;

const instant = 'pg/timestamptz-date@1';
const nullableInstant = { codecId: instant, nullable: true } as const;
const nullableText = { codecId: 'pg/text@1', nullable: true } as const;

/** Returned columns of a raw write on `api.showtimes AS s`; spliced into the statement. */
const returning = (tx: Tx) =>
  tx.raw.sql`s.id, s.cinema_id AS "cinemaId", s.room_id AS "roomId", s.layout_id AS "layoutId",
    s.movie_id AS "movieId", s.movie_version_id AS "movieVersionId", s.start_at AS "startAt",
    s.show_date AS "showDate", s.duration_minutes AS "durationMinutes",
    s.preroll_minutes AS "prerollMinutes", s.end_at AS "endAt", s.blocked_until AS "blockedUntil",
    s.sales_open_at AS "salesOpenAt", s.sales_close_at AS "salesCloseAt", s.status,
    s.published_at AS "publishedAt", s.cancel_reason AS "cancelReason",
    s.cancel_note AS "cancelNote", s.cancelled_at AS "cancelledAt",
    s.created_at AS "createdAt", s.updated_at AS "updatedAt"`.returnsRow({
    id: 'pg/uuid@1',
    cinemaId: 'pg/uuid@1',
    roomId: 'pg/uuid@1',
    layoutId: 'pg/uuid@1',
    movieId: 'pg/uuid@1',
    movieVersionId: 'pg/uuid@1',
    startAt: instant,
    showDate: 'pg/date-string@1',
    durationMinutes: 'pg/int4@1',
    prerollMinutes: 'pg/int4@1',
    endAt: instant,
    blockedUntil: instant,
    salesOpenAt: nullableInstant,
    salesCloseAt: instant,
    status: 'pg/text@1',
    publishedAt: nullableInstant,
    cancelReason: nullableText,
    cancelNote: nullableText,
    cancelledAt: nullableInstant,
    createdAt: instant,
    updatedAt: instant,
  });

/**
 * Every write that depends on time reads one `clock_timestamp()` inside its own statement, after
 * the caller has acquired the row locks.
 */
@Injectable()
export class ShowtimesRepository {
  async findById(tx: Tx, id: string) {
    const row = await tx.orm.api.Showtime.where({ id }).first();
    return (row ?? undefined) as Showtime | undefined;
  }

  async lockById(tx: Tx, id: string, cinemaId?: string) {
    const row = await tx.orm.api.Showtime.where({ id })
      .with(optionalFilters({ cinemaId }))
      .forUpdate()
      .first();
    return (row ?? undefined) as Showtime | undefined;
  }

  /** Locks in id order. */
  async byIds(tx: Tx, ids: string[], cinemaId?: string, lock = false) {
    const query = tx.orm.api.Showtime.where((s) => s.id.in(ids))
      .with(optionalFilters({ cinemaId }))
      .orderBy((s) => s.id.asc());
    const rows = (await (lock ? query.forUpdate() : query).all()) as Showtime[];
    return new Map(rows.map((row) => [row.id, row]));
  }

  /** Serializes scheduling per room, then reads saved overlaps (true) and duplicate starts (false). */
  async conflicts(tx: Tx, drafts: ShowtimeDraft[], exceptId?: string) {
    const rooms = JSON.stringify([...new Set(drafts.map((d) => d.roomId))]);
    await tx.execute(
      tx.raw.sql`SELECT pg_advisory_xact_lock(hashtext('api:schedule'), key)
        FROM (
          SELECT DISTINCT hashtext(room.id) AS key
            FROM jsonb_array_elements_text(${rooms}::jsonb) room(id) ORDER BY key
        ) locks`
        .affectedCount()
        .build(),
    );
    const input = JSON.stringify(drafts.map((d, idx) => ({ idx, ...draftColumns(d) })));
    const rows = await tx.query(
      tx.raw.sql`SELECT d.idx, bool_or(s.room_id = d.room_id) AS overlap
          FROM jsonb_to_recordset(${input}::jsonb) d(
            idx int, cinema_id uuid, room_id uuid, movie_version_id uuid,
            start_at timestamptz, blocked_until timestamptz
          )
          JOIN api.showtimes s ON s.cinema_id = d.cinema_id AND s.status <> 'cancelled'
            AND ((s.room_id = d.room_id AND s.start_at < d.blocked_until AND s.blocked_until > d.start_at)
              OR (s.movie_version_id = d.movie_version_id AND s.start_at = d.start_at))
         WHERE s.id::text <> ${exceptId ?? ''}
         GROUP BY d.idx`
        .returnsRow({ idx: 'pg/int4@1', overlap: 'pg/bool@1' })
        .build(),
    );
    return new Map(rows.map((row) => [row.idx, row.overlap]));
  }

  async createMany(tx: Tx, drafts: (ShowtimeDraft & { id: string })[]) {
    const input = JSON.stringify(drafts.map((d) => ({ id: d.id, ...draftColumns(d) })));
    const columns = returning(tx);
    const rows = await tx.query(
      tx.raw.sql`INSERT INTO api.showtimes AS s (
            id, cinema_id, room_id, layout_id, movie_id, movie_version_id, start_at,
            duration_minutes, preroll_minutes, end_at, blocked_until, sales_open_at, sales_close_at
          )
          SELECT id, cinema_id, room_id, layout_id, movie_id, movie_version_id, start_at,
            duration_minutes, preroll_minutes, end_at, blocked_until, sales_open_at, sales_close_at
            FROM jsonb_populate_recordset(NULL::api.showtimes, ${input}::jsonb)
           WHERE start_at > (SELECT clock_timestamp())
           ORDER BY cinema_id, movie_version_id, start_at
          RETURNING ${columns}`
        .returnsRow(columns.returns)
        .build(),
    );
    return rows as Showtime[];
  }

  async publishMany(tx: Tx, shows: { id: string; layoutId: string; salesOpenAt: Date }[]) {
    const input = JSON.stringify(
      shows.map(({ id, layoutId, salesOpenAt }) => ({ showId: id, layoutId, salesOpenAt })),
    );
    const columns = returning(tx);
    const rows = await tx.query(
      tx.raw.sql`WITH write_clock AS MATERIALIZED (SELECT clock_timestamp() AS instant),
          input AS (
            SELECT * FROM jsonb_to_recordset(${input}::jsonb)
              AS i("showId" uuid, "layoutId" uuid, "salesOpenAt" timestamptz)
          )
          UPDATE api.showtimes AS s
             SET status = 'published', layout_id = input."layoutId",
                 sales_open_at = input."salesOpenAt",
                 published_at = (SELECT instant FROM write_clock),
                 updated_at = (SELECT instant FROM write_clock)
            FROM input
           WHERE s.id = input."showId" AND s.status = 'draft'
             AND s.start_at > (SELECT instant FROM write_clock)
          RETURNING ${columns}`
        .returnsRow(columns.returns)
        .build(),
    );
    return rows as Showtime[];
  }

  async cancelMany(tx: Tx, ids: string[], reason: string, note: string | null) {
    const input = JSON.stringify({ ids, reason, note });
    const columns = returning(tx);
    const rows = await tx.query(
      tx.raw.sql`WITH write_clock AS MATERIALIZED (SELECT clock_timestamp() AS instant),
          input AS (
            SELECT * FROM jsonb_to_record(${input}::jsonb) AS i(ids uuid[], reason text, note text)
          )
          UPDATE api.showtimes AS s
             SET status = 'cancelled', cancel_reason = input.reason, cancel_note = input.note,
                 cancelled_at = (SELECT instant FROM write_clock),
                 updated_at = (SELECT instant FROM write_clock)
            FROM input
           WHERE s.id = ANY (input.ids) AND s.status = 'published'
             AND s.start_at > (SELECT instant FROM write_clock)
          RETURNING ${columns}`
        .returnsRow(columns.returns)
        .build(),
    );
    return rows as Showtime[];
  }

  async changeSalesWindow(tx: Tx, id: string, salesOpenAt: Date | null) {
    const input = JSON.stringify({ salesOpenAt });
    const columns = returning(tx);
    const rows = await tx.query(
      tx.raw.sql`WITH write_clock AS MATERIALIZED (SELECT clock_timestamp() AS instant),
          input AS (
            SELECT * FROM jsonb_to_record(${input}::jsonb) AS i("salesOpenAt" timestamptz)
          )
          UPDATE api.showtimes AS s
             SET sales_open_at = input."salesOpenAt",
                 updated_at = (SELECT instant FROM write_clock)
            FROM input
           WHERE s.id = ${id}::uuid AND s.start_at > (SELECT instant FROM write_clock)
             AND (s.status = 'draft' OR s.sales_open_at > (SELECT instant FROM write_clock))
          RETURNING ${columns}`
        .returnsRow(columns.returns)
        .build(),
    );
    return rows[0] as Showtime | undefined;
  }

  /** `cinemaScope` narrows a manager to one cinema on top of the requested filters. */
  async list(tx: Tx, query: ListShowtimesParams, cinemaScope?: string): Promise<Page<Showtime>> {
    const { page, limit, from, to, cinemaId, roomId, movieId, status } = query;
    // showtimes_cinema_date_idx and showtimes_movie_date_idx serve the date range.
    const filtered = tx.orm.api.Showtime.where((s) => s.showDate.gte(from))
      .where((s) => s.showDate.lte(to))
      .with(optionalFilters({ cinemaId: cinemaScope }))
      .with(optionalFilters({ cinemaId, roomId, movieId, status }));
    const items = await filtered
      .orderBy([(s) => s.startAt.asc(), (s) => s.id.asc()])
      .limit(limit)
      .offset((page - 1) * limit)
      .all();
    const { total } = await filtered.aggregate((a) => ({ total: a.count() }));
    return { items: items as Showtime[], page, limit, total };
  }

  /** Rewrites every derived column of a draft; the exclusion constraint still arbitrates overlap. */
  async updateDraft(tx: Tx, id: string, draft: ShowtimeDraft) {
    const row = await tx.orm.api.Showtime.where({ id, status: 'draft' }).updateFirst(
      (_s, { fns }) => ({ ...draft, updatedAt: fns.raw`now()`.returns(instant) }),
    );
    return row as Showtime;
  }

  async deleteDrafts(tx: Tx, ids: string[]) {
    const rows = await tx.orm.api.Showtime.where((s) => s.id.in(ids))
      .where({ status: 'draft' })
      .deleteAll();
    return rows as Showtime[];
  }
}

function draftColumns(draft: ShowtimeDraft) {
  return {
    cinema_id: draft.cinemaId,
    room_id: draft.roomId,
    layout_id: draft.layoutId,
    movie_id: draft.movieId,
    movie_version_id: draft.movieVersionId,
    start_at: draft.startAt,
    duration_minutes: draft.durationMinutes,
    preroll_minutes: draft.prerollMinutes,
    end_at: draft.endAt,
    blocked_until: draft.blockedUntil,
    sales_open_at: draft.salesOpenAt,
    sales_close_at: draft.salesCloseAt,
  };
}
