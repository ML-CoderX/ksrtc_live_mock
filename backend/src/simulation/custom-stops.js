import { randomUUID } from 'node:crypto';
import { pointAtDistance, projectPoint } from './geometry.js';

export function customStop(route, { name, distanceKm, point, services }) {
  const shape = route.directions.SOUTHBOUND;
  if (
    Array.isArray(point) &&
    point.length === 2 &&
    point.every(Number.isFinite)
  )
    distanceKm = projectPoint(shape, point).distanceKm;
  name = typeof name === 'string' && name.trim();
  if (
    !name ||
    name.length > 80 ||
    shape.stops.some((s) => s.name.toLowerCase() === name.toLowerCase())
  )
    throw new Error('Choose a unique stop name of up to 80 characters.');
  if (
    !Number.isFinite(distanceKm) ||
    distanceKm <= 0 ||
    distanceKm >= shape.lengthKm ||
    shape.stops.some(
      (s) => Math.abs(s.distance_from_start_km - distanceKm) < 0.3,
    )
  )
    throw new Error(
      'Choose a point on the route at least 300 m from every stop.',
    );
  if (
    !Array.isArray(services) ||
    !services.length ||
    !services.every((s) => ['FAST', 'ORDINARY'].includes(s))
  )
    throw new Error('Choose at least one valid service.');
  return {
    id: 'custom-' + randomUUID(),
    name,
    distance_from_start_km: distanceKm,
    ...pointAtDistance(shape, distanceKm),
    services: [...new Set(services)],
    is_custom: true,
  };
}

export function withCustomStops(base, custom) {
  const directions = {};
  for (const [direction, shape] of Object.entries(base.directions)) {
    const extra = custom.map((s) => ({
      ...s,
      distance_from_start_km:
        direction === 'SOUTHBOUND'
          ? s.distance_from_start_km
          : projectPoint(shape, [s.lng, s.lat]).distanceKm,
    }));
    const ordered = [...shape.stops.filter((s) => !s.is_custom), ...extra].sort(
      (a, b) => a.distance_from_start_km - b.distance_from_start_km,
    );
    const stops = ordered.map((s, i) => {
      const segmentKm = i
        ? s.distance_from_start_km - ordered[i - 1].distance_from_start_km
        : 0;
      if (
        i &&
        (!(segmentKm > 0) ||
          ((s.is_custom || ordered[i - 1].is_custom) && segmentKm < 0.3))
      )
        throw new Error(
          'A stop must be separated by 300 m in both directions.',
        );
      return { ...s, sequence: i + 1, segmentKm };
    });
    directions[direction] = { ...shape, stops };
  }
  return { ...base, directions };
}
