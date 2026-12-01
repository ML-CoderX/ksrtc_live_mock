// Stops are ordered by distance in the bus's direction of travel.
export function rideProgress(stops, bus, { from, to }) {
  const served = stops.filter((stop) => !bus.skippedStopIds?.includes(stop.id));
  const originIndex = served.findIndex((stop) => stop.id === from);
  const destinationIndex = served.findIndex((stop) => stop.id === to);
  const distance = bus.distanceAlongRouteKm;
  if (
    originIndex < 0 ||
    destinationIndex <= originIndex ||
    !Number.isFinite(distance)
  )
    return { state: 'unavailable' };

  const origin = served[originIndex];
  const destination = served[destinationIndex];
  if (
    bus.dwellingStopId === to ||
    distance >= destination.distance_from_start_km
  )
    return { state: 'arrived', destination };
  if (bus.dwellingStopId !== from && distance < origin.distance_from_start_km)
    return { state: 'approaching', origin, destination };

  const dwellingIndex = served.findIndex(
    (stop) => stop.id === bus.dwellingStopId,
  );
  const nextIndex = served.findIndex(
    (stop, index) =>
      index > dwellingIndex && stop.distance_from_start_km > distance,
  );
  const previous = served[destinationIndex - 1];
  return {
    state: 'riding',
    origin,
    destination,
    next: served[nextIndex],
    remaining: destinationIndex - nextIndex + 1,
    alertDue:
      nextIndex === destinationIndex &&
      bus.status === 'RUNNING' &&
      bus.dwellingStopId !== previous.id &&
      distance > previous.distance_from_start_km,
  };
}
