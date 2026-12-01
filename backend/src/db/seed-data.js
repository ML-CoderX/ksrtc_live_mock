import { routeFromData } from '../simulation/route.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createFleetDefinitions } from '../simulation/fleet.js';
import { fleetConfig } from '../simulation/config.js';

export const ROUTE_ID = 'bhatkal-kundapur';
export const operators = [
  { id: 'demo-ksrtc', name: 'KSRTC (simulated fleet)', type: 'KSRTC' },
];
// Same identities, service mix and calibration as the runtime fleet. These are
// demo assumptions, not an official operator fleet or timetable.
export const buses = createFleetDefinitions(fleetConfig({}, {})).map((bus) => {
  const minutes = Math.round(7 * 60 + bus.nominalDepartureOffsetMinutes);
  const scheduledDeparture = [Math.floor(minutes / 60) % 24, minutes % 60, 0]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
  return {
    id: bus.id,
    operatorId: 'demo-ksrtc',
    number: bus.number,
    serviceType: bus.serviceType,
    direction: bus.startingDirection,
    scheduledDeparture,
    tripMinutes: bus.tripMinutes,
  };
});

function coordinate(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function validateSeedData(route, stopData, confirmed) {
  if (
    route.status === 'provisional-projected-route' &&
    stopData.status === 'provisional'
  ) {
    assert.deepEqual(
      stopData.stops.map((s) => s.id),
      confirmed.stops.map((s) => s.id),
    );
    assert.equal(
      route.stopDataHash,
      createHash('sha256').update(JSON.stringify(stopData.stops)).digest('hex'),
      'Provisional route/stop fingerprint mismatch',
    );
    assert.ok(
      stopData.stops.every(
        (s) =>
          coordinate(s.lat, s.lng) &&
          s.provenance?.selection === 'auto-selected' &&
          s.provenance?.provisional === true,
      ),
    );
    const loaded = routeFromData(route, stopData);
    return ['SOUTHBOUND', 'NORTHBOUND'].flatMap((direction) =>
      loaded.directions[direction].stops.map((s) => ({
        ...stopData.stops.find((x) => x.id === s.id),
        ...s,
        direction,
      })),
    );
  }
  assert.equal(
    stopData.status,
    'ready',
    'Stop coordinates need review. See the route data section in README.md; no database writes were made.',
  );
  assert.equal(
    route.status,
    'ready',
    'The ready stop list requires a matching ready route.',
  );
  assert.equal(route.id, ROUTE_ID);
  assert.equal(stopData.routeId, ROUTE_ID);
  assert.equal(
    stopData.stops.length,
    confirmed.stops.length,
    'Every user-confirmed stop is required.',
  );
  assert.ok(confirmed.stops.length >= 2);
  assert.equal(
    new Set(confirmed.stops.map((s) => s.id)).size,
    confirmed.stops.length,
  );
  assert.deepEqual(
    stopData.stops.map((s) => s.id),
    confirmed.stops.map((s) => s.id),
    'Stop order differs from the confirmed list.',
  );
  assert.deepEqual(
    stopData.stops.map((s) => s.name),
    confirmed.stops.map((s) => s.name),
    'Stop names differ from the confirmed list.',
  );
  for (const [index, stop] of stopData.stops.entries()) {
    assert.equal(stop.sequence, index + 1);
    assert.ok(
      coordinate(stop.lat, stop.lng),
      `Missing or invalid coordinate: ${stop.name}`,
    );
    assert.equal(stop.provenance?.provider, 'OpenStreetMap');
    assert.ok(
      [
        'exact-osm-transit',
        'user-selected-osm-reference',
        'user-selected-osm-map-point',
      ].includes(stop.provenance.selection),
    );
    if (stop.provenance.selection === 'user-selected-osm-map-point') {
      const url = new URL(stop.provenance.sourceUrl);
      assert.ok(
        ['www.openstreetmap.org', 'openstreetmap.org'].includes(url.hostname),
      );
      assert.equal(url.protocol, 'https:');
      assert.ok(url.searchParams.has('mlat') && url.searchParams.has('mlon'));
      assert.ok(
        url.searchParams.get('mlat').trim() &&
          url.searchParams.get('mlon').trim(),
      );
      assert.equal(Number(url.searchParams.get('mlat')), stop.lat);
      assert.equal(Number(url.searchParams.get('mlon')), stop.lng);
    } else {
      assert.ok(['node', 'way', 'relation'].includes(stop.provenance.osmType));
      assert.ok(
        Number.isSafeInteger(stop.provenance.osmId) &&
          stop.provenance.osmId > 0,
      );
      assert.equal(
        stop.provenance.sourceUrl,
        `https://www.openstreetmap.org/${stop.provenance.osmType}/${stop.provenance.osmId}`,
      );
    }
    assert.equal(
      stop.provenance.requiresConfirmation,
      false,
      `Unconfirmed candidate: ${stop.name}`,
    );
  }
  assert.equal(
    route.stopDataHash,
    createHash('sha256')
      .update(
        JSON.stringify(
          stopData.stops.map(({ id, lat, lng }) => ({ id, lat, lng })),
        ),
      )
      .digest('hex'),
    'The route was generated for different coordinates. Regenerate the route for this stop list.',
  );
  for (const direction of ['SOUTHBOUND', 'NORTHBOUND']) {
    const road = route.directions?.[direction];
    assert.ok(road, `Missing road route for ${direction}.`);
    assert.ok(road.distanceKm > 0 && Number.isFinite(road.distanceKm));
    assert.equal(road.geometry?.type, 'LineString');
    assert.ok(road.geometry.coordinates.length >= 2);
    assert.ok(
      road.geometry.coordinates.every(([lng, lat]) => coordinate(lat, lng)),
    );
    const expected =
      direction === 'SOUTHBOUND'
        ? stopData.stops
        : [...stopData.stops].reverse();
    assert.deepEqual(
      road.waypoints.map((w) => w.stopId),
      expected.map((s) => s.id),
    );
    for (const [index, waypoint] of road.waypoints.entries()) {
      assert.equal(waypoint.inputLat, expected[index].lat);
      assert.equal(waypoint.inputLng, expected[index].lng);
      assert.ok(coordinate(waypoint.snappedLat, waypoint.snappedLng));
    }
    assert.deepEqual(road.geometry.coordinates[0], [
      road.waypoints[0].snappedLng,
      road.waypoints[0].snappedLat,
    ]);
    assert.deepEqual(road.geometry.coordinates.at(-1), [
      road.waypoints.at(-1).snappedLng,
      road.waypoints.at(-1).snappedLat,
    ]);
    assert.ok(
      road.waypoints.every(
        (w) =>
          Number.isFinite(w.snapDistanceMeters) &&
          w.snapDistanceMeters >= 0 &&
          w.snapDistanceMeters <= 150,
      ),
      'OSRM snapped a selected stop over 150 m away; review the access point.',
    );
    assert.equal(road.legs.length, expected.length - 1);
    for (const [index, leg] of road.legs.entries()) {
      assert.equal(leg.fromStopId, expected[index].id);
      assert.equal(leg.toStopId, expected[index + 1].id);
    }
    assert.ok(
      road.legs.every(
        (leg) => Number.isFinite(leg.distanceMeters) && leg.distanceMeters > 0,
      ),
    );
    assert.equal(road.provenance.provider, 'OSRM');
    assert.match(
      road.provenance.sourceUrl,
      /^https:\/\/router\.project-osrm\.org\/route\/v1\/driving\//,
    );
    assert.ok(
      Math.abs(
        road.legs.reduce((sum, leg) => sum + leg.distanceMeters, 0) -
          road.distanceKm * 1000,
      ) <= 5,
      'OSRM leg distances do not match total route distance.',
    );
  }
  assert.deepEqual(route.geometry, route.directions.SOUTHBOUND.geometry);
  assert.equal(route.distanceKm, route.directions.SOUTHBOUND.distanceKm);
  const distances = {};
  for (const direction of ['SOUTHBOUND', 'NORTHBOUND']) {
    const ordered =
      direction === 'SOUTHBOUND'
        ? stopData.stops
        : [...stopData.stops].reverse();
    let distanceKm = 0;
    distances[direction] = Object.fromEntries(
      ordered.map((stop, index) => {
        if (index > 0)
          distanceKm +=
            route.directions[direction].legs[index - 1].distanceMeters / 1000;
        return [stop.id, distanceKm];
      }),
    );
  }
  return stopData.stops
    .filter((stop) => stop.id !== 'shiroor-toll')
    .flatMap((stop, index, all) => [
      { ...stop, direction: 'SOUTHBOUND', sequence: index + 1 },
      { ...stop, direction: 'NORTHBOUND', sequence: all.length - index },
    ])
    .map((stop) => ({
      ...stop,
      distance_from_start_km: distances[stop.direction][stop.id],
    }));
}
