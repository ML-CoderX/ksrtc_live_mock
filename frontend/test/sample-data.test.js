import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getSampleStops,
  getSampleSnapshot,
  sampleBuses,
} from './fixtures/sampleData.js';
import { projectSnapshot, stopState } from '../src/lib/lineView.js';
import { getFreshness } from '../src/lib/journey.js';
import { messages, passengerTime, t } from '../../shared/i18n.js';

test('three explicit KSRTC samples cover Fresh, Delayed and Stale', () => {
  assert.equal(sampleBuses.length, 3);
  assert.deepEqual(
    new Set(sampleBuses.map((bus) => bus.operatorType)),
    new Set(['KSRTC']),
  );
  assert.deepEqual(
    new Set(sampleBuses.map((bus) => bus.freshness)),
    new Set(['Fresh', 'Delayed', 'Stale']),
  );
  for (const direction of ['SOUTHBOUND', 'NORTHBOUND']) {
    const stops = getSampleStops(direction);
    for (const bus of sampleBuses) {
      const snapshot = getSampleSnapshot(bus.id, direction);
      const projected = projectSnapshot(stops, snapshot.position);
      assert.ok(projected);
      assert.equal(
        getFreshness(snapshot.updatedAt, snapshot.referenceTime).state,
        bus.freshness,
      );
      assert.ok(
        Math.abs(projected.distanceKm - snapshot.distanceAlongRouteKm) <
          0.000001,
      );
    }
  }
});
test('reverse order retains 9 passenger stops, excludes the toll landmark and retains zero-based distances', () => {
  const south = getSampleStops('SOUTHBOUND');
  const north = getSampleStops('NORTHBOUND');
  assert.equal(south.length, 9);
  assert.ok(!south.some((stop) => stop.id === 'shiroor-toll'));
  assert.deepEqual(
    north.map((stop) => stop.id),
    south.map((stop) => stop.id).reverse(),
  );
  assert.equal(north[0].distance_from_start_km, 0);
  assert.ok(
    north.every(
      (stop, index) =>
        index === 0 ||
        stop.distance_from_start_km > north[index - 1].distance_from_start_km,
    ),
  );
});
test('all required stop states exist; invalid source positions produce no marker', () => {
  const stops = getSampleStops('SOUTHBOUND');
  const snapshot = getSampleSnapshot(sampleBuses[0].id, 'SOUTHBOUND');
  assert.deepEqual(
    new Set(
      stops.map((stop, index) => stopState(stop, index, stops, snapshot)),
    ),
    new Set(['start', 'passed', 'notStopping', 'next', 'upcoming', 'end']),
  );
  assert.equal(
    projectSnapshot(stops, {
      lastStopId: 'unknown',
      nextStopId: stops[1].id,
      progressPercent: 50,
    }),
    null,
  );
  assert.equal(
    projectSnapshot(stops, { ...snapshot.position, progressPercent: 101 }),
    null,
  );
  assert.equal(projectSnapshot(stops, null), null);
});
test('stale fixtures never move across sample frames or expose ETA ranges', () => {
  const first = getSampleSnapshot('sample-stale', 'SOUTHBOUND', 0);
  const second = getSampleSnapshot('sample-stale', 'SOUTHBOUND', 1);
  assert.deepEqual(first.position, second.position);
  assert.equal(first.etaRange, null);
  const fresh = getSampleSnapshot('sample-ksrtc-fast', 'SOUTHBOUND').etaRange;
  const delayed = getSampleSnapshot('sample-ordinary', 'SOUTHBOUND').etaRange;
  assert.ok(
    delayed.maxMinutes - delayed.minMinutes >
      fresh.maxMinutes - fresh.minMinutes,
  );
});
test('draft Kannada covers the catalog and keeps the same interpolation fields', () => {
  assert.deepEqual(
    Object.keys(messages.kn).sort(),
    Object.keys(messages.en).sort(),
  );
  const variables = (copy) =>
    [...copy.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const [key, english] of Object.entries(messages.en)) {
    assert.ok(messages.kn[key] && !messages.kn[key].includes('TODO'), key);
    assert.deepEqual(variables(messages.kn[key]), variables(english), key);
  }
  assert.match(t('plannerHeading', {}, 'kn'), /[\u0C80-\u0CFF]/);
  assert.equal(
    t('onboardArrived', { stop: 'Shiroor' }, 'kn'),
    'ಶಿರೂರು ನಿಲ್ದಾಣವನ್ನು ತಲುಪಿದ್ದೀರಿ.',
  );
  assert.match(
    t('incidentDelay', { reason: 'Road blockage ahead' }, 'kn'),
    /ಮುಂದೆ/,
  );
  assert.match(
    t('incidentDelay', { reason: 'Custom incident' }, 'kn'),
    /Custom incident/,
  );
  assert.equal(passengerTime('13:05', true, 'kn'), '1:05 ಅಪರಾಹ್ನ');
  assert.equal(passengerTime('13:05'), '1:05 pm');
  assert.equal(passengerTime('00:00'), '12:00 am');
});
