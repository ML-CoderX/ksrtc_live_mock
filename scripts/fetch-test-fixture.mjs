import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { validateSeedData } from '../backend/src/db/seed-data.js';

// This is explicitly a TWO-TERMINAL test fixture, never data/route.json or the production seed input.
const candidates = JSON.parse(
  await readFile(
    new URL('../data/stop-candidates.json', import.meta.url),
    'utf8',
  ),
).candidates;
const definitions = [
  ['bhatkal-ksrtc', 'Bhatkal Bus Stand (KSRTC stand)', 'C01'],
  ['kundapur-ksrtc', 'Kundapur Bus Stand (KSRTC stand)', 'C24'],
];
const stopData = {
  routeId: 'bhatkal-kundapur',
  status: 'ready',
  stops: definitions.map(([id, name, code], index) => {
    const point = candidates.find((candidate) => candidate.code === code);
    return {
      id,
      name,
      sequence: index + 1,
      lat: point.lat,
      lng: point.lng,
      provenance: {
        provider: 'OpenStreetMap',
        osmType: point.osmType,
        osmId: point.osmId,
        sourceUrl: point.sourceUrl,
        fetchedAt: point.fetchedAt,
        selection: 'exact-osm-transit',
        requiresConfirmation: false,
      },
    };
  }),
};
const confirmed = {
  stops: stopData.stops.map(({ id, name }) => ({ id, name })),
};
const directions = {};
for (const direction of ['SOUTHBOUND', 'NORTHBOUND']) {
  const points =
    direction === 'SOUTHBOUND' ? stopData.stops : [...stopData.stops].reverse();
  const coords = points.map((point) => `${point.lng},${point.lat}`).join(';');
  const sourceUrl = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false&continue_straight=false`;
  const response = await fetch(sourceUrl, {
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`OSRM HTTP ${response.status}`);
  const body = await response.json();
  if (body.code !== 'Ok') throw new Error('OSRM test fixture lookup failed.');
  const road = body.routes[0];
  directions[direction] = {
    geometry: road.geometry,
    distanceKm: road.distance / 1000,
    waypoints: body.waypoints.map((point, index) => ({
      stopId: points[index].id,
      inputLat: points[index].lat,
      inputLng: points[index].lng,
      snappedLat: point.location[1],
      snappedLng: point.location[0],
      snapDistanceMeters: point.distance,
    })),
    legs: road.legs.map((leg, index) => ({
      fromStopId: points[index].id,
      toStopId: points[index + 1].id,
      distanceMeters: leg.distance,
      osrmCarDurationSeconds: leg.duration,
    })),
    provenance: {
      provider: 'OSRM',
      sourceUrl,
      fetchedAt: new Date().toISOString(),
    },
  };
}
const route = {
  id: 'bhatkal-kundapur',
  name: 'TWO-TERMINAL INTEGRATION TEST FIXTURE — not the full service route',
  status: 'ready',
  directions,
  geometry: directions.SOUTHBOUND.geometry,
  distanceKm: directions.SOUTHBOUND.distanceKm,
  stopDataHash: createHash('sha256')
    .update(
      JSON.stringify(
        stopData.stops.map(({ id, lat, lng }) => ({ id, lat, lng })),
      ),
    )
    .digest('hex'),
  provenance: {
    purpose: 'integration-test-only',
    coordinateProvider: 'OpenStreetMap',
    routingProvider: 'OSRM',
    attribution: '© OpenStreetMap contributors, ODbL 1.0',
  },
};
validateSeedData(route, stopData, confirmed);
await mkdir(new URL('../backend/test/fixtures/', import.meta.url), {
  recursive: true,
});
await writeFile(
  new URL('../backend/test/fixtures/terminal-route.json', import.meta.url),
  JSON.stringify(
    {
      purpose:
        'Two real OSM KSRTC endpoints only. Used exclusively in temporary test schemas. Never the passenger route or production seed.',
      route,
      stops: stopData,
      confirmed,
    },
    null,
    2,
  ) + '\n',
);
console.log(
  'Saved a source-backed two-terminal integration-test fixture. Production route and stops were not modified.',
);
