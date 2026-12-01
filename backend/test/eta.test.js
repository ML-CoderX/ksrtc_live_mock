import test from 'node:test';
import assert from 'node:assert/strict';
import { etaRange, arrivalOffset } from '../src/simulation/eta.js';
test('ETA bounds include uncertainty and known stopped incident time', () => {
  assert.deepEqual(etaRange(10 * 60000), { minMinutes: 9, maxMinutes: 12 });
  assert.deepEqual(
    etaRange(10 * 60000, { remainingMinutes: 5, stopped: true }),
    { minMinutes: 13, maxMinutes: 23 },
  );
});
test('arrival offsets include preceding dwell time', () => {
  const profile = {
    tripMs: 150000,
    chunks: [
      { fromKm: 0, toKm: 1, startMs: 0, endMs: 60000 },
      { fromKm: 1, toKm: 1, startMs: 60000, endMs: 90000 },
      { fromKm: 1, toKm: 2, startMs: 90000, endMs: 150000 },
    ],
  };
  assert.equal(arrivalOffset(profile, 1.5), 120000);
});
