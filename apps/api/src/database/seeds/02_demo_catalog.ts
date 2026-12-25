import type { PoolClient } from 'pg';
import { seedMovies } from '../demo-catalog/movies.js';
import { seedShowtimes } from '../demo-catalog/showtimes.js';
import { seedVenues } from '../demo-catalog/venues.js';

/**
 * Cinemas, movies and ten days of screenings, for local and staging only. Run it again to extend
 * the schedule; rows that already exist are never changed.
 */
export async function seedDemoCatalog(client: PoolClient) {
  if (!process.env.SEED_DEMO_PASSWORD) {
    console.log('Demo catalog seed skipped: SEED_DEMO_PASSWORD is not set');
    return;
  }
  const { rows } = await client.query<{ now: Date; today: number }>(
    `SELECT now() AS now, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - date '1970-01-01' AS today`,
  );
  const { now, today } = rows[0]!;
  const dateAfter = (days: number) =>
    new Date((today + days) * 86_400_000).toISOString().slice(0, 10);
  await seedVenues(client, dateAfter(0));
  await seedMovies(client, dateAfter);
  const added = await seedShowtimes(client, { now, today, dateAfter });
  console.log(`Demo catalog seed: added ${added} screenings`);
}
