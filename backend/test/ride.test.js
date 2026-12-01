import test from 'node:test';
import assert from 'node:assert/strict';
import { rideProgress } from '../../shared/ride.js';

test('reverse rides count served stops and skip stops the bus passes', () => {
  const stops = ['kundapur', 'trasi', 'purvarga', 'bhatkal'].map(
    (id, index) => ({
      id,
      distance_from_start_km: index * 10,
    }),
  );
  const ride = { from: 'kundapur', to: 'bhatkal' };
  const bus = {
    status: 'RUNNING',
    skippedStopIds: ['purvarga'],
    distanceAlongRouteKm: 3,
  };
  const first = rideProgress(stops, bus, ride);
  assert.equal(first.next.id, 'trasi');
  assert.equal(first.remaining, 2);
  assert.equal(first.alertDue, false);
  const dwell = rideProgress(
    stops,
    { ...bus, distanceAlongRouteKm: 10.001, dwellingStopId: 'trasi' },
    ride,
  );
  assert.equal(dwell.next.id, 'bhatkal');
  assert.equal(dwell.alertDue, false);
  const lastLeg = rideProgress(
    stops,
    { ...bus, distanceAlongRouteKm: 11 },
    ride,
  );
  assert.equal(lastLeg.next.id, 'bhatkal');
  assert.equal(lastLeg.remaining, 1);
  assert.equal(lastLeg.alertDue, true);
  assert.equal(
    rideProgress(stops, bus, { ...ride, to: 'purvarga' }).state,
    'unavailable',
  );
});
