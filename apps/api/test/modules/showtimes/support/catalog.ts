import { randomUUID } from 'node:crypto';
import type { Tables } from './tables.js';

export function makeCinemaRow(id: string = randomUUID()) {
  return {
    id,
    name: 'Cinema',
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
  await db('cinemas').insert(makeCinemaRow(cinemaId));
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
  await db('seat_types').insert({ code: 'COUPLE', name: 'Double', width: 2, max_occupancy: 2 });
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
    start_at: '2026-12-21T04:59:59+07:00',
    end_at: '2026-12-21T06:29:59+07:00',
    blocked_until: '2026-12-21T06:45:00+07:00',
    sales_close_at: '2026-12-21T04:59:59+07:00',
  };
  return { cinemaId, roomId, layoutId, movieId, versionId, version, screening };
}

export const seat = (layoutId: string) => ({
  layout_id: layoutId,
  seat_type_code: 'COUPLE',
  x: 0,
  y: 0,
  row_label: 'A',
  column_number: 1,
});

export const publishable = {
  status: 'published',
  duration_minutes: 90,
  release_date: '2026-01-01',
  age_rating: 'T13',
  poster_url: 'https://img.example/p.jpg',
};
