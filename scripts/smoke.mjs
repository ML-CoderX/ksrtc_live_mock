import assert from 'node:assert/strict';
import { config } from '../backend/src/config.js';

const base = config.apiOrigin;
const health = await fetch(base + '/health');
assert.equal((await health.json()).status, 'ok');
const vehicles = base + '/mock-gps/v1/vehicles';
assert.equal((await fetch(vehicles)).status, 401);
const authorized = await fetch(vehicles, {
  headers: { 'X-API-Key': process.env.GPS_API_KEY },
});
assert.equal(authorized.status, 200);
assert.equal((await authorized.json()).vehicles.length, 22);
const fleet = await (await fetch(base + '/api/fleet')).json();
assert.equal(new Set(fleet.buses.map((b) => b.busId)).size, 22);
const plan = await (
  await fetch(base + '/api/plan?from=shiroor&to=trasi&limit=3')
).json();
assert.ok(plan.results.length > 0 && plan.results.length <= 3);
const ranks = plan.results.map(
  (r) => r.pickup.minMinutes + r.pickup.maxMinutes,
);
assert.deepEqual(
  ranks,
  [...ranks].sort((a, b) => a - b),
);
console.log(
  'Health OK, provider authentication enforced, 22 devices ingested, planner results ranked.',
);
