import { getFreshness, projectJourney } from './journey.js';
import { projectSnapshot } from './lineView.js';

export function fleetBuses(fleet, direction, filter, now) {
  return fleet.buses
    .filter(
      (bus) =>
        bus.direction === direction &&
        (filter === 'all' ||
          (filter === 'running' && bus.status === 'RUNNING') ||
          (filter === 'waiting' && bus.status === 'WAITING_AT_TERMINAL') ||
          (filter === 'delayed' && bus.incident) ||
          (filter === 'offline' &&
            getFreshness(bus.updatedAt, now).ageSeconds > 120)),
    )
    .map((bus) => ({
      ...bus,
      freshness: getFreshness(bus.updatedAt, now).state,
    }));
}

export function lineSnapshot(bus) {
  return {
    ...bus,
    speedKmh: Number(bus.speedKmh?.toFixed(1) ?? 0),
    remainingKm: Math.max(0, bus.routeDistanceKm - bus.distanceAlongRouteKm),
    stopTimes: bus.stopTimes ?? {},
    etaRange: bus.etaRange ?? null,
    skippedStopIds:
      bus.serviceType === 'FAST' ? (bus.skippedStopIds ?? []) : [],
  };
}

export function visibleRoute(stops, snapshot, showAll) {
  const passengerStops = stops.filter((stop) => stop.id !== 'shiroor-toll');
  if (showAll) return passengerStops;
  return passengerStops.filter(
    (stop, index) =>
      index === 0 ||
      index === passengerStops.length - 1 ||
      !snapshot.skippedStopIds.includes(stop.id),
  );
}

export function projectVisibleSnapshot(allStops, visibleStops, position) {
  const full = projectSnapshot(allStops, position);
  return full ? projectJourney(visibleStops, full.distanceKm) : null;
}
