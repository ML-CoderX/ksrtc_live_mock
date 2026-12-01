import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { hashPin, verifyPin, validatePin } from '../src/db/pin.js';
import { buses, validateSeedData } from '../src/db/seed-data.js';

const fixture = JSON.parse(
  await readFile(
    new URL('./fixtures/terminal-route.json', import.meta.url),
    'utf8',
  ),
);
const clone = () => structuredClone(fixture);
test('northbound stops reverse the same physical stops and preserve each source', () => {
  const stops = validateSeedData(
    fixture.route,
    fixture.stops,
    fixture.confirmed,
  );
  const south = stops
    .filter((stop) => stop.direction === 'SOUTHBOUND')
    .sort((a, b) => a.sequence - b.sequence);
  const north = stops
    .filter((stop) => stop.direction === 'NORTHBOUND')
    .sort((a, b) => a.sequence - b.sequence);
  assert.deepEqual(
    north.map((stop) => stop.id),
    south.map((stop) => stop.id).reverse(),
  );
  assert.deepEqual(north[0].provenance, south.at(-1).provenance);
  assert.equal(south[0].distance_from_start_km, 0);
  assert.equal(north[0].distance_from_start_km, 0);
  assert.ok(
    Math.abs(
      south.at(-1).distance_from_start_km -
        fixture.route.directions.SOUTHBOUND.distanceKm,
    ) < 0.005,
  );
  assert.ok(
    Math.abs(
      north.at(-1).distance_from_start_km -
        fixture.route.directions.NORTHBOUND.distanceKm,
    ) < 0.005,
  );
});
test('unresolved coordinates, reordered stops, unapproved candidates and stale route fingerprints are rejected', () => {
  for (const mutate of [
    (data) => {
      data.stops.status = 'awaiting-coordinate-selection';
    },
    (data) => {
      data.stops.stops[0].lat = null;
    },
    (data) => {
      data.stops.stops.reverse();
    },
    (data) => {
      data.stops.stops[0].provenance.requiresConfirmation = true;
    },
    (data) => {
      delete data.stops.stops[0].provenance.requiresConfirmation;
    },
    (data) => {
      data.route.directions.NORTHBOUND.legs[0].fromStopId = 'wrong-stop';
    },
    (data) => {
      data.route.directions.NORTHBOUND.distanceKm += 1;
    },
    (data) => {
      data.stops.stops[0].lat += 0.0001;
    },
    (data) => {
      data.route.directions.NORTHBOUND.waypoints.reverse();
    },
    (data) => {
      data.route.directions.SOUTHBOUND.waypoints[0].snapDistanceMeters = 200;
    },
  ]) {
    const data = clone();
    mutate(data);
    assert.throws(() =>
      validateSeedData(data.route, data.stops, data.confirmed),
    );
  }
});
test('the seed fleet has 22 KSRTC buses, both directions and staggered departures', () => {
  assert.equal(
    buses.filter((bus) => bus.operatorId === 'demo-ksrtc').length,
    22,
  );
  assert.equal(
    buses.filter((bus) => bus.operatorId !== 'demo-ksrtc').length,
    0,
  );
  assert.equal(new Set(buses.map((bus) => bus.scheduledDeparture)).size, 22);
  assert.equal(new Set(buses.map((bus) => bus.direction)).size, 2);
  assert.deepEqual(
    new Set(
      buses
        .filter((bus) => bus.operatorId === 'demo-ksrtc')
        .map((bus) => bus.serviceType),
    ),
    new Set(['FAST', 'ORDINARY']),
  );
  assert.ok(
    buses.every((bus) => bus.tripMinutes >= 45 && bus.tripMinutes <= 60),
  );
});
test('PINs are salted, verifiable, reject wrong values and handle malformed hashes', async () => {
  const first = await hashPin('2468');
  const second = await hashPin('2468');
  assert.notEqual(first, second);
  assert.equal(await verifyPin('2468', first), true);
  assert.equal(await verifyPin('0000', first), false);
  assert.equal(await verifyPin('2468', 'scrypt$bad$bad'), false);
  assert.equal(await verifyPin('2468', first + '$extra'), false);
  assert.throws(() => validatePin('abc'));
});
