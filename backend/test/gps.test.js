import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { loadFleetRoute } from '../src/simulation/route.js';
import { createProvider } from '../src/gps/provider.js';
import { ProviderEngine } from '../src/gps/provider-engine.js';
import { MockGpsAdapter } from '../src/gps/adapter.js';
import { IngestionService, freshness } from '../src/gps/ingestion.js';
import { PROVIDER } from '../src/gps/identity.js';
import { receiveBatch } from '../src/gps/feed.js';
const route = await loadFleetRoute(),
  epochMs = Date.parse('2026-11-07T01:30:00Z');
const key = 'test-only-key-at-least-16';

test('a terminal layover uses the upcoming trip identity through departure', () => {
  const engine = new ProviderEngine({ route, epochMs });
  const bus = engine.buses.find(
    ({ status }) => status === 'WAITING_AT_TERMINAL',
  );
  const initialTrip = bus.tripId;
  engine.advance(bus.departure - engine.now + 1);
  assert.equal(bus.status, 'RUNNING');
  assert.equal(bus.tripId, initialTrip);
  // Disable new incidents and clear scheduled ones for a deterministic turnaround.
  engine.automatic = false;
  bus.incidents = [];
  engine.advance(bus.profile.tripMs);
  assert.equal(bus.status, 'WAITING_AT_TERMINAL');
  assert.notEqual(bus.tripId, initialTrip);
  const returnTrip = bus.tripId;
  engine.advance(bus.departure - engine.now + 1);
  assert.equal(bus.status, 'RUNNING');
  assert.equal(bus.tripId, returnTrip);
});

test('disconnect ages the last accepted fix, reconnect accepts only current deliveries', async (t) => {
  const h = await harness(t);
  const feed = { enabled: true, log: [], receipts: [] };
  const first = await h.adapter.poll();
  await receiveBatch(h.ingestion, feed, first, epochMs);
  feed.enabled = false;
  h.provider.engine.advance(60000);
  h.provider.capture();
  const skipped = await h.adapter.poll(first.nextSeq);
  for (const [age, expected] of [
    [31000, 'Delayed'],
    [91000, 'Stale'],
    [121000, 'Stale'],
  ]) {
    h.setReal(epochMs + age);
    await receiveBatch(h.ingestion, feed, skipped, epochMs + age);
    assert.ok(
      h.ingestion
        .snapshot()
        .buses.every(
          (b) =>
            b.freshness.state === expected &&
            b.freshness.offline === age > 120000,
        ),
    );
  }
  assert.equal(h.saved.length, 22);
  feed.enabled = true;
  h.provider.engine.advance(60000);
  h.provider.capture();
  await receiveBatch(
    h.ingestion,
    feed,
    await h.adapter.poll(skipped.nextSeq),
    epochMs + 122000,
  );
  assert.ok(
    h.ingestion.snapshot().buses.every((b) => b.freshness.state === 'Fresh'),
  );
  assert.equal(h.saved.length, 44);
});

