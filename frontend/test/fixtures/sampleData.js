import measured from '../../../data/stops.json' with { type: 'json' };
import confirmed from '../../../data/confirmed-stop-list.json' with { type: 'json' };

// STATIC LAYOUT SAMPLES ONLY. Measured route distances are shared with production; sample schedule, speed, ETA,
// position and timestamp lives in this file. No coordinates or database records
// are invented or changed. Replace this input adapter in Phase D, retain fixtures.
const distances = measured.stops.map((stop) => stop.distance_from_start_km);
const offsets = distances.map((distance) =>
  Math.round((distance / distances.at(-1)) * 50),
);
export const sampleBuses = [
  {
    id: 'sample-ksrtc-fast',
    number: 'KSRTC-01',
    operatorType: 'KSRTC',
    serviceType: 'FAST',
    freshness: 'Fresh',
    skippedStopIds: ['purvarga'],
  },
  {
    id: 'sample-ordinary',
    number: 'KSRTC-02',
    operatorType: 'KSRTC',
    serviceType: 'ORDINARY',
    freshness: 'Delayed',
    skippedStopIds: [],
  },
  {
    id: 'sample-stale',
    number: 'KSRTC-03',
    operatorType: 'KSRTC',
    serviceType: 'ORDINARY',
    freshness: 'Stale',
    skippedStopIds: [],
  },
];
const frames = {
  SOUTHBOUND: {
    'sample-ksrtc-fast': {
      last: 3,
      next: 4,
      segment: [44, 52],
      speed: 52,
      eta: [4, 6],
      delay: 1,
      age: 4,
      minute: 500,
    },
    'sample-ordinary': {
      last: 6,
      next: 7,
      segment: [30, 62],
      speed: 42,
      eta: [6, 10],
      delay: 3,
      age: 52,
      minute: 496,
    },
    'sample-stale': {
      last: 5,
      next: 6,
      segment: [33, 33],
      speed: 46,
      eta: null,
      delay: 2,
      age: 124,
      minute: 516,
    },
  },
  NORTHBOUND: {
    'sample-ksrtc-fast': {
      last: 5,
      next: 6,
      segment: [44, 52],
      speed: 52,
      eta: [4, 6],
      delay: 1,
      age: 4,
      minute: 510,
    },
    'sample-ordinary': {
      last: 3,
      next: 4,
      segment: [30, 62],
      speed: 42,
      eta: [6, 10],
      delay: 3,
      age: 52,
      minute: 517,
    },
    'sample-stale': {
      last: 3,
      next: 4,
      segment: [33, 33],
      speed: 46,
      eta: null,
      delay: 2,
      age: 124,
      minute: 506,
    },
  },
};
export function getSampleStops(direction) {
  const total = distances.at(-1);
  const base = confirmed.stops
    .map(({ id, name }, index) => ({
      id,
      name,
      displayName:
        id === 'bhatkal-ksrtc'
          ? 'Bhatkal KSRTC stand'
          : id === 'kundapur-ksrtc'
            ? 'Kundapur KSRTC stand'
            : name,
      sequence: index + 1,
      distance_from_start_km: distances[index],
    }))
    .filter((stop) => stop.id !== 'shiroor-toll');
  return direction === 'SOUTHBOUND'
    ? base
    : base.reverse().map((stop, index) => ({
        ...stop,
        sequence: index + 1,
        distance_from_start_km: total - stop.distance_from_start_km,
      }));
}
const clock = (minute) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export function getSampleSnapshot(busId, direction, sampleIndex = 0) {
  const frame = frames[direction][busId];
  const bus = sampleBuses.find((item) => item.id === busId);
  const stops = getSampleStops(direction);
  const last = stops[frame.last];
  const next = stops[frame.next];
  const percent = frame.segment[sampleIndex];
  const distance =
    last.distance_from_start_km +
    ((next.distance_from_start_km - last.distance_from_start_km) * percent) /
      100;
  const referenceMs =
    Date.parse('2026-11-06T00:00:00+05:30') +
    frame.minute * 60000 +
    sampleIndex * 30000;
  return {
    source: 'STATIC_SAMPLE_DATA',
    busId,
    direction,
    position: {
      lastStopId: last.id,
      nextStopId: next.id,
      progressPercent: percent,
    },
    distanceAlongRouteKm: distance,
    progressPercent: (distance / distances.at(-1)) * 100,
    remainingKm: distances.at(-1) - distance,
    nextStop: { id: next.id, name: next.name },
    lastStop: { id: last.id, name: last.name },
    speedKmh: frame.speed,
    etaRange: frame.eta
      ? { minMinutes: frame.eta[0], maxMinutes: frame.eta[1] }
      : null,
    updatedAt: new Date(referenceMs - frame.age * 1000).toISOString(),
    referenceTime: new Date(referenceMs).toISOString(),
    referenceClock: clock(frame.minute),
    skippedStopIds: bus.skippedStopIds,
    stopTimes: Object.fromEntries(
      stops.map((stop, index) => [
        stop.id,
        {
          scheduled: clock(480 + offsets[index]),
          estimatedStart: clock(
            480 + offsets[index] + (index <= frame.last ? 0 : frame.delay),
          ),
          estimatedEnd: clock(
            480 + offsets[index] + (index <= frame.last ? 0 : frame.delay + 2),
          ),
        },
      ]),
    ),
  };
}
