import pg from 'pg';
import '../config.js';

let pool;
export function getPool() {
  if (!process.env.DATABASE_URL)
    throw new Error(
      'DATABASE_URL is missing. Copy .env.example to .env and configure PostgreSQL, or run npm run db:local.',
    );
  if (!pool) {
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
      max: 5,
      application_name: 'karavali-local-demo',
    });
    pool.on('error', () =>
      console.error(
        'An idle PostgreSQL connection failed. Check DATABASE_URL and the PostgreSQL service.',
      ),
    );
  }
  return pool;
}

export async function closePool() {
  if (pool) {
    const current = pool;
    pool = undefined;
    await current.end();
  }
}
