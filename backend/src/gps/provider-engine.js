import { EventEmitter } from 'node:events';
import { FleetSimulation } from '../simulation/engine.js';
import { fleetConfig, oppositeDirection } from '../simulation/config.js';
import { evaluateProfile } from '../simulation/profile.js';
import { arrivalOffset } from '../simulation/eta.js';
import { pointAtDistance } from '../simulation/geometry.js';
import { seededRandom } from '../simulation/random.js';
import {
  INCIDENTS,
  PROVIDER_CONFIG,
  DEFAULT_FLEET_CONFIG,
} from '../simulation/config.js';
export class ProviderEngine extends EventEmitter {
  constructor({
    route,
    seed = 'karavali-fleet-2026',
    epochMs = Date.now(),
    speed = PROVIDER_CONFIG.SPEED,
  }) {
    super();
    if (!PROVIDER_CONFIG.SPEED_OPTIONS.includes(speed))
      throw new Error('SIM_SPEED must be 10, 20, 30 or 60.');
    this.route = route;
    this.seed = seed;
    this.speed = speed;
    this.automatic = true;
    this.controlRandom = seededRandom(`${seed}:controls`);
    this.now = epochMs;
    this.epochMs = epochMs;
    const initial = new FleetSimulation({
      route,
      config: fleetConfig({ SEED: seed }, {}),
      epochMs,
      wallNow: () => epochMs,
    });
    this.profiles = initial.profiles;
    this.buses = initial.snapshot().buses.map((bus) => {
      const profile = this.profiles.get(bus.busId)[bus.direction];
      const progress =
        bus.status === 'RUNNING' ? epochMs - Date.parse(bus.tripStartedAt) : 0;
      const tripIndex = bus.status === 'RUNNING' ? 0 : 1;
      return {
        ...bus,
        deviceId: 'demo-' + bus.busId,
        tripId: `${bus.busId}:${epochMs}:${tripIndex}`,
        tripIndex,
        progress,
        profile,
        plannedStart: Date.parse(bus.scheduledDepartureAt),
        departure: Date.parse(bus.actualDepartureAt),
        incident: null,
        delayMs: 0,
        odometer: 0,
        incidents: [],
      };
    });
    for (const bus of this.buses) if (bus.status === 'RUNNING') this.roll(bus);
  }
  roll(bus) {
    const random = seededRandom(
      `${this.seed}:${bus.busId}:${bus.tripIndex}:incidents`,
    );
    let budget = PROVIDER_CONFIG.INCIDENT_DELAY_CAP_MINUTES * 60000;
    bus.incidents = bus.incidents.filter((i) => i.manual);
    if (!this.automatic) return;
    for (const chance of PROVIDER_CONFIG.INCIDENT_CHANCES)
      if (random() < chance) {
        const type = Object.keys(INCIDENTS)[Math.floor(random() * 6)];
        const spec = INCIDENTS[type];
        const duration = Math.min(
          budget / (1 - spec.factor),
          (spec.min + random() * (spec.max - spec.min)) * 60000,
        );
        budget -= duration * (1 - spec.factor);
        const at = arrivalOffset(
          bus.profile,
          this.route.directions[bus.direction].lengthKm *
            (0.15 + random() * 0.7),
        );
        if (at > bus.progress)
          bus.incidents.push({
            id: `${bus.busId}:${bus.tripIndex}:${at}`,
            type,
            ...spec,
            duration,
            at,
          });
      }
    bus.incidents.sort((a, b) => a.at - b.at);
  }
  advance(ms) {
    const end = this.now + ms;
    for (const bus of this.buses) {
      let time = this.now;
      while (time < end) {
        if (bus.status === 'WAITING_AT_TERMINAL') {
          if (
            bus.incident &&
            bus.incident.until <= Math.min(end, bus.departure)
          )
            bus.incident = null;
          if (bus.departure > end) break;
          time = Math.max(time, bus.departure);
          bus.status = 'RUNNING';
          bus.progress = 0;
          bus.delayMs = 0;
          this.roll(bus);
        }
        const upcoming = bus.incidents[0];
        if (!bus.incident && upcoming && bus.progress >= upcoming.at - 0.001) {
          bus.incident = {
            ...bus.incidents.shift(),
            since: new Date(time).toISOString(),
            until: time + upcoming.duration,
          };
          this.emit('incident:started', { busId: bus.busId, ...bus.incident });
        }
        const factor = bus.incident?.factor ?? 1;
        const boundary = bus.incident ? bus.incident.until : Infinity;
        const nextAt =
          !bus.incident && bus.incidents[0]
            ? bus.incidents[0].at
            : bus.profile.tripMs;
        const step = Math.min(
          end - time,
          boundary - time,
          factor
            ? (Math.min(nextAt, bus.profile.tripMs) - bus.progress) / factor
            : Infinity,
        );
        bus.progress += step * factor;
        bus.delayMs += step * (1 - factor);
        time += step;
        if (bus.incident && time >= bus.incident.until - 0.001) {
          this.emit('incident:cleared', {
            busId: bus.busId,
            type: bus.incident.type,
          });
          bus.incident = null;
        }
        if (bus.progress >= bus.profile.tripMs - 0.001) {
          this.emit('bus:state', { busId: bus.busId, status: 'ARRIVED' });
          const plannedArrival = bus.plannedStart + bus.profile.tripMs;
          bus.plannedStart = plannedArrival + bus.layoverMinutes * 60000;
          bus.departure = Math.max(
            time + DEFAULT_FLEET_CONFIG.MIN_LAYOVER_MINUTES * 60000,
            bus.plannedStart,
          );
          bus.odometer += this.route.directions[bus.direction].lengthKm;
          bus.direction = oppositeDirection(bus.direction);
          bus.tripIndex++;
          bus.tripId = `${bus.busId}:${this.epochMs}:${bus.tripIndex}`;
          bus.profile = this.profiles.get(bus.busId)[bus.direction];
          bus.status = 'WAITING_AT_TERMINAL';
          bus.progress = 0;
          bus.incidents = [];
          bus.incident = null;
        }
      }
    }
    this.now = end;
  }
  samples() {
    return this.buses.map((bus) => {
      const movement =
        bus.status === 'RUNNING'
          ? evaluateProfile(bus.profile, bus.progress)
          : { distanceAlongRouteKm: 0, speedKmh: 0 };
      const direction = this.route.directions[bus.direction];
      const point = pointAtDistance(direction, movement.distanceAlongRouteKm);
      const incident = bus.incident && {
        type: bus.incident.type,
        reason: bus.incident.reason,
        since: bus.incident.since,
        stopped: bus.incident.factor === 0,
        remainingMinutes: Math.max(0, bus.incident.until - this.now) / 60000,
        factor: bus.incident.factor,
      };
      return { bus, point, movement, incident };
    });
  }
}
