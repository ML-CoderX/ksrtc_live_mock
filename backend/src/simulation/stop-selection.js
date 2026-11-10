import { distanceKm } from './geometry.js';
export function projectPoint(shape, point) {
  let best;
  for (let i = 1; i < shape.coordinates.length; i++) {
    const a = shape.coordinates[i - 1],
      b = shape.coordinates[i];
    const scale = Math.cos((point[1] * Math.PI) / 180);
    const dx = (b[0] - a[0]) * scale,
      dy = b[1] - a[1];
    const t = Math.max(
      0,
      Math.min(
        1,
        ((point[0] - a[0]) * scale * dx + (point[1] - a[1]) * dy) /
          (dx * dx + dy * dy || 1),
      ),
    );
    const snapped = [a[0] + (b[0] - a[0]) * t, a[1] + dy * t];
    const offsetKm = distanceKm(point, snapped);
    if (!best || offsetKm < best.offsetKm)
      best = {
        lat: snapped[1],
        lng: snapped[0],
        offsetKm,
        distanceKm:
          shape.cumulative[i - 1] +
          t * (shape.cumulative[i] - shape.cumulative[i - 1]),
      };
  }
  return best;
}
export function chooseCandidate(candidates, shape) {
  const eligible = candidates.filter(
    (c) =>
      ![
        'context-only',
        'landmark-reference',
        'toll-booth',
        'different-terminal',
      ].includes(c.kind),
  );
  const transit = eligible.filter(
    (c) => c.tags?.highway === 'bus_stop' || c.tags?.amenity === 'bus_station',
  );
  return (
    (transit.length ? transit : eligible)
      .map((candidate) => ({
        candidate,
        projection: projectPoint(shape, [candidate.lng, candidate.lat]),
      }))
      .sort((a, b) => a.projection.offsetKm - b.projection.offsetKm)[0] ?? null
  );
}
