import { integer, seededRandom } from './random.js';

export function buildTripProfile(route, bus, direction, config) {
  const random = seededRandom(`${config.SEED}:${bus.id}:${direction}:dwell`);
  const fastStops = new Set([
    'bhatkal-ksrtc',
    'shiroor',
    'yedthere',
    'byndoor',
    'uppunda',
    'maravanthe',
    'trasi',
    'kundapur-ksrtc',
  ]);
  const stops = route.stops.filter((stop, index) =>
    stop.services
      ? stop.services.includes(bus.serviceType)
      : bus.serviceType !== 'FAST' ||
        index === 0 ||
        index === route.stops.length - 1 ||
        fastStops.has(stop.id),
  );
  const dwells = stops.slice(1, -1).map((stop) => ({
    stopId: stop.id,
    durationMs:
      integer(
        random,
        config.STOP_DWELL_MIN_SECONDS,
        config.STOP_DWELL_MAX_SECONDS,
      ) * 1000,
  }));
  const tripMs = bus.tripMinutes * 60000;
  const dwellMs = dwells.reduce((sum, stop) => sum + stop.durationMs, 0);
  if (dwellMs >= tripMs)
    throw new Error('Stop dwells exceed the configured one-way trip time.');
  const legs = stops.slice(0, -1).map((stop, index) => {
    const start = stop.distance_from_start_km;
    const end = stops[index + 1].distance_from_start_km;
    const edge = Math.min(config.TOWN_WINDOW_KM, (end - start) / 2);
    const sections = [
      [start, start + edge, config.TOWN_SPEED_FACTOR],
      [start + edge, end - edge, 1],
      [end - edge, end, config.TOWN_SPEED_FACTOR],
    ]
      .filter(([from, to]) => to - from > 0.000000001)
      .map(([fromKm, toKm, speedFactor]) => ({
        fromKm,
        toKm,
        weight: (toKm - fromKm) / speedFactor,
      }));
    return { sections, nextIndex: index + 1 };
  });
  const totalWeight = legs
    .flatMap((leg) => leg.sections)
    .reduce((sum, section) => sum + section.weight, 0);
  const chunks = [];
  let elapsedMs = 0;
  for (const leg of legs) {
    for (const section of leg.sections) {
      const durationMs = ((tripMs - dwellMs) * section.weight) / totalWeight;
      chunks.push({
        ...section,
        startMs: elapsedMs,
        endMs: elapsedMs + durationMs,
        lastIndex: leg.nextIndex - 1,
        nextIndex: leg.nextIndex,
        dwellingStopId: null,
        speedKmh: ((section.toKm - section.fromKm) / durationMs) * 3600000,
      });
      elapsedMs += durationMs;
    }
    const dwell = dwells[leg.nextIndex - 1];
    if (dwell) {
      const distance = stops[leg.nextIndex].distance_from_start_km;
      chunks.push({
        fromKm: distance,
        toKm: distance,
        startMs: elapsedMs,
        endMs: elapsedMs + dwell.durationMs,
        lastIndex: leg.nextIndex - 1,
        nextIndex: leg.nextIndex,
        dwellingStopId: dwell.stopId,
        speedKmh: 0,
      });
      elapsedMs += dwell.durationMs;
    }
  }
  chunks.at(-1).endMs = tripMs;
  return { chunks, tripMs, dwellMs, stops };
}
export function evaluateProfile(profile, elapsedMs) {
  let low = 0;
  let high = profile.chunks.length - 1;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (profile.chunks[middle].endMs <= elapsedMs) low = middle + 1;
    else high = middle;
  }
  const chunk = profile.chunks[low];
  const fraction = Math.max(
    0,
    Math.min(1, (elapsedMs - chunk.startMs) / (chunk.endMs - chunk.startMs)),
  );
  return {
    ...chunk,
    distanceAlongRouteKm: chunk.fromKm + (chunk.toKm - chunk.fromKm) * fraction,
  };
}
