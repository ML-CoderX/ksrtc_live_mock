import { getPool, closePool } from './pool.js';
import { ROUTE_ID } from './seed-data.js';

try {
  const pool = getPool();
  const migrations = await pool.query(
    'SELECT name FROM schema_migrations ORDER BY name',
  );
  const counts = await pool.query(`SELECT
    (SELECT count(*)::int FROM operators) AS operators,
    (SELECT count(*)::int FROM routes) AS routes,
    (SELECT count(*)::int FROM stops) AS stops,
    (SELECT count(*)::int FROM buses) AS buses,
    (SELECT count(*)::int FROM trips) AS trips`);
  const fleet = await pool.query(
    `SELECT b.id, b.number, o.type AS operator_type,b.service_type,b.direction,b.scheduled_departure,b.status,b.trip_duration_minutes
    FROM buses b JOIN operators o ON o.id=b.operator_id WHERE b.route_id=$1 ORDER BY b.scheduled_departure`,
    [ROUTE_ID],
  );
  const stops = await pool.query(
    'SELECT name,sequence,direction,distance_from_start_km FROM stops WHERE route_id=$1 ORDER BY direction,sequence',
    [ROUTE_ID],
  );
  console.log(
    JSON.stringify(
      {
        migrations: migrations.rows,
        counts: counts.rows[0],
        fleet: fleet.rows,
        stops: stops.rows,
        scheduleTimezone: 'Asia/Kolkata',
        gps: 'simulated',
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(
    `Database status unavailable (${error.code || 'CONFIG'}). Configure DATABASE_URL and run npm run migrate.`,
  );
  process.exitCode = 1;
} finally {
  await closePool();
}
