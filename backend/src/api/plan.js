import { freshness } from '../gps/ingestion.js';

const boardingRadiusKm = 0.15;
const horizonMinutes = 120;
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function estimateAt(bus, stopId, update) {
  const estimate = bus.stopTimes?.[stopId];
  const range = estimate?.etaRange;
  const time = Date.parse(bus.simulatedAt);
  if (!range || !Number.isFinite(time)) return null;
  const padding = update.state === 'Delayed' ? 2 : 0;
  const minMinutes = Math.max(0, range.minMinutes - padding);
  const maxMinutes = range.maxMinutes + padding;
  return {
    scheduled: estimate.scheduled,
    minMinutes,
    maxMinutes,
    estimatedStart: clock.format(time + minMinutes * 60000),
    estimatedEnd: clock.format(time + maxMinutes * 60000),
  };
}

export function planJourney(snapshot, query, now = Date.now()) {
  const { from, to, direction: requestedDirection } = query;
  const excludedTrips = [query.excludeTrip ?? []].flat();
  const limit = query.limit === undefined ? 3 : Number(query.limit);
  const fail = (code, message) => ({ error: { code, message } });
  if (typeof from !== 'string' || typeof to !== 'string' || !from || !to)
    return fail('MISSING_STOPS', 'Choose a From stop and a To stop.');
  if (from === to)
    return fail('SAME_STOP', 'From and To must be different stops.');
  if (
    excludedTrips.some((id) => typeof id !== 'string' || !id || id.length > 128)
  )
    return fail('INVALID_EXCLUDED_TRIP', 'Choose a valid trip to skip.');
  if (
    !['1', '2', '3'].includes(String(query.limit ?? 3)) ||
    Array.isArray(query.limit)
  )
    return fail('INVALID_LIMIT', 'Choose between 1 and 3 results.');
  if (
    requestedDirection !== undefined &&
    !['SOUTHBOUND', 'NORTHBOUND'].includes(requestedDirection)
  )
    return fail('INVALID_DIRECTION', 'Choose a valid route direction.');

  const southbound = snapshot.stops.SOUTHBOUND;
  const originIndex = southbound.findIndex((stop) => stop.id === from);
  const destinationIndex = southbound.findIndex((stop) => stop.id === to);
  if (originIndex < 0 || destinationIndex < 0)
    return fail('UNKNOWN_STOP', 'Choose stops on the current route.');
  const direction =
    originIndex < destinationIndex ? 'SOUTHBOUND' : 'NORTHBOUND';
  if (requestedDirection && requestedDirection !== direction)
    return fail(
      'REVERSED_STOPS',
      'These stops are reversed for this direction. Swap From and To.',
    );

  const origin = snapshot.stops[direction].find((stop) => stop.id === from);
  const destination = snapshot.stops[direction].find((stop) => stop.id === to);
  const results = [];
  for (const bus of snapshot.buses) {
    const waiting = bus.status === 'WAITING_AT_TERMINAL';
    if (
      bus.operatorType !== 'KSRTC' ||
      bus.direction !== direction ||
      excludedTrips.includes(bus.tripId) ||
      (!waiting && bus.status !== 'RUNNING')
    )
      continue;
    if (bus.skippedStopIds?.includes(from) || bus.skippedStopIds?.includes(to))
      continue;
    const update = freshness(bus.updatedAt, now);
    if (update.state === 'Stale' || !Number.isFinite(bus.distanceAlongRouteKm))
      continue;
    const distanceToOrigin =
      origin.distance_from_start_km - bus.distanceAlongRouteKm;
    const atStop =
      update.state === 'Fresh' &&
      !waiting &&
      !bus.incident &&
      bus.dwellingStopId === from &&
      Math.abs(distanceToOrigin) <= boardingRadiusKm;
    if (distanceToOrigin < 0 && !atStop) continue;
    const pickup = estimateAt(bus, from, update);
    const arrival = estimateAt(bus, to, update);
    if (!pickup || !arrival || (!atStop && pickup.minMinutes > horizonMinutes))
      continue;
    results.push({
      busId: bus.busId,
      tripId: bus.tripId,
      number: bus.number,
      serviceType: bus.serviceType,
      updatedAt: bus.updatedAt,
      incident: bus.incident,
      state: atStop ? 'AT_STOP' : waiting ? 'WAITING' : 'ON_WAY',
      departureAt: waiting ? bus.actualDepartureAt : null,
      pickup: atStop ? { ...pickup, minMinutes: 0, maxMinutes: 0 } : pickup,
      arrival,
    });
  }
  results.sort(
    (a, b) =>
      a.pickup.minMinutes +
        a.pickup.maxMinutes -
        (b.pickup.minMinutes + b.pickup.maxMinutes) ||
      a.pickup.maxMinutes - b.pickup.maxMinutes ||
      a.busId.localeCompare(b.busId),
  );
  return {
    from: origin,
    to: destination,
    direction,
    results: results.slice(0, limit),
  };
}
