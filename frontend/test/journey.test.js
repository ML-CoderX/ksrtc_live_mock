import test from 'node:test';
import assert from 'node:assert/strict';
import {
  projectJourney,
  getFreshness,
  STOP_ORIGIN,
  STOP_PITCH,
} from '../src/lib/journey.js';

const stops = [0, 2, 11, 25].map((distance, index) => ({
  id: `stop-${index}`,
  distance_from_start_km: distance,
}));
test('a bus is placed proportionally within the current unequal-length segment', () => {
  const projection = projectJourney(stops, 6.5);
  assert.equal(projection.lastIndex, 1);
  assert.equal(projection.nextIndex, 2);
  assert.equal(projection.segmentProgress, 0.5);
  assert.equal(projection.markerY, STOP_ORIGIN + STOP_PITCH * 1.5);
  assert.equal(projection.progressPercent, 26);
});
test('stop boundaries and the destination retain a valid single bus position', () => {
  assert.equal(projectJourney(stops, 2).lastIndex, 1);
  assert.equal(projectJourney(stops, 2).segmentProgress, 0);
  const destination = projectJourney(stops, 25);
  assert.equal(destination.complete, true);
  assert.equal(destination.nextIndex, null);
  assert.equal(destination.markerY, STOP_ORIGIN + 3 * STOP_PITCH);
  assert.equal(projectJourney(stops, 30).progressPercent, 100);
});
test('missing or invalid route distances do not fabricate a bus position', () => {
  assert.equal(projectJourney(stops, undefined), null);
  assert.equal(
    projectJourney([{ distance_from_start_km: null }, stops[1]], 1),
    null,
  );
  assert.equal(projectJourney([stops[0], stops[0]], 1), null);
  assert.equal(projectJourney([...stops].reverse(), 1), null);
});
test('freshness boundaries use source timestamps and support a frozen review clock', () => {
  const now = Date.parse('2026-11-05T08:15:00+05:30');
  for (const [seconds, state] of [
    [29, 'Fresh'],
    [30, 'Delayed'],
    [90, 'Delayed'],
    [91, 'Stale'],
  ]) {
    assert.deepEqual(
      getFreshness(new Date(now - seconds * 1000).toISOString(), now),
      { state, ageSeconds: seconds },
    );
  }
  assert.equal(getFreshness(null, now).state, 'Stale');
});
