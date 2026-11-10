import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadFleetRoute, routeFromData } from '../src/simulation/route.js';
import { buildTripProfile } from '../src/simulation/profile.js';
import { fleetConfig } from '../src/simulation/config.js';
import { getSampleStops } from '../../frontend/test/fixtures/sampleData.js';
const route = await loadFleetRoute();
test('nine measured stops strictly increase in each sequence and reverse consistently', () => {
  for (const direction of ['SOUTHBOUND', 'NORTHBOUND']) {
    const stops = route.directions[direction].stops;
    assert.equal(stops.length, 9);
    assert.equal(stops[0].distance_from_start_km, 0);
    stops.forEach((stop, i) => {
      assert.equal(stop.sequence, i + 1);
      if (i)
        assert.ok(
          stop.distance_from_start_km > stops[i - 1].distance_from_start_km,
        );
    });
    const samples = getSampleStops(direction);
    stops.forEach((stop, i) =>
      assert.ok(
        Math.abs(
          stop.distance_from_start_km - samples[i].distance_from_start_km,
        ) < 1e-8,
      ),
    );
  }
  assert.deepEqual(
    route.directions.NORTHBOUND.stops.map((s) => s.id),
    route.directions.SOUTHBOUND.stops.map((s) => s.id).reverse(),
  );
});
test('duplicate distance fails loading instead of silently reordering', async () => {
  const read = async (name) =>
    JSON.parse(
      await readFile(
        new URL('../../data/' + name + '.json', import.meta.url),
        'utf8',
      ),
    );
  const data = await read('stops');
  data.stops[2].distance_from_start_km = data.stops[1].distance_from_start_km;
  assert.throws(() => routeFromData(awaitRoute, data), /strictly increasing/);
});
const awaitRoute = JSON.parse(
  await readFile(new URL('../../data/route.json', import.meta.url), 'utf8'),
);
test('Ordinary serves nine and Fast skips only Purvarga, with dwell inside 50 minutes', () => {
  for (const serviceType of ['FAST', 'ORDINARY']) {
    const profile = buildTripProfile(
      route.directions.SOUTHBOUND,
      { id: 'test', tripMinutes: 50, serviceType },
      'SOUTHBOUND',
      fleetConfig({}, {}),
    );
    assert.equal(profile.stops.length, serviceType === 'FAST' ? 8 : 9);
    assert.equal(
      profile.stops.some((s) => s.id === 'purvarga'),
      serviceType === 'ORDINARY',
    );
    assert.equal(profile.tripMs, 50 * 60000);
    assert.equal(profile.chunks.at(-1).endMs, 50 * 60000);
  }
});
