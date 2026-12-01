import { randomUUID } from 'node:crypto';
import { INCIDENTS, fleetConfig } from '../simulation/config.js';
import { arrivalOffset } from '../simulation/eta.js';
import { buildTripProfile, evaluateProfile } from '../simulation/profile.js';
import { withCustomStops } from '../simulation/custom-stops.js';

function number(value, min, max) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw new Error(`Enter a number between ${min} and ${max}.`);
  return value;
}
function configureBus(engine, bus, route, minutes) {
  const distance = evaluateProfile(
    bus.profile,
    bus.progress,
  ).distanceAlongRouteKm;
  const profiles = Object.fromEntries(
    Object.entries(route.directions).map(([dir, shape]) => [
      dir,
      buildTripProfile(
        shape,
        { id: bus.busId, serviceType: bus.serviceType, tripMinutes: minutes },
        dir,
        fleetConfig({ SEED: engine.seed }, {}),
      ),
    ]),
  );
  if (
    Object.values(profiles).some((p) => p.chunks.some((c) => c.speedKmh >= 200))
  )
    throw new Error('Choose a longer trip time for this route and its stops.');
  const profile = profiles[bus.direction];
  const queue = bus.incidents.map((i) => ({
    ...i,
    at: arrivalOffset(
      profile,
      evaluateProfile(bus.profile, i.at).distanceAlongRouteKm,
    ),
  }));
  return () => {
    bus.defaultMinutes ??= bus.tripMinutes;
    bus.tripMinutes = minutes;
    bus.incidents = queue;
    bus.progress = arrivalOffset(profile, distance);
    bus.profile = profile;
    engine.profiles.set(bus.busId, profiles);
  };
}
export function applyControl(engine, action, data) {
  const bus = engine.buses.find((b) => b.busId === data.busId);
  switch (action) {
    case 'speed':
      engine.speed = number(data.value, 1, 120);
      break;
    case 'pause':
      engine.paused = data.value === true;
      break;
    case 'automatic':
      engine.automatic = data.value === true;
      if (!engine.automatic)
        for (const b of engine.buses)
          b.incidents = b.incidents.filter((i) => i.manual);
      break;
    case 'stops': {
      const route = withCustomStops(engine.route, data.stops);
      const commits = engine.buses.map((b) =>
        configureBus(engine, b, route, b.tripMinutes),
      );
      commits.forEach((commit) => commit());
      engine.route = route;
      break;
    }
    case 'bus-speed': {
      if (!bus) throw new Error('Choose a fleet bus.');
      let minutes = data.minutes;
      if (data.kmh !== undefined) {
        const cruise = number(data.kmh, 10, 150);
        const fastest = Math.max(...bus.profile.chunks.map((c) => c.speedKmh));
        minutes =
          (bus.profile.dwellMs +
            ((bus.profile.tripMs - bus.profile.dwellMs) * fastest) / cruise) /
          60000;
      }
      if (data.reset) minutes = bus.defaultMinutes ?? bus.tripMinutes;
      number(minutes, 22, 360);
      const commit = configureBus(engine, bus, engine.route, minutes);
      commit();
      break;
    }
    case 'clear': {
      for (const b of engine.buses) {
        if (!data.id || b.incident?.id === data.id) b.incident = null;
        b.incidents = b.incidents.filter((i) => data.id && i.id !== data.id);
      }
      break;
    }
    case 'delay': {
      const spec = Object.hasOwn(INCIDENTS, data.type)
        ? INCIDENTS[data.type]
        : null;
      const reason =
        spec?.reason ??
        (data.type === 'CUSTOM' &&
          typeof data.reason === 'string' &&
          data.reason.trim());
      if (!reason || reason.length > 95)
        throw new Error('Choose a delay type and a short reason.');
      const duration = number(data.minutes, 0.1, 30) * 60000;
      const factor = number(data.factor, 0, 0.99);
      const running = engine.buses.filter((b) => b.status === 'RUNNING');
      const targets =
        data.scope === 'bus' && bus
          ? [bus]
          : data.scope === 'random' && running.length
            ? [running[Math.floor(engine.controlRandom() * running.length)]]
            : ['all', 'segment'].includes(data.scope)
              ? running
              : [];
      let count = 0;
      for (const b of targets) {
        const shape = engine.route.directions[b.direction];
        let at = b.progress;
        if (data.scope === 'segment') {
          const ends = [data.from, data.to].map((id) =>
            shape.stops.find((s) => s.id === id),
          );
          if (ends.some((s) => !s) || ends[0] === ends[1])
            throw new Error('Choose two different segment stops.');
          const offsets = ends
            .map((s) => arrivalOffset(b.profile, s.distance_from_start_km))
            .sort((a, c) => a - c);
          if (at >= offsets[1]) continue;
          at = Math.max(at, offsets[0]);
          if (
            data.stopId &&
            !shape.stops.some(
              (s) =>
                s.id === data.stopId &&
                arrivalOffset(b.profile, s.distance_from_start_km) >= at &&
                arrivalOffset(b.profile, s.distance_from_start_km) < offsets[1],
            )
          )
            continue;
        }
        if (data.stopId) {
          const stop = b.profile.stops.find((s) => s.id === data.stopId);
          if (!stop) continue;
          const offset = arrivalOffset(b.profile, stop.distance_from_start_km);
          if (offset < at || offset >= b.profile.tripMs) continue;
          at = offset;
        }
        const item = {
          id: randomUUID(),
          manual: true,
          type: data.type,
          reason,
          factor,
          duration,
          at,
        };
        if (!b.incident && at === b.progress && !data.stopId) {
          b.incident = {
            ...item,
            since: new Date(engine.now).toISOString(),
            until: engine.now + duration,
          };
        } else b.incidents.push(item);
        b.incidents.sort((a, c) => a.at - c.at);
        count++;
      }
      if (!count)
        throw new Error(
          'No eligible bus can reach this delay on its current trip.',
        );
      break;
    }
    default:
      throw new Error('Unknown provider control.');
  }
}
export function controlState(engine) {
  return {
    speed: engine.speed,
    paused: !!engine.paused,
    automatic: engine.automatic,
    seed: engine.seed,
    delays: engine.buses.flatMap((b) =>
      [
        ...(b.incident ? [{ ...b.incident, state: 'Active' }] : []),
        ...b.incidents.map((i) => ({ ...i, state: 'Scheduled' })),
      ].map((i) => ({
        id: i.id,
        busId: b.busId,
        state: i.state,
        reason: i.reason,
        since: i.since,
      })),
    ),
  };
}
