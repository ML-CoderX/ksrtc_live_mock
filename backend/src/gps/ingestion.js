import { EventEmitter } from 'node:events';
import { projectPoint } from '../simulation/geometry.js';
import { buildTripProfile } from '../simulation/profile.js';
import { fleetConfig } from '../simulation/config.js';
import { arrivalOffset, etaRange } from '../simulation/eta.js';
import { PROVIDER } from './identity.js';
export function freshness(updatedAt, now = Date.now()) {
  const age = Math.max(0, (now - Date.parse(updatedAt)) / 1000);
  return {
    ageSeconds: Math.floor(age),
    state: age < 30 ? 'Fresh' : age <= 90 ? 'Delayed' : 'Stale',
    offline: age > 120,
  };
}
export function validatePacket(p, vehicle) {
  return !!(
    p &&
    vehicle &&
    p.provider === PROVIDER &&
    p.deviceId === vehicle.deviceId &&
    p.vehicleNo === vehicle.vehicleNo &&
    Number.isSafeInteger(p.packetSeq) &&
    p.packetSeq > 0 &&
    typeof p.tripId === 'string' &&
    p.tripId.length < 128 &&
    Number.isFinite(Date.parse(p.ts)) &&
    Number.isFinite(p.lat) &&
    Math.abs(p.lat) <= 90 &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lng) <= 180 &&
    Number.isFinite(p.speedKmh) &&
    p.speedKmh >= 0 &&
    p.speedKmh < 200 &&
    typeof p.ignition === 'boolean' &&
    p.gpsFix === true &&
    Number.isFinite(p.hdop) &&
    p.hdop > 0 &&
    p.hdop <= 10 &&
    Number.isInteger(p.satellites) &&
    p.satellites >= 3 &&
    Number.isFinite(p.headingDeg) &&
    p.headingDeg >= 0 &&
    p.headingDeg <= 360 &&
    Number.isFinite(p.odometerKm) &&
    p.odometerKm >= 0 &&
    Number.isFinite(p.signalStrength) &&
    p.signalStrength >= 0 &&
    p.signalStrength <= 100 &&
    Number.isFinite(p.batteryV) &&
    p.batteryV > 0 &&
    ['RUNNING', 'HALTED', 'AT_TERMINAL'].includes(p.status) &&
    ['NORTHBOUND', 'SOUTHBOUND'].includes(p.trip?.direction) &&
    Number.isFinite(Date.parse(p.trip?.scheduledDepartureAt)) &&
    Number.isFinite(Date.parse(p.trip?.actualDepartureAt)) &&
    (!p.incident ||
      ([
        'TRAFFIC',
        'ROAD_WORK',
        'PUNCTURE',
        'BREAKDOWN',
        'BLOCKAGE',
        'SHORT_STOP',
        'CUSTOM',
      ].includes(p.incident.type) &&
        typeof p.incident.reason === 'string' &&
        p.incident.reason.length < 100 &&
        Number.isFinite(Date.parse(p.incident.since)) &&
        Number.isFinite(p.incident.remainingMinutes) &&
        p.incident.remainingMinutes >= 0 &&
        p.incident.remainingMinutes <= 30 &&
        Number.isFinite(p.incident.factor) &&
        p.incident.factor >= 0 &&
        p.incident.factor <= 1))
  );
}
const clock = (ms) =>
  new Date(ms).toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
