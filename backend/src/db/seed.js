import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { getPool, closePool } from './pool.js';
import { hashPin, validatePin, verifyPin } from './pin.js';
import { operators, buses, ROUTE_ID, validateSeedData } from './seed-data.js';

export async function loadSeedData() {
  const read = async (name) =>
    JSON.parse(
      await readFile(
        new URL(`../../../data/${name}.json`, import.meta.url),
        'utf8',
      ),
    );
  const [route, stops, confirmed] = await Promise.all(
    ['route', 'stops', 'confirmed-stop-list'].map(read),
  );
  validateSeedData(route, stops, confirmed);
  return { route, stops, confirmed };
}

export async function seed(
  client,
  { route, stops, confirmed },
  pin,
  { onlyIfEmpty = false } = {},
) {
  const directionalStops = validateSeedData(route, stops, confirmed);
  validatePin(pin);
  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock(6617002)');
    if (onlyIfEmpty) {
      const {
        rows: [row],
      } = await client.query(
        'SELECT EXISTS (SELECT 1 FROM operators) OR EXISTS (SELECT 1 FROM routes) OR EXISTS (SELECT 1 FROM stops) OR EXISTS (SELECT 1 FROM buses) AS populated',
      );
      if (row.populated) {
        await client.query('COMMIT');
        return null;
      }
    }
    for (const operator of operators) {
      await client.query(
        `INSERT INTO operators (id,name,type) VALUES ($1,$2,$3)
        ON CONFLICT (id) DO UPDATE SET name=excluded.name, type=excluded.type`,
        [operator.id, operator.name, operator.type],
      );
    }
    await client.query(
      `INSERT INTO routes (id,name,polyline,distance_km,direction_polylines,provenance) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (id) DO UPDATE SET name=excluded.name,polyline=excluded.polyline,distance_km=excluded.distance_km,direction_polylines=excluded.direction_polylines,provenance=excluded.provenance`,
      [
        ROUTE_ID,
        route.name,
        JSON.stringify(route.geometry),
        route.distanceKm,
        JSON.stringify(route.directions),
        JSON.stringify({ ...route.provenance, fetchedAt: route.fetchedAt }),
      ],
    );
    // Only this project's reserved demo route is reconciled. Other routes are untouched.
    await client.query('DELETE FROM stops WHERE route_id=$1', [ROUTE_ID]);
    for (const stop of directionalStops) {
      await client.query(
        `INSERT INTO stops (id,route_id,name,lat,lng,sequence,direction,source_stop_id,provenance,distance_from_start_km)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          `${ROUTE_ID}:${stop.direction}:${stop.id}`,
          ROUTE_ID,
          stop.name,
          stop.lat,
          stop.lng,
          stop.sequence,
          stop.direction,
          stop.id,
          JSON.stringify(stop.provenance),
          stop.distance_from_start_km,
        ],
      );
    }
    for (const bus of buses) {
      const previous = await client.query(
        'SELECT driver_pin_hash FROM buses WHERE id=$1',
        [bus.id],
      );
      const priorHash = previous.rows[0]?.driver_pin_hash;
      const pinHash =
        priorHash && (await verifyPin(pin, priorHash))
          ? priorHash
          : await hashPin(pin);
      await client.query(
        `INSERT INTO buses (id,operator_id,route_id,number,service_type,direction,scheduled_departure,status,trip_duration_minutes,driver_pin_hash)
        VALUES ($1,$2,$3,$4,$5,$6,$7,'SCHEDULED',$8,$9)
        ON CONFLICT (id) DO UPDATE SET operator_id=excluded.operator_id, route_id=excluded.route_id,
        number=excluded.number,service_type=excluded.service_type,direction=excluded.direction,
        scheduled_departure=excluded.scheduled_departure,status=excluded.status,trip_duration_minutes=excluded.trip_duration_minutes,driver_pin_hash=excluded.driver_pin_hash`,
        [
          bus.id,
          bus.operatorId,
          ROUTE_ID,
          bus.number,
          bus.serviceType,
          bus.direction,
          bus.scheduledDeparture,
          bus.tripMinutes,
          pinHash,
        ],
      );
    }
    // Reseeding returns this demo fleet to its known pre-trip state.
    await client.query('DELETE FROM trips WHERE bus_id=ANY($1::text[])', [
      buses.map((bus) => bus.id),
    ]);
    await client.query('COMMIT');
    return {
      operators: operators.length,
      routes: 1,
      stops: directionalStops.length,
      buses: buses.length,
      trips: 0,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let client;
  try {
    // Validation runs before even opening a DB connection, so unresolved data cannot be seeded.
    const data = await loadSeedData();
    const pin = process.env.DEMO_DRIVER_PIN || '2468';
    validatePin(pin);
    client = await getPool().connect();
    const counts = await seed(client, data, pin);
    console.log(
      `Demo seed complete: ${JSON.stringify(counts)}. Schedules use Asia/Kolkata local time. GPS remains simulated.`,
    );
  } catch (error) {
    console.error(
      error.code && error.code !== 'ERR_ASSERTION'
        ? `Seed failed (${error.code}). Run npm run migrate and check DATABASE_URL.`
        : error.message,
    );
    process.exitCode = 1;
  } finally {
    client?.release();
    await closePool();
  }
}
