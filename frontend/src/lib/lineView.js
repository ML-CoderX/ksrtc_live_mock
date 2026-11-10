import { projectJourney, STOP_PITCH, STOP_ORIGIN } from './journey.js';

export { STOP_PITCH, STOP_ORIGIN };
export function projectSnapshot(stops, position) {
  if (
    !position ||
    !Number.isFinite(position.progressPercent) ||
    position.progressPercent < 0 ||
    position.progressPercent > 100
  )
    return null;
  const last = stops.findIndex((stop) => stop.id === position.lastStopId);
  const next = stops.findIndex((stop) => stop.id === position.nextStopId);
  if (last < 0 || next < last) return null;
  if (last === next)
    return position.progressPercent === 0
      ? projectJourney(stops, stops[last].distance_from_start_km)
      : null;
  const distance =
    stops[last].distance_from_start_km +
    ((stops[next].distance_from_start_km - stops[last].distance_from_start_km) *
      position.progressPercent) /
      100;
  return projectJourney(stops, distance);
}
export function stopState(stop, index, stops, snapshot) {
  if (index === 0) return 'start';
  if (snapshot.skippedStopIds.includes(stop.id)) return 'notStopping';
  if (stop.id === snapshot.position.nextStopId) return 'next';
  if (index === stops.length - 1) return 'end';
  const last = stops.findIndex(
    (item) => item.id === snapshot.position.lastStopId,
  );
  return index <= last ? 'passed' : 'upcoming';
}
