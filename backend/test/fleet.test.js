import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { fleetConfig } from '../src/simulation/config.js';
import {
  createFleetDefinitions,
  departureAfterArrival,
  phaseState,
} from '../src/simulation/fleet.js';
import { seededRandom } from '../src/simulation/random.js';
import {
  prepareGeometry,
  pointAtDistance,
} from '../src/simulation/geometry.js';
import {
  buildTripProfile,
  evaluateProfile,
} from '../src/simulation/profile.js';
import { loadFleetRoute, routeFromData } from '../src/simulation/route.js';
import { FleetSimulation } from '../src/simulation/engine.js';
import { attachFleetSockets } from '../src/socket/fleet.js';
import { createApp } from '../src/app.js';
import { readFile } from 'node:fs/promises';

const route = await loadFleetRoute();
const epoch = Date.parse('2026-11-06T08:00:00+05:30');
const make = (overrides = {}) =>
  new FleetSimulation({
    route,
    config: fleetConfig(overrides, {}),
    epochMs: epoch,
    wallNow: () => epoch,
  });

test('steady-state fleet: 22 KSRTC buses, 11 starting at each terminal and balanced current directions', () => {
  const simulation = make();
  const result = simulation.snapshot();
  assert.equal(result.summary.total, 22);
  for (const key of ['northbound', 'southbound'])
    assert.equal(result.summary[key], 11);
  for (const terminal of ['bhatkal', 'kundapur'])
    assert.equal(
      result.buses.filter((bus) => bus.startingTerminal === terminal).length,
      11,
    );
  assert.ok(result.buses.every((bus) => bus.operatorType === 'KSRTC'));
  assert.deepEqual(
    result.buses.map((bus) => bus.number),
    Array.from(
      { length: 22 },
      (_, index) => `KSRTC-${String(index + 1).padStart(2, '0')}`,
    ),
  );
  assert.equal(
    result.stops.SOUTHBOUND.length,
    route.directions.SOUTHBOUND.stops.length,
  );
  assert.ok(result.summary.running > 0 && result.summary.waiting > 0);
  const running = result.buses.filter((bus) => bus.status === 'RUNNING');
  assert.ok(
    running.every(
      (bus) => bus.progressPercent > 0 && bus.progressPercent < 100,
    ),
  );
  assert.equal(
    new Set(simulation.fleet.map((bus) => bus.phaseOffsetMs / bus.cycleMs))
      .size,
    22,
    'No two buses share a cycle phase. Waiting buses naturally share the physical terminal coordinate.',
  );
  assert.equal(
    new Set(running.map((bus) => `${bus.lat.toFixed(7)},${bus.lng.toFixed(7)}`))
      .size,
    running.length,
  );
  assert.equal(result.timing.nominalCycleMinutes, 160);
  assert.equal(result.timing.headwayMinutes, 160 / 11);
  assert.equal(result.timing.secondGroupOffsetMinutes, 80 / 11);
});
test('each group is evenly phased and the opposite starting group is offset by half a headway', () => {
  const simulation = make();
  const definitions = createFleetDefinitions(simulation.config);
  for (const offset of [0, 11])
    for (let index = offset + 1; index < offset + 11; index++) {
      assert.ok(
        Math.abs(
          definitions[index].nominalPhaseFraction -
            definitions[index - 1].nominalPhaseFraction -
            1 / 11,
        ) < 1e-12,
      );
    }
  assert.equal(
    definitions[11].nominalPhaseFraction - definitions[0].nominalPhaseFraction,
    1 / 22,
  );
});
test('seeded calibration is reproducible and configurable without global random state', () => {
  assert.deepEqual(make().snapshot(), make().snapshot());
  assert.notDeepEqual(
    make({ SEED: 'different-seed' }).snapshot().buses,
    make().snapshot().buses,
  );
  const definitions = createFleetDefinitions(fleetConfig({}, {}));
  assert.ok(
    definitions.every(
      (bus) =>
        bus.tripMinutes >= 46 &&
        bus.tripMinutes <= 54 &&
        bus.layoverMinutes >= 27 &&
        bus.layoverMinutes <= 33,
    ),
  );
  const first = seededRandom('same');
  const second = seededRandom('same');
  assert.deepEqual(
    Array.from({ length: 100 }, first),
    Array.from({ length: 100 }, second),
  );
});
test('no-incident cycle is exactly 160 minutes with 50-minute legs and 30-minute layovers', () => {
  const simulation = make({
    TRIP_JITTER_MINUTES: 0,
    LAYOVER_JITTER_MINUTES: 0,
  });
  const before = simulation.snapshot().buses;
  simulation.advanceBy(160 * 60000);
  const after = simulation.snapshot().buses;
  for (const [index, bus] of before.entries()) {
    assert.equal(after[index].status, bus.status);
    assert.equal(after[index].direction, bus.direction);
    assert.ok(
      Math.abs(after[index].distanceAlongRouteKm - bus.distanceAlongRouteKm) <
        1e-8,
    );
    assert.equal(after[index].cycleNumber, bus.cycleNumber + 1);
  }
  const bus = simulation.fleet[0];
  assert.equal(phaseState(bus, 50 * 60000 - 1).status, 'RUNNING');
  assert.equal(phaseState(bus, 50 * 60000).status, 'WAITING_AT_TERMINAL');
  assert.equal(phaseState(bus, 80 * 60000).direction, 'SOUTHBOUND');
  assert.equal(phaseState(bus, 80 * 60000).status, 'RUNNING');
});
test('delay recovery shortens the terminal wait but never below ten minutes', () => {
  const minute = 60000;
  assert.equal(
    departureAfterArrival(50 * minute, 50 * minute, 30 * minute, 10 * minute),
    80 * minute,
  );
  assert.equal(
    departureAfterArrival(50 * minute, 65 * minute, 30 * minute, 10 * minute),
    80 * minute,
  );
  assert.equal(
    departureAfterArrival(50 * minute, 79 * minute, 30 * minute, 10 * minute),
    89 * minute,
  );
  assert.equal(
    departureAfterArrival(50 * minute, 45 * minute, 30 * minute, 10 * minute),
    80 * minute,
  );
  assert.throws(() => departureAfterArrival(0, 0, 5, 10));
});
test('distance interpolation stays on the saved polyline and respects endpoints', () => {
  const shape = route.directions.SOUTHBOUND;
  assert.deepEqual(pointAtDistance(shape, 0), {
    lat: shape.coordinates[0][1],
    lng: shape.coordinates[0][0],
  });
  const index = Math.floor(shape.coordinates.length / 2);
  const midpoint = pointAtDistance(
    shape,
    (shape.cumulative[index] + shape.cumulative[index + 1]) / 2,
  );
  assert.ok(
    Math.abs(
      midpoint.lat -
        (shape.coordinates[index][1] + shape.coordinates[index + 1][1]) / 2,
    ) < 1e-9,
  );
  assert.ok(
    Math.abs(
      midpoint.lng -
        (shape.coordinates[index][0] + shape.coordinates[index + 1][0]) / 2,
    ) < 1e-9,
  );
  assert.throws(() =>
    prepareGeometry({
      type: 'LineString',
      coordinates: [
        [0, 0],
        [0, 0],
      ],
    }),
  );
});
test('source-backed stop dwells and slower town zones are included in the 50-minute trip budget', async () => {
  const fixture = JSON.parse(
    await readFile(
      new URL('./fixtures/terminal-route.json', import.meta.url),
      'utf8',
    ),
  );
  const config = fleetConfig(
    { TRIP_JITTER_MINUTES: 0, LAYOVER_JITTER_MINUTES: 0 },
    {},
  );
  const bus = createFleetDefinitions(config)[0];
  const sourceRoute = routeFromData(fixture.route, fixture.stops);
  const directional = sourceRoute.directions.SOUTHBOUND;
  // A real OSM town reference and its measured distance projected onto the saved
  // test polyline exercise an intermediate dwell without changing production data.
  const point =
    route.directions.SOUTHBOUND.coordinates[
      Math.floor(route.directions.SOUTHBOUND.coordinates.length / 2)
    ];
  const testRoute = {
    ...directional,
    stops: [
      directional.stops[0],
      {
        id: 'test-intermediate-fixture',
        name: 'Test fixture only',
        distance_from_start_km: directional.lengthKm / 2,
        lat: point[1],
        lng: point[0],
      },
      directional.stops.at(-1),
    ],
  };
  const profile = buildTripProfile(testRoute, bus, 'SOUTHBOUND', config);
  assert.equal(profile.tripMs, 50 * 60000);
  assert.ok(profile.dwellMs >= 20000 && profile.dwellMs <= 40000);
  const dwell = profile.chunks.find((chunk) => chunk.dwellingStopId);
  assert.equal(evaluateProfile(profile, dwell.startMs + 1000).speedKmh, 0);
  const travel = profile.chunks.filter((chunk) => !chunk.dwellingStopId);
  assert.ok(
    Math.min(...travel.map((chunk) => chunk.speedKmh)) <
      Math.max(...travel.map((chunk) => chunk.speedKmh)),
  );
  assert.ok(
    Math.abs(
      profile.chunks.reduce(
        (sum, chunk) => sum + chunk.endMs - chunk.startMs,
        0,
      ) -
        50 * 60000,
    ) < 1e-6,
  );
});
test('large advances preserve ordered RUNNING → ARRIVED → WAITING transitions and turnarounds', () => {
  const simulation = make({
    TRIP_JITTER_MINUTES: 0,
    LAYOVER_JITTER_MINUTES: 0,
  });
  const events = [];
  simulation.on('bus:state', (event) => events.push(event));
  simulation.advanceBy(2 * 160 * 60000);
  const firstBus = events.filter(
    (event) => event.busId === simulation.fleet[0].id,
  );
  assert.equal(
    firstBus.filter((event) => event.status === 'ARRIVED').length,
    4,
  );
  for (const [index, event] of firstBus.entries())
    if (event.status === 'ARRIVED')
      assert.equal(firstBus[index + 1].status, 'WAITING_AT_TERMINAL');
  assert.ok(
    events.every(
      (event, index) => index === 0 || event.atMs >= events[index - 1].atMs,
    ),
  );
});
test('missing intermediate coordinates remain explicit: only two OSM preview endpoints are served', () => {
  if (route.status === 'town-center-preview') {
    assert.equal(route.directions.NORTHBOUND.stops.length, 2);
    assert.ok(route.warnings.length > 0);
    assert.ok(
      make()
        .snapshot()
        .buses.every((bus) => bus.nextStop.id.endsWith('town-reference')),
    );
  }
});
test('REST returns all 22 source-generated buses and consistent bus-ID errors without a network socket', async () => {
  const app = createApp({ simulation: make() });
  async function request(url) {
    const req = new IncomingMessage(new Socket());
    req.method = 'GET';
    req.url = url;
    req.headers = {};
    const res = new ServerResponse(req);
    return new Promise((resolve, reject) => {
      res.end = (body) =>
        resolve({ status: res.statusCode, body: JSON.parse(String(body)) });
      app.handle(req, res, reject);
    });
  }
  assert.equal((await request('/api/fleet')).body.summary.total, 22);
  assert.equal((await request('/api/buses')).body.data.length, 22);
  assert.equal(
    (await request('/api/buses/fleet-01')).body.data.busId,
    'fleet-01',
  );
  assert.equal((await request('/api/buses/not-a-bus')).status, 400);
  assert.equal((await request('/api/buses/fleet-99')).status, 404);
});
test('Socket layer sends snapshot first, then 22 updates per tick and a summary', () => {
  const simulation = make();
  const io = new EventEmitter();
  const emitted = [];
  io.to = (room) => ({
    emit: (event, body) => emitted.push({ room, event, body }),
  });
  const socket = new EventEmitter();
  socket.join = () => {};
  const originalEmit = socket.emit.bind(socket);
  socket.emit = (event, body) => {
    emitted.push({ event, body });
    return originalEmit(event, body);
  };
  const detach = attachFleetSockets(io, simulation);
  io.emit('connection', socket);
  assert.equal(emitted[0].event, 'route:snapshot');
  assert.equal(emitted[0].body.buses.length, 22);
  simulation.advanceBy(2000);
  assert.equal(
    emitted.filter((item) => item.event === 'bus:update').length,
    22,
  );
  assert.ok(emitted.some((item) => item.event === 'fleet:summary'));
  detach();
  assert.equal(simulation.listenerCount('tick'), 0);
});
test('configuration rejects unsupported speeds, invalid fleet sizes and negative budgets', () => {
  for (const overrides of [
    { FLEET_SIZE: 21 },
    { SPEED_MULTIPLIER: 2 },
    { STOP_DWELL_MAX_SECONDS: -1 },
    { ONE_WAY_MINUTES: 3 },
    { SEED: '' },
  ])
    assert.throws(() => fleetConfig(overrides, {}));
});
test('monotonic tick clock applies each supported multiplier once and ignores wall-clock jumps', () => {
  for (const speed of [1, 5, 10, 30]) {
    let clock = 0;
    let wall = epoch;
    const simulation = new FleetSimulation({
      route,
      config: fleetConfig({ SPEED_MULTIPLIER: speed }, {}),
      epochMs: epoch,
      monotonicNow: () => clock,
      wallNow: () => wall,
    });
    simulation.start();
    const timer = simulation.timer;
    simulation.start();
    assert.equal(simulation.timer, timer);
    clock = 2000;
    wall += 3600000;
    simulation.tick();
    assert.equal(simulation.elapsedMs, 2000 * speed);
    assert.equal(simulation.snapshot().updatedAt, new Date(wall).toISOString());
    simulation.stop();
    assert.equal(simulation.timer, null);
  }
});
