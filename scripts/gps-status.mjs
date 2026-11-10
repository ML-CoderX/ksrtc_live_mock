import { config } from '../backend/src/config.js';
import { MockGpsAdapter } from '../backend/src/gps/adapter.js';
import { getPool, closePool } from '../backend/src/db/pool.js';
const base = config.apiOrigin;
try {
  const adapter = new MockGpsAdapter({
    baseUrl: base + '/mock-gps/v1',
    key: process.env.GPS_API_KEY,
  });
  const vehicles = await adapter.vehicles(),
    packets = await adapter.poll();
  const fleet = await fetch(base + '/api/fleet').then((r) => r.json());
  const status = await fetch(base + '/api/provider/status').then((r) =>
    r.json(),
  );
  const counts = await getPool().query(
    'SELECT (SELECT count(*) FROM gps_latest) AS latest, count(*) AS history, min(simulated_at) AS oldest, max(simulated_at) AS newest FROM gps_history',
  );
  console.log(
    JSON.stringify(
      {
        provider: vehicles.provider,
        vehicles: vehicles.vehicles.length,
        packets: packets.packets.length,
        ingestedBuses: fleet.buses.length,
        speed: fleet.speedMultiplier,
        summary: fleet.summary,
        status,
        database: counts.rows[0],
      },
      null,
      2,
    ),
  );
  if (!status.connected || fleet.buses.length !== 22) process.exitCode = 1;
} finally {
  await closePool();
}