export class IngestionService extends EventEmitter {
  constructor({ route, store, now = () => Date.now() }) {
    super();
    this.route = route;
    this.store = store;
    this.now = now;
    this.vehicles = new Map();
    this.latest = new Map();
    this.seen = new Set();
    this.metrics = {
      accepted: 0,
      invalid: 0,
      duplicates: 0,
      outOfOrder: 0,
      weakSignal: 0,
    };
    this.connected = false;
    this.queue = Promise.resolve();
    this.speed = 20;
  }
  get fleet() {
    return [...this.vehicles.values()];
  }
  async initialize(vehicles, speed = 20, seed = 'karavali-fleet-2026') {
    this.vehicles = new Map(vehicles.map((v) => [v.deviceId, v]));
    this.speed = speed;
    this.seed = seed;
    for (const row of await this.store.load())
      if (this.vehicles.has(row.packet.deviceId))
        this.latest.set(row.packet.deviceId, row);
  }
  ingest(packets) {
    const job = this.queue.then(async () => {
      for (const packet of packets) await this.accept(packet);
      this.emit('tick', this.snapshot());
    });
    this.queue = job.catch(() => {});
    return job;
  }
  async accept(packet) {
    const vehicle = this.vehicles.get(packet?.deviceId);
    if (!validatePacket(packet, vehicle)) {
      this.metrics.invalid++;
      return false;
    }
    const key = packet.deviceId + ':' + packet.packetSeq;
    const previous = this.latest.get(packet.deviceId);
    if (this.seen.has(key) || previous?.packet.packetSeq === packet.packetSeq) {
      this.metrics.duplicates++;
      return false;
    }
    if (
      previous &&
      (packet.packetSeq < previous.packet.packetSeq ||
        Date.parse(packet.ts) < Date.parse(previous.packet.ts))
    ) {
      this.metrics.outOfOrder++;
      return false;
    }
    const shape = this.route.directions[packet.trip.direction];
    const projection = projectPoint(shape, [packet.lng, packet.lat]);
    if (projection.offsetKm > 0.25) {
      this.metrics.invalid++;
      return false;
    }
    const receivedAt = new Date(this.now()).toISOString();
    const state = this.derive(packet, vehicle, projection, receivedAt);
    // Commit before publishing or advancing the accepted cursor. A DB failure is retried.
    const saved = await this.store.save({ packet, state, receivedAt });
    if (saved === false) {
      this.metrics.outOfOrder++;
      return false;
    }
    this.latest.set(packet.deviceId, { packet, state, receivedAt });
    this.seen.add(key);
    if (this.seen.size > 10000)
      this.seen.delete(this.seen.values().next().value);
    this.metrics.accepted++;
    if (packet.hdop > 4) this.metrics.weakSignal++;
    if (previous?.packet.incident?.type !== packet.incident?.type) {
      if (previous?.packet.incident)
        this.emit('incident:cleared', {
          busId: vehicle.busId,
          incident: previous.packet.incident,
        });
      if (packet.incident)
        this.emit('incident:started', {
          busId: vehicle.busId,
          incident: packet.incident,
        });
    }
    return true;
  }
  derive(p, v, projection, receivedAt) {
    const shape = this.route.directions[p.trip.direction];
    const profile = buildTripProfile(
      shape,
      { id: v.busId, tripMinutes: v.tripMinutes, serviceType: v.serviceType },
      p.trip.direction,
      fleetConfig({ SEED: this.seed }, {}),
    );
    const stops = profile.stops,
      waiting = p.status === 'AT_TERMINAL';
    const distance = waiting ? 0 : projection.distanceKm;
    let next = stops.findIndex(
      (s) => s.distance_from_start_km > distance + 0.02,
    );
    if (next < 0) next = stops.length - 1;
    const dwell =
      p.status === 'HALTED' && !p.incident
        ? stops.findIndex(
            (s) => Math.abs(s.distance_from_start_km - distance) < 0.15,
          )
        : -1;
    if (dwell >= 0) next = dwell;
    if (waiting) next = 0;
    const last = Math.max(0, next - 1),
      span =
        stops[next].distance_from_start_km - stops[last].distance_from_start_km;
    const now = Date.parse(p.ts),
      start = Date.parse(p.trip.scheduledDepartureAt),
      departure = Date.parse(p.trip.actualDepartureAt);
    let baseOffset = arrivalOffset(profile, distance);
    // A dwell is halfway through its known 20–40 second budget on average; telemetry has no dwell timer.
    if (dwell > 0) {
      const chunk = profile.chunks.find(
        (c) => c.dwellingStopId === stops[dwell].id,
      );
      if (chunk) baseOffset = (chunk.startMs + chunk.endMs) / 2;
    }
    const stopTimes = Object.fromEntries(
      stops.map((s) => {
        const offset = arrivalOffset(profile, s.distance_from_start_km);
        const remaining = waiting
          ? Math.max(0, departure - now) + offset
          : Math.max(0, offset - baseOffset);
        const range = etaRange(
          remaining,
          p.incident
            ? {
                ...p.incident,
                remainingMinutes:
                  Math.max(
                    0,
                    p.incident.remainingMinutes -
                      (waiting ? Math.max(0, departure - now) / 60000 : 0),
                  ) *
                  (1 - p.incident.factor),
              }
            : null,
        );
        return [
          s.id,
          {
            scheduled: clock(start + offset),
            estimatedStart: clock(now + range.minMinutes * 60000),
            estimatedEnd: clock(now + range.maxMinutes * 60000),
            etaRange: range,
          },
        ];
      }),
    );
    return {
      busId: v.busId,
      deviceId: v.deviceId,
      number: v.vehicleNo,
      operatorType: 'KSRTC',
      serviceType: v.serviceType,
      direction: p.trip.direction,
      status: waiting ? 'WAITING_AT_TERMINAL' : 'RUNNING',
      movement: waiting ? 'TERMINAL' : dwell >= 0 ? 'DWELLING' : 'TRAVELLING',
      lat: projection.lat,
      lng: projection.lng,
      speedKmh: p.speedKmh,
      distanceAlongRouteKm: distance,
      routeDistanceKm: shape.lengthKm,
      progressPercent: (distance / shape.lengthKm) * 100,
      position: {
        lastStopId: stops[last].id,
        nextStopId: stops[next].id,
        progressPercent: span
          ? Math.max(
              0,
              Math.min(
                100,
                ((distance - stops[last].distance_from_start_km) / span) * 100,
              ),
            )
          : 0,
      },
      lastStop: { id: stops[last].id, name: stops[last].name },
      nextStop: { id: stops[next].id, name: stops[next].name },
      dwellingStopId: dwell >= 0 ? stops[dwell].id : null,
      skippedStopIds: shape.stops
        .filter((s) => !stops.some((t) => t.id === s.id))
        .map((s) => s.id),
      stopTimes,
      etaRange: stopTimes[stops[next].id].etaRange,
      incident: p.incident,
      updatedAt: receivedAt,
      simulatedAt: p.ts,
      scheduledDepartureAt: p.trip.scheduledDepartureAt,
      actualDepartureAt: p.trip.actualDepartureAt,
      tripMinutes: v.tripMinutes,
      tripId: p.tripId,
      delayMinutes: p.trip.delayMinutes,
      gps: 'SIMULATED',
      routeDataStatus: this.route.status,
      provider: PROVIDER,
      rawPacket: p,
    };
  }
  snapshot() {
    const buses = [...this.latest.values()].map(({ state }) => ({
      ...state,
      freshness: freshness(state.updatedAt, this.now()),
    }));
    return {
      routeId: this.route.id,
      provider: PROVIDER,
      speedMultiplier: this.speed,
      simulatedAt: this.simulatedAt || buses[0]?.simulatedAt,
      updatedAt: new Date(this.now()).toISOString(),
      routeDataStatus: this.route.status,
      warnings: [],
      provenance: this.route.provenance,
      stops: Object.fromEntries(
        Object.entries(this.route.directions).map(([k, v]) => [k, v.stops]),
      ),
      timing: { tickMs: 1000 },
      summary: {
        total: buses.length,
        running: buses.filter((b) => b.status === 'RUNNING').length,
        waiting: buses.filter((b) => b.status === 'WAITING_AT_TERMINAL').length,
        delayed: buses.filter((b) => b.incident).length,
        offline: buses.filter((b) => b.freshness.offline).length,
      },
      buses,
    };
  }
}
