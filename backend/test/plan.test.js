import test from 'node:test';
import assert from 'node:assert/strict';
import { planJourney } from '../src/api/plan.js';

const now = Date.parse('2026-11-09T05:30:00Z');
const timestamp = new Date(now).toISOString();
const south = ['origin', 'pickup', 'dropoff', 'terminal'];
const stops = (ids) =>
  ids.map((id, index) => ({
    id,
    name: id,
    distance_from_start_km: index * 10,
  }));
const range = (minutes) => ({
  scheduled: '11:00',
  etaRange: { minMinutes: minutes, maxMinutes: minutes + 2 },
});
function bus(busId, pickup, changes = {}) {
  return {
    busId,
    number: busId,
    operatorType: 'KSRTC',
    serviceType: 'ORDINARY',
    direction: 'SOUTHBOUND',
    status: 'RUNNING',
    distanceAlongRouteKm: 5,
    updatedAt: timestamp,
    simulatedAt: timestamp,
    stopTimes: { pickup: range(pickup), dropoff: range(pickup + 10) },
    ...changes,
  };
}
const snapshot = (buses) => ({
  buses,
  stops: { SOUTHBOUND: stops(south), NORTHBOUND: stops([...south].reverse()) },
});
const query = { from: 'pickup', to: 'dropoff' };

test('planner ranks boarding, travelling and delayed buses and excludes passed, skipped and stale buses', () => {
  const plan = planJourney(
    snapshot([
      bus('passed', 0, { distanceAlongRouteKm: 10.05 }),
      bus('skip-destination', 0, {
        skippedStopIds: ['dropoff'],
        serviceType: 'FAST',
      }),
      bus('stale', 0, { updatedAt: new Date(now - 91000).toISOString() }),
      bus('opposite', 0, { direction: 'NORTHBOUND' }),
      bus('puncture', 12, {
        incident: { reason: 'Tyre puncture, changing tyre' },
      }),
      bus('waiting', 15, {
        status: 'WAITING_AT_TERMINAL',
        distanceAlongRouteKm: 0,
        actualDepartureAt: timestamp,
      }),
      bus('moving', 4),
      bus('boarding', 0, {
        distanceAlongRouteKm: 10.12,
        dwellingStopId: 'pickup',
      }),
    ]),
    query,
    now,
  );
  assert.deepEqual(
    plan.results.map((option) => option.busId),
    ['boarding', 'moving', 'puncture'],
  );
  assert.equal(plan.results[0].state, 'AT_STOP');
  assert.equal(plan.results[0].pickup.maxMinutes, 0);
  assert.equal(plan.results[2].incident.reason, 'Tyre puncture, changing tyre');
  assert.equal(plan.results[1].arrival.estimatedStart, '11:14');
});

test('planner validates stop order against an explicit direction and supports the return journey', () => {
  const northbound = bus('waiting', 6, {
    direction: 'NORTHBOUND',
    status: 'WAITING_AT_TERMINAL',
    distanceAlongRouteKm: 0,
    actualDepartureAt: timestamp,
    updatedAt: new Date(now - 40000).toISOString(),
  });
  const source = snapshot([northbound]);
  assert.equal(
    planJourney(source, { from: 'pickup', to: 'pickup' }, now).error.code,
    'SAME_STOP',
  );
  assert.equal(
    planJourney(source, { ...query, direction: 'NORTHBOUND' }, now).error.code,
    'REVERSED_STOPS',
  );
  const reverse = planJourney(
    source,
    { from: query.to, to: query.from, limit: '1' },
    now,
  );
  assert.equal(reverse.direction, 'NORTHBOUND');
  assert.equal(reverse.results[0].state, 'WAITING');
  assert.equal(reverse.results[0].departureAt, timestamp);
  assert.equal(reverse.results[0].pickup.minMinutes, 14);
  assert.deepEqual(planJourney(source, query, now).results, []);
});

test('the next eligible options replace missed trips before the result limit', () => {
  const buses = [1, 2, 3, 4, 5].map((index) =>
    bus('bus-' + index, index, { tripId: 'trip-' + index }),
  );
  const source = snapshot(buses);
  const plan = planJourney(
    source,
    { ...query, excludeTrip: ['trip-1', 'trip-3'] },
    now,
  );
  assert.deepEqual(
    plan.results.map((option) => option.tripId),
    ['trip-2', 'trip-4', 'trip-5'],
  );
  assert.equal(plan.from.id, query.from);
  assert.equal(plan.to.id, query.to);

  const laterTrip = snapshot([{ ...buses[0], tripId: 'returning-trip' }]);
  const returning = planJourney(
    laterTrip,
    { ...query, excludeTrip: 'trip-1' },
    now,
  );
  assert.equal(returning.results[0].busId, 'bus-1');
  assert.deepEqual(
    planJourney(snapshot([buses[0]]), { ...query, excludeTrip: 'trip-1' }, now)
      .results,
    [],
  );
});