async function harness(t) {
  const provider = createProvider({
    route,
    key,
    epochMs,
    imperfections: false,
  });
  const server = createServer(provider.app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    provider.stop();
    server.closeAllConnections();
    server.close();
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const adapter = new MockGpsAdapter({ baseUrl, key });
  const saved = [];
  const store = {
    load: async () => [],
    save: async (row) => {
      saved.push(row);
      return true;
    },
  };
  let real = epochMs;
  const ingestion = new IngestionService({ route, store, now: () => real });
  const vehicles = await adapter.vehicles();
  await ingestion.initialize(
    vehicles.vehicles,
    vehicles.speedMultiplier,
    vehicles.seed,
  );
  return {
    provider,
    adapter,
    ingestion,
    saved,
    baseUrl,
    setReal: (value) => {
      real = value;
    },
  };
}
test('HTTP adapter contract: auth, 22 vehicles, packet cursor, stream identity and ingested projections', async (t) => {
  const h = await harness(t);
  assert.equal((await fetch(h.baseUrl + '/vehicles')).status, 401);
  assert.equal(
    (
      await fetch(h.baseUrl + '/positions?since=-1', {
        headers: { 'X-API-Key': key },
      })
    ).status,
    400,
  );
  const batch = await h.adapter.poll();
  assert.equal(batch.packets.length, 22);
  assert.equal((await h.adapter.poll(batch.nextSeq)).packets.length, 0);
  await h.ingestion.ingest(batch.packets);
  assert.equal(h.saved.length, 22);
  assert.equal(h.ingestion.snapshot().buses.length, 22);
  for (const bus of h.ingestion.snapshot().buses) {
    assert.equal(bus.provider, PROVIDER);
    assert.ok(
      bus.position.progressPercent >= 0 && bus.position.progressPercent <= 100,
    );
    assert.ok(
      bus.distanceAlongRouteKm >= 0 &&
        bus.distanceAlongRouteKm <= bus.routeDistanceKm,
    );
    assert.equal(bus.skippedStopIds.length, bus.serviceType === 'FAST' ? 1 : 0);
    assert.ok(bus.etaRange.maxMinutes > bus.etaRange.minMinutes);
  }
  const controller = new AbortController();
  const stream = await fetch(h.baseUrl + '/stream', {
    headers: { 'X-API-Key': key },
    signal: controller.signal,
  });
  const reader = stream.body.getReader();
  assert.match(
    new TextDecoder().decode((await reader.read()).value),
    /Demo GPS Provider/,
  );
  controller.abort();
});
test('ingestion rejects duplicates, older sequences/timestamps, invalid fixes and off-route coordinates', async (t) => {
  const h = await harness(t);
  const p = (await h.adapter.poll()).packets[0];
  await h.ingestion.ingest([
    p,
    p,
    { ...p, packetSeq: p.packetSeq - 1 },
    {
      ...p,
      packetSeq: p.packetSeq + 1,
      ts: new Date(epochMs - 1).toISOString(),
    },
    { ...p, packetSeq: p.packetSeq + 2, gpsFix: false },
    { ...p, packetSeq: p.packetSeq + 3, lat: 0, lng: 0 },
  ]);
  assert.equal(h.saved.length, 1);
  assert.equal(h.ingestion.metrics.duplicates, 1);
  assert.equal(h.ingestion.metrics.outOfOrder, 2);
  assert.equal(h.ingestion.metrics.invalid, 2);
  h.setReal(epochMs + 91000);
  assert.equal(h.ingestion.snapshot().buses[0].freshness.state, 'Stale');
  h.setReal(epochMs + 121000);
  assert.equal(h.ingestion.snapshot().summary.offline, 1);
  assert.equal(freshness(p.ts, epochMs + 30000).state, 'Delayed');
});
test('DB failure never publishes or consumes a packet; retry persists once', async (t) => {
  const h = await harness(t),
    p = (await h.adapter.poll()).packets[0];
  h.ingestion.store.save = async () => {
    throw new Error('DB down');
  };
  await assert.rejects(h.ingestion.ingest([p]), /DB down/);
  assert.equal(h.ingestion.latest.size, 0);
  h.ingestion.store.save = async () => true;
  await h.ingestion.ingest([p]);
  assert.equal(h.ingestion.latest.size, 1);
});
test('known stopped incidents widen ETA and emit lifecycle events without inventing movement', async (t) => {
  const h = await harness(t);
  const packets = (await h.adapter.poll()).packets;
  const p = packets.find((p) => p.status === 'RUNNING');
  await h.ingestion.ingest([p]);
  const before = h.ingestion.latest.get(p.deviceId).state;
  const events = [];
  h.ingestion.on('incident:started', (v) => events.push(v));
  h.ingestion.on('incident:cleared', (v) => events.push(v));
  await h.ingestion.ingest([
    {
      ...p,
      packetSeq: p.packetSeq + 100,
      status: 'HALTED',
      speedKmh: 0,
      eventCode: 'PUNCTURE',
      incident: {
        type: 'PUNCTURE',
        reason: 'Tyre puncture, changing tyre',
        since: p.ts,
        remainingMinutes: 15,
        stopped: true,
        factor: 0,
      },
    },
  ]);
  const after = h.ingestion.latest.get(p.deviceId).state;
  assert.equal(before.distanceAlongRouteKm, after.distanceAlongRouteKm);
  assert.ok(after.etaRange.maxMinutes >= before.etaRange.maxMinutes + 15);
  await h.ingestion.ingest([{ ...p, packetSeq: p.packetSeq + 101 }]);
  assert.equal(events.length, 2);
});
test('provider state machine is reproducible, incidents cap delay and recovery preserves minimum layover', () => {
  const a = new ProviderEngine({ route, seed: 'repeat', epochMs }),
    b = new ProviderEngine({ route, seed: 'repeat', epochMs });
  for (let step = 0; step < 600; step++) {
    a.advance(60000);
    b.advance(60000);
    assert.deepEqual(a.samples(), b.samples());
    for (const bus of a.buses) {
      assert.ok(bus.delayMs <= 30 * 60000 + 0.01);
      if (bus.status === 'WAITING_AT_TERMINAL')
        assert.ok(bus.departure >= bus.plannedStart);
    }
  }
  const bus = a.buses[0];
  bus.status = 'RUNNING';
  bus.progress = bus.profile.tripMs - 1000;
  bus.incidents = [];
  bus.incident = null;
  bus.plannedStart = a.now - bus.profile.tripMs - 40 * 60000;
  a.advance(1000);
  assert.equal(bus.departure, a.now + 10 * 60000);
  assert.equal(bus.status, 'WAITING_AT_TERMINAL');
});
