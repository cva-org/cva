import { randomUUID } from 'node:crypto';
import type { Tables } from './tables.js';

export function cinemaRow(id: string = randomUUID()) {
  return {
    id,
    name: `Cinema ${id}`,
    slug: `cinema-${id}`,
    street_address: '1 Le Loi',
    ward: 'Ben Thanh',
    province: 'Ho Chi Minh',
    status: 'active',
  };
}

/** One cinema, room and published layout, and a draft movie with one active version. */
export async function createCatalogFixture(db: Tables) {
  const cinemaId = randomUUID();
  const roomId = randomUUID();
  const layoutId = randomUUID();
  const movieId = randomUUID();
  const versionId = randomUUID();
  await db('cinemas').insert(cinemaRow(cinemaId));
  await db('rooms').insert({ id: roomId, cinema_id: cinemaId, name: 'Room', code: 'A' });
  await db('room_layouts').insert({
    id: layoutId,
    room_id: roomId,
    version: 1,
    status: 'published',
    published_at: new Date(),
    grid_rows: 5,
    grid_cols: 8,
  });
  await db('movies').insert({ id: movieId, title: 'Movie', slug: 'movie' });
  const version = {
    movie_id: movieId,
    dimension: '2D',
    experience: 'STANDARD',
    audio_language_code: 'en',
  };
  await db('movie_versions').insert({ ...version, id: versionId });
  const screening = {
    cinema_id: cinemaId,
    room_id: roomId,
    layout_id: layoutId,
    movie_id: movieId,
    movie_version_id: versionId,
    duration_minutes: 90,
    preroll_minutes: 0,
  };
  return { cinemaId, roomId, layoutId, movieId, versionId, version, screening };
}

export type CatalogFixture = Awaited<ReturnType<typeof createCatalogFixture>>;

/** A screening of the fixture movie that starts `hours` from now. */
export async function schedule(
  db: Tables,
  fixture: CatalogFixture,
  hours: number,
  status = 'draft',
): Promise<void> {
  const start = new Date(Date.now() + hours * 3_600_000);
  const end = new Date(start.getTime() + 90 * 60_000);
  await db('showtimes').insert({
    ...fixture.screening,
    status,
    cancelled_at: status === 'cancelled' ? new Date() : null,
    cancel_reason: status === 'cancelled' ? 'other' : null,
    start_at: start,
    end_at: end,
    blocked_until: new Date(end.getTime() + 15 * 60_000),
    sales_close_at: start,
  });
}
