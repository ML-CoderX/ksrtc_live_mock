import express from 'express';
import { applyControl, controlState } from './controls.js';
import { PROVIDER_CONFIG as settings } from '../simulation/config.js';
import { timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { ProviderEngine } from './provider-engine.js';
import { pointAtDistance } from '../simulation/geometry.js';
import { seededRandom } from '../simulation/random.js';
import { PROVIDER } from './identity.js';
export function authorized(request, key) {
  const value = Buffer.from(request.get('X-API-Key') || '');
  const expected = Buffer.from(key || '');
  return value.length === expected.length && timingSafeEqual(value, expected);
}
export function createProvider({
  route,
  key,
  seed,
  speed = settings.SPEED,
  epochMs,
  imperfections = true,
  webhookUrl,
  webhookKey,
}) {
  if (!key || key.length < 16)
    throw new Error('GPS_API_KEY requires at least 16 characters.');
  let engine = new ProviderEngine({ route, seed, speed, epochMs });
  const app = express();
  const clients = new Set();
  let sequence = Date.now() * 1000,
    deliverySequence = 0,
    buffer = [],
    delayed = [],
    timer,
    last;
  const stats = { generated: 0, dropped: 0, duplicates: 0, delayed: 0 };
  let random, offlineIds, offlineDuration, started;
  function resetFaults() {
    random = seededRandom(`${engine.seed}:telemetry`);
    // Fixed seeded device pair and repeating offline windows, measured in simulation time.
    offlineIds = new Set([
      Math.floor(random() * 11),
      11 + Math.floor(random() * 11),
    ]);
    offlineDuration =
      (settings.OFFLINE_MIN_MINUTES +
        random() *
          (settings.OFFLINE_MAX_MINUTES - settings.OFFLINE_MIN_MINUTES)) *
      60000;
    started = engine.now;
  }
  resetFaults();
  app.use((req, res, next) => {
    res.setHeader('X-GPS-Provider', PROVIDER);
    if (!authorized(req, key))
      return res
        .status(401)
        .json({ provider: PROVIDER, error: 'Invalid API key.' });
    next();
  });
  const vehicles = () =>
    engine.buses.map((bus) => ({
      deviceId: bus.deviceId,
      busId: bus.busId,
      vehicleNo: bus.number,
      serviceType: bus.serviceType,
      operatorType: 'KSRTC',
      routeId: route.id,
      status: bus.status,
      tripMinutes: bus.tripMinutes,
      layoverMinutes: bus.layoverMinutes,
      startingTerminal: bus.startingTerminal,
    }));
  app.get('/vehicles', (_req, res) =>
    res.json({
      provider: PROVIDER,
      vehicles: vehicles(),
      speedMultiplier: engine.speed,
      seed: engine.seed,
    }),
  );
  app.use(express.json());
  app.get('/controls', (_req, res) =>
    res.json({ provider: PROVIDER, ...controlState(engine) }),
  );
  app.post('/controls/:action', (req, res) => {
    if (process.env.ADMIN_ENABLED === 'false')
      return res.status(403).json({ error: 'Admin tools are disabled.' });
    try {
      if (req.params.action === 'restart') {
        const nextSeed = req.body.seed;
        if (
          typeof nextSeed !== 'string' ||
          !nextSeed.trim() ||
          nextSeed.length > 128
        )
          throw new Error('Enter a seed of 1–128 characters.');
        const previousSpeed = engine.speed;
        engine = new ProviderEngine({
          route: engine.route,
          seed: nextSeed,
          speed: 20,
          epochMs: engine.now + 1,
        });
        engine.speed = previousSpeed;
        resetFaults();
        last = performance.now();
        delayed = [];
        buffer = [];
      } else applyControl(engine, req.params.action, req.body);
      if (!engine.paused) engine.advance(1);
      capture();
      res.json({ provider: PROVIDER, ...controlState(engine) });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  app.get('/positions', (req, res) => {
    const since = Number(req.query.since || 0);
    if (!Number.isSafeInteger(since) || since < 0)
      return res.status(400).json({
        provider: PROVIDER,
        error: 'since must be a nonnegative sequence integer.',
      });
    const effectiveSince = since > deliverySequence ? 0 : since;
    const packets = buffer.filter((p) => p.deliverySeq > effectiveSince);
    res.json({
      provider: PROVIDER,
      packets,
      nextSeq: buffer.reduce(
        (max, p) => Math.max(max, p.deliverySeq),
        effectiveSince,
      ),
      simulatedAt: new Date(engine.now).toISOString(),
      stats,
      vehicles: vehicles(),
      speedMultiplier: engine.speed,
      seed: engine.seed,
    });
  });
  app.get('/stream', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.flushHeaders();
    res.write(
      `event: provider\ndata: ${JSON.stringify({ provider: PROVIDER })}\n\n`,
    );
    clients.add(res);
    req.on('close', () => clients.delete(res));
  });
  function publish(packet) {
    packet = { ...packet, deliverySeq: ++deliverySequence };
    buffer.push(packet);
    if (buffer.length > 10000) buffer.splice(0, buffer.length - 10000);
    for (const client of clients) {
      if (client.writableLength > 1024 * 1024) {
        client.end();
        clients.delete(client);
        continue;
      }
      client.write(
        `id: ${packet.packetSeq}\ndata: ${JSON.stringify(packet)}\n\n`,
      );
    }
    if (webhookUrl)
      fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': webhookKey,
        },
        body: JSON.stringify({ provider: PROVIDER, packets: [packet] }),
        signal: AbortSignal.timeout(3000),
      }).catch(() => {});
  }
  function capture() {
    for (const item of delayed.filter((item) => item.at <= engine.now))
      publish(item.packet);
    delayed = delayed.filter((item) => item.at > engine.now);
    engine.samples().forEach(({ bus, point, movement, incident }, index) => {
      stats.generated++;
      if (
        imperfections &&
        offlineIds.has(index) &&
        (engine.now - started) % (settings.OFFLINE_PERIOD_MINUTES * 60000) >
          10 * 60000 &&
        (engine.now - started) % (settings.OFFLINE_PERIOD_MINUTES * 60000) <
          10 * 60000 + offlineDuration
      ) {
        stats.dropped++;
        return;
      }
      if (imperfections && random() < settings.LOSS_CHANCE) {
        stats.dropped++;
        return;
      }
      const angle = random() * Math.PI * 2,
        metres = imperfections
          ? settings.JITTER_MIN_METRES +
            random() * (settings.JITTER_MAX_METRES - settings.JITTER_MIN_METRES)
          : 0;
      const ahead = pointAtDistance(
        route.directions[bus.direction],
        Math.min(
          route.directions[bus.direction].lengthKm,
          movement.distanceAlongRouteKm + 0.02,
        ),
      );
      const heading =
        ((Math.atan2(
          (ahead.lng - point.lng) * Math.cos((point.lat * Math.PI) / 180),
          ahead.lat - point.lat,
        ) *
          180) /
          Math.PI +
          360) %
        360;
      const packet = {
        provider: PROVIDER,
        packetSeq: ++sequence,
        deviceId: bus.deviceId,
        vehicleNo: bus.number,
        tripId: bus.tripId,
        ts: new Date(engine.now).toISOString(),
        lat: point.lat + (Math.sin(angle) * metres) / 111320,
        lng:
          point.lng +
          (Math.cos(angle) * metres) /
            (111320 * Math.cos((point.lat * Math.PI) / 180)),
        speedKmh: movement.speedKmh * (incident?.factor ?? 1),
        headingDeg: heading,
        ignition: bus.status === 'RUNNING',
        gpsFix: true,
        satellites: 8 + Math.floor(random() * 6),
        hdop:
          imperfections && random() < settings.WEAK_SIGNAL_CHANCE
            ? 5 + random() * 3
            : 0.7 + random(),
        odometerKm: bus.odometer + movement.distanceAlongRouteKm,
        signalStrength: Math.floor(40 + random() * 60),
        batteryV: 24 + random(),
        status:
          bus.status === 'WAITING_AT_TERMINAL'
            ? 'AT_TERMINAL'
            : incident?.stopped || movement.dwellingStopId
              ? 'HALTED'
              : 'RUNNING',
        eventCode: incident?.type ?? null,
        // Vendor extension: trip assignment and known disruption metadata, never a schematic UI position.
        trip: {
          direction: bus.direction,
          scheduledDepartureAt: new Date(bus.plannedStart).toISOString(),
          actualDepartureAt: new Date(bus.departure).toISOString(),
          delayMinutes: bus.delayMs / 60000,
        },
        incident,
      };
      if (imperfections && random() < settings.DELAY_CHANCE) {
        delayed.push({
          packet,
          at: engine.now + settings.DELAY_MINUTES * 60000,
        });
        stats.delayed++;
        return;
      }
      publish(packet);
      if (imperfections && random() < settings.DUPLICATE_CHANCE) {
        publish(packet);
        stats.duplicates++;
      }
    });
  }
  app.use((_req, res) =>
    res
      .status(404)
      .json({ provider: PROVIDER, error: 'Unknown provider endpoint.' }),
  );
  capture();
  return {
    app,
    get engine() {
      return engine;
    },
    stats,
    capture,
    vehicles,
    start() {
      last = performance.now();
      timer = setInterval(() => {
        const now = performance.now();
        if (!engine.paused) engine.advance((now - last) * engine.speed);
        last = now;
        capture();
      }, settings.TICK_MS);
      timer.unref();
    },
    stop() {
      clearInterval(timer);
      for (const c of clients) c.end();
    },
  };
}
