export const STOP_PITCH = 152;
export const STOP_ORIGIN = 36;

// Display projection only. Distance is supplied by a snapshot; this module never moves a bus.
export function projectJourney(stops, distanceAlongRouteKm) {
  if (stops.length < 2 || !Number.isFinite(distanceAlongRouteKm)) return null;
  const distances = stops.map((stop) => stop.distance_from_start_km);
  if (
    distances[0] !== 0 ||
    distances.some(
      (distance, index) =>
        !Number.isFinite(distance) ||
        (index > 0 && distance <= distances[index - 1]),
    )
  )
    return null;
  const totalKm = distances.at(-1);
  const distanceKm = Math.max(0, Math.min(distanceAlongRouteKm, totalKm));
  const complete = distanceKm >= totalKm;
  let lastIndex = 0;
  while (lastIndex < stops.length - 1 && distances[lastIndex + 1] <= distanceKm)
    lastIndex++;
  const nextIndex = complete ? null : lastIndex + 1;
  const segmentKm = complete ? 0 : distances[nextIndex] - distances[lastIndex];
  const segmentProgress = complete
    ? 1
    : (distanceKm - distances[lastIndex]) / segmentKm;
  return {
    distanceKm,
    totalKm,
    complete,
    lastIndex,
    nextIndex,
    segmentKm,
    segmentProgress,
    progressPercent: (distanceKm / totalKm) * 100,
    markerY:
      STOP_ORIGIN + (lastIndex + (complete ? 0 : segmentProgress)) * STOP_PITCH,
  };
}

export function getFreshness(updatedAt, referenceTime) {
  const timestamp = Date.parse(updatedAt);
  const now =
    typeof referenceTime === 'number'
      ? referenceTime
      : Date.parse(referenceTime);
  if (!Number.isFinite(timestamp) || !Number.isFinite(now))
    return { state: 'Stale', ageSeconds: null };
  const ageSeconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  return {
    state: ageSeconds < 30 ? 'Fresh' : ageSeconds <= 90 ? 'Delayed' : 'Stale',
    ageSeconds,
  };
}
