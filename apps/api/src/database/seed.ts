import { createPool } from '@repo/backend/database';
import { seedCinemas } from './seeds/cinemas.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
if (process.env.NODE_ENV === 'production') throw new Error('Demo data is not for production');

const pool = createPool({
  url,
  schema: 'api',
  max: 1,
  onError: (err) => console.error('Lost the database connection', err),
});
try {
  await seedCinemas(pool);
  console.log('Demo data is ready');
} finally {
  await pool.end();
}
