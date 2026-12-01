import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { validateSeedData, ROUTE_ID } from '../backend/src/db/seed-data.js';

const dataDirectory = new URL('../data/', import.meta.url);
const read = async (name) =>
  JSON.parse(await readFile(new URL(name, dataDirectory), 'utf8'));
const [stopData, confirmed] = await Promise.all([
  read('stops.json'),
  read('confirmed-stop-list.json'),
]);
if (
  stopData.status !== 'ready' ||
  stopData.stops.some(
    (stop) => !Number.isFinite(stop.lat) || !Number.isFinite(stop.lng),
  )
) {
  throw new Error(
    'Stop coordinates are unresolved. Review data/STOP_REVIEW.md, enter user choices in data/stop-selections.json, then run npm run data:select. The saved preview was not changed.',
  );
}
const directions = {};
for (const direction of ['SOUTHBOUND', 'NORTHBOUND']) {
  const stops =
    direction === 'SOUTHBOUND' ? stopData.stops : [...stopData.stops].reverse();
  const coordinates = stops
    .map((point) => `${point.lng},${point.lat}`)
    .join(';');
  const sourceUrl = `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false&continue_straight=false`;
  const response = await fetch(sourceUrl, {
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok)
    throw new Error(
      `OSRM HTTP ${response.status}. Existing route data was not changed.`,
    );
  const body = await response.json();
  if (
    body.code !== 'Ok' ||
    !body.routes?.[0] ||
    body.waypoints?.length !== stops.length
  )
    throw new Error(`Incomplete OSRM response for ${direction}.`);
  const road = body.routes[0];
  directions[direction] = {
    distanceKm: road.distance / 1000,
    geometry: road.geometry,
    waypoints: body.waypoints.map((point, index) => ({
      stopId: stops[index].id,
      inputLat: stops[index].lat,
      inputLng: stops[index].lng,
      snappedLat: point.location[1],
      snappedLng: point.location[0],
      snapDistanceMeters: point.distance,
      roadName: point.name,
    })),
    legs: road.legs.map((leg, index) => ({
      fromStopId: stops[index].id,
      toStopId: stops[index + 1].id,
      distanceMeters: leg.distance,
      osrmCarDurationSeconds: leg.duration,
    })),
    provenance: {
      provider: 'OSRM',
      sourceUrl,
      fetchedAt: new Date().toISOString(),
      profile: 'driving',
    },
  };
}
const route = {
  id: ROUTE_ID,
  name: 'Bhatkal–Kundapur',
  status: 'ready',
  fetchedAt: new Date().toISOString(),
  attribution: '© OpenStreetMap contributors, ODbL 1.0',
  endpoints: [stopData.stops[0], stopData.stops.at(-1)].map(
    ({ id, name, lat, lng, provenance }) => ({
      id,
      name,
      lat,
      lng,
      provenance,
    }),
  ),
  geometry: directions.SOUTHBOUND.geometry,
  distanceKm: directions.SOUTHBOUND.distanceKm,
  directions,
  stopDataHash: createHash('sha256')
    .update(
      JSON.stringify(
        stopData.stops.map(({ id, lat, lng }) => ({ id, lat, lng })),
      ),
    )
    .digest('hex'),
  provenance: {
    coordinateProvider: 'OpenStreetMap',
    routingProvider: 'OSRM',
    stopList: 'confirmed-stop-list.json',
    selectedStops: 'stops.json',
    note: 'Road routes visit all user-selected stops in order. Northbound is routed independently through the reversed stop sequence to account for one-way roads. Car durations are source metadata, not bus calibration or ETA.',
  },
};
const directionalStops = validateSeedData(route, stopData, confirmed);
for (const stop of stopData.stops) {
  const south = directionalStops.find(
    (point) => point.id === stop.id && point.direction === 'SOUTHBOUND',
  );
  const north = directionalStops.find(
    (point) => point.id === stop.id && point.direction === 'NORTHBOUND',
  );
  stop.distance_from_start_km = south.distance_from_start_km;
  stop.direction_distances_from_start_km = {
    SOUTHBOUND: south.distance_from_start_km,
    NORTHBOUND: north.distance_from_start_km,
  };
}
const increases = stopData.stops
  .slice(1)
  .filter((stop, index) => stop.lat > stopData.stops[index].lat + 0.001);
if (increases.length)
  console.warn(
    `Selected sequence includes northward sections before ${increases.map((stop) => stop.name).join(', ')}. The user-confirmed order was preserved.`,
  );
await writeFile(
  new URL('stops.json', dataDirectory),
  JSON.stringify(stopData, null, 2) + '\n',
);
await writeFile(
  new URL('route.json', dataDirectory),
  JSON.stringify(route, null, 2) + '\n',
);
console.log(
  `Saved both directions through ${stopData.stops.length} selected stops: south ${route.distanceKm.toFixed(2)} km, north ${directions.NORTHBOUND.distanceKm.toFixed(2)} km. No database records were changed.`,
);
