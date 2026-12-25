import type { PoolClient } from 'pg';
import { MOVIE_IDS } from './movies.js';
import { insertRows, seedId } from './seed-rows.js';
import { ROOM_IDS } from './venues.js';

const DAYS = 10;
const HOURS = [9, 13, 17, 21];
const PREROLL_MINUTES = 10;
const CLEANUP_MINUTES = 15;
const MINUTE = 60_000;

type Room = {
  id: string;
  cinemaId: string;
  layoutId: string;
  experience: string;
  dimension: string;
};
type Version = {
  id: string;
  movieId: string;
  dimension: string;
  experience: string;
  duration: number;
  release: string;
};

/**
 * Fills the next days of the demo rooms. Reads rooms and movies back, so a closed room or an
 * archived movie gets nothing. A slot that is taken stays as it is.
 */
export async function seedShowtimes(
  client: PoolClient,
  { today, now, dateAfter }: { today: number; now: Date; dateAfter: (days: number) => string },
) {
  const { rows: rooms } = await client.query<Room>(
    `SELECT r.id, r.cinema_id AS "cinemaId", l.id AS "layoutId", r.experiences[1] AS experience,
       CASE WHEN r.supports_3d THEN '3D' ELSE '2D' END AS dimension
     FROM api.rooms r
     JOIN api.cinemas c ON c.id = r.cinema_id
     JOIN api.room_layouts l ON l.room_id = r.id
     WHERE r.id = ANY ($1)
       AND r.status = 'active' AND c.status = 'active' AND l.status = 'published'`,
    [ROOM_IDS],
  );
  const { rows: versions } = await client.query<Version>(
    `SELECT v.id, v.movie_id AS "movieId", v.dimension, v.experience,
       m.duration_minutes AS duration, m.release_date::text AS release
     FROM api.movie_versions v
     JOIN api.movies m ON m.id = v.movie_id
     WHERE m.id = ANY ($1) AND m.status = 'published' AND v.status = 'active'`,
    [MOVIE_IDS],
  );
  const order = new Map(MOVIE_IDS.map((id, i) => [id, i]));
  versions.sort((a, b) => order.get(a.movieId)! - order.get(b.movieId)!);

  const shows = [];
  for (let offset = 0; offset < DAYS; offset++) {
    const day = today + offset;
    for (const room of rooms) {
      const playable = versions.filter(
        (v) =>
          v.dimension === room.dimension &&
          v.experience === room.experience &&
          v.release <= dateAfter(offset),
      );
      if (!playable.length) continue;
      for (const [slot, hour] of HOURS.entries()) {
        const start = vietnamTime(day, hour);
        if (start <= now) continue;
        const position = ROOM_IDS.indexOf(room.id) * HOURS.length + slot;
        const version = playable[(day + position) % playable.length]!;
        const end = after(start, PREROLL_MINUTES + version.duration);
        shows.push({
          id: seedId(`${room.id}:${start.getTime()}`),
          cinema_id: room.cinemaId,
          room_id: room.id,
          layout_id: room.layoutId,
          movie_id: version.movieId,
          movie_version_id: version.id,
          duration_minutes: version.duration,
          preroll_minutes: PREROLL_MINUTES,
          start_at: start,
          end_at: end,
          blocked_until: after(end, CLEANUP_MINUTES),
          status: 'published',
          published_at: now,
          sales_open_at: vietnamTime(day - DAYS, 5),
          sales_close_at: after(start, 15),
        });
      }
    }
  }
  if (!shows.length) return 0;
  return insertRows(client, 'showtimes', shows);
}

/** `day` counts from 1970-01-01 in Vietnam, which is UTC+7 all year. */
function vietnamTime(day: number, hour: number) {
  return new Date((day * 24 + hour - 7) * 60 * MINUTE);
}

function after(time: Date, minutes: number) {
  return new Date(time.getTime() + minutes * MINUTE);
}
