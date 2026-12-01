import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFleetRoute } from '../src/simulation/route.js';
import { customStop, withCustomStops } from '../src/simulation/custom-stops.js';
import { ProviderEngine } from '../src/gps/provider-engine.js';
import { applyControl } from '../src/gps/controls.js';
import { evaluateProfile } from '../src/simulation/profile.js';
const route = await loadFleetRoute();
const engine = () =>
  new ProviderEngine({ route, seed: 'admin-checks', epochMs: 1800000000000 });
test('custom stops validate spacing and name, reverse correctly and apply service-specific dwell', () => {
  const spec = { name: 'Demo halt', distanceKm: 5, services: ['ORDINARY'] };
  const stop = customStop(route, spec);
  const revised = withCustomStops(route, [stop]);
  assert.throws(
    () => customStop(revised, { ...spec, name: 'demo HALT', distanceKm: 7 }),
    /unique/,
  );
  assert.throws(
    () => customStop(revised, { ...spec, name: 'Nearby', distanceKm: 5.2 }),
    /300/,
  );
  for (const shape of Object.values(revised.directions))
    assert.ok(
      shape.stops
        .slice(1)
        .every(
          (s, i) =>
            s.distance_from_start_km > shape.stops[i].distance_from_start_km,
        ),
    );
  assert.deepEqual(
    revised.directions.SOUTHBOUND.stops.map((s) => s.id).reverse(),
    revised.directions.NORTHBOUND.stops.map((s) => s.id),
  );
  const sim = engine();
  applyControl(sim, 'stops', { stops: [stop] });
  for (const bus of sim.buses)
    assert.equal(
      bus.profile.chunks.some((c) => c.dwellingStopId === stop.id),
      bus.serviceType === 'ORDINARY',
    );
  applyControl(sim, 'stops', { stops: [] });
  assert.equal(sim.route.directions.SOUTHBOUND.stops.length, 9);
});
test('overrides preserve road position, update both directions and reset to seeded trip time', () => {
  const sim = engine(),
    bus = sim.buses.find((b) => b.status === 'RUNNING'),
    original = bus.tripMinutes;
  const km = () =>
    evaluateProfile(bus.profile, bus.progress).distanceAlongRouteKm;
  const before = km();
  applyControl(sim, 'bus-speed', { busId: bus.busId, minutes: 70 });
  assert.ok(Math.abs(km() - before) < 0.00001);
  assert.equal(bus.profile.tripMs, 4200000);
  applyControl(sim, 'bus-speed', { busId: bus.busId, kmh: 50 });
  assert.ok(
    Math.abs(Math.max(...bus.profile.chunks.map((c) => c.speedKmh)) - 50) <
      0.001,
  );
  applyControl(sim, 'bus-speed', { busId: bus.busId, reset: true });
  assert.equal(bus.tripMinutes, original);
});
test('delays target running buses, selected waiting bus and road segment', () => {
  const sim = engine(),
    setup = { type: 'CUSTOM', reason: 'Demo delay', minutes: 8, factor: 0 };
  applyControl(sim, 'automatic', { value: false });
  applyControl(sim, 'delay', { ...setup, scope: 'all' });
  sim.advance(1);
  assert.ok(
    sim.buses.every((b) => Boolean(b.incident) === (b.status === 'RUNNING')),
  );
  applyControl(sim, 'clear', {});
  const waiting = sim.buses.find((b) => b.status === 'WAITING_AT_TERMINAL');
  applyControl(sim, 'delay', { ...setup, scope: 'bus', busId: waiting.busId });
  assert.equal(waiting.incident.reason, 'Demo delay');
  applyControl(sim, 'delay', {
    ...setup,
    scope: 'segment',
    from: 'yedthere',
    to: 'byndoor',
  });
  assert.ok(
    sim.buses.some((b) => b.status === 'RUNNING' && b.incidents.length),
  );
  sim.advance(waiting.departure - sim.now + 1);
  assert.equal(waiting.status, 'RUNNING');
});
