import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fleetBuses,
  lineSnapshot,
  visibleRoute,
  projectVisibleSnapshot,
} from '../src/lib/liveFleet.js';
import { getSampleStops, getSampleSnapshot } from './fixtures/sampleData.js';

test('collapsed Fast stops preserve the supplied physical position and combine segment distances', () => {
  const all = getSampleStops('SOUTHBOUND');
  const snapshot = getSampleSnapshot('sample-ksrtc-fast', 'SOUTHBOUND');
  const visible = visibleRoute(all, snapshot, false);
  assert.ok(visible.length < all.length);
  assert.ok(!visible.some((stop) => snapshot.skippedStopIds.includes(stop.id)));
  assert.equal(visibleRoute(all, snapshot, true).length, all.length);
  const projection = projectVisibleSnapshot(all, visible, snapshot.position);
  assert.ok(
    Math.abs(projection.distanceKm - snapshot.distanceAlongRouteKm) < 1e-9,
  );
  // Even if the bus's last source stop is hidden, distance is projected onto
  // the adjacent visible stops, never a made-up segment fraction.
  const skipped = all.findIndex((stop) =>
    snapshot.skippedStopIds.includes(stop.id),
  );
  const hiddenPosition = {
    lastStopId: all[skipped].id,
    nextStopId: all[skipped + 1].id,
    progressPercent: 35,
  };
  assert.ok(projectVisibleSnapshot(all, visible, hiddenPosition));
});

test('waiting terminal positions remain visible and invalid positions remain absent', () => {
  const stops = getSampleStops('NORTHBOUND');
  const position = {
    lastStopId: stops[0].id,
    nextStopId: stops[0].id,
    progressPercent: 0,
  };
  assert.equal(projectVisibleSnapshot(stops, stops, position).distanceKm, 0);
  assert.equal(
    projectVisibleSnapshot(stops, stops, { ...position, progressPercent: 10 }),
    null,
  );
});

test('live adapter preserves missing ETA, source position and real-time freshness', () => {
  const bus = {
    busId: 'fleet-01',
    serviceType: 'ORDINARY',
    direction: 'NORTHBOUND',
    status: 'RUNNING',
    routeDistanceKm: 50,
    distanceAlongRouteKm: 12,
    updatedAt: '2026-11-06T07:00:00Z',
    skippedStopIds: ['somewhere'],
  };
  const snapshot = lineSnapshot(bus);
  assert.equal(snapshot.etaRange, null);
  assert.deepEqual(snapshot.stopTimes, {});
  assert.deepEqual(snapshot.skippedStopIds, ['somewhere']);
  assert.equal(snapshot.distanceAlongRouteKm, 12);
  assert.equal(snapshot.remainingKm, 38);
  const fleet = {
    buses: [bus, { ...bus, busId: 'fleet-02', status: 'WAITING_AT_TERMINAL' }],
  };
  const now = Date.parse(bus.updatedAt) + 100000;
  assert.equal(
    fleetBuses(fleet, 'NORTHBOUND', 'running', now)[0].freshness,
    'Stale',
  );
  assert.equal(fleetBuses(fleet, 'NORTHBOUND', 'waiting', now).length, 1);
  assert.equal(fleetBuses(fleet, 'NORTHBOUND', 'delayed', now).length, 0);
  assert.equal(fleetBuses(fleet, 'SOUTHBOUND', 'all', now).length, 0);
});
