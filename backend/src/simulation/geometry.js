const radians = (degrees) => (degrees * Math.PI) / 180;
export function distanceKm(a, b) {
  const latitude = radians(b[1] - a[1]);
  const longitude = radians(b[0] - a[0]);
  const term =
    Math.sin(latitude / 2) ** 2 +
    Math.cos(radians(a[1])) *
      Math.cos(radians(b[1])) *
      Math.sin(longitude / 2) ** 2;
  return (
    6371.0088 *
    2 *
    Math.atan2(Math.sqrt(term), Math.sqrt(Math.max(0, 1 - term)))
  );
}
export function prepareGeometry(geometry, sourceDistanceKm) {
  if (
    geometry?.type !== 'LineString' ||
    !Array.isArray(geometry.coordinates) ||
    geometry.coordinates.length < 2
  )
    throw new Error(
      'A stored route LineString with at least two coordinates is required.',
    );
  const coordinates = geometry.coordinates;
  if (
    !coordinates.every(
      (point) =>
        Array.isArray(point) &&
        point.length >= 2 &&
        Number.isFinite(point[0]) &&
        Number.isFinite(point[1]) &&
        Math.abs(point[0]) <= 180 &&
        Math.abs(point[1]) <= 90,
    )
  )
    throw new Error('The stored route contains invalid coordinates.');
  const cumulative = [0];
  for (let index = 1; index < coordinates.length; index++)
    cumulative.push(
      cumulative.at(-1) +
        distanceKm(coordinates[index - 1], coordinates[index]),
    );
  const geometricDistanceKm = cumulative.at(-1);
  if (!(geometricDistanceKm > 0))
    throw new Error('The route must have nonzero length.');
  const lengthKm = sourceDistanceKm ?? geometricDistanceKm;
  if (!Number.isFinite(lengthKm) || lengthKm <= 0)
    throw new Error('Route distance must be positive.');
  // Preserve source road-distance units while locating every position on the
  // real saved vertices; no straight-line hop between towns is introduced.
  return {
    coordinates,
    cumulative: cumulative.map(
      (distance) => (distance / geometricDistanceKm) * lengthKm,
    ),
    lengthKm,
  };
}
export function pointAtDistance(shape, distance) {
  const value = Math.max(0, Math.min(distance, shape.lengthKm));
  let low = 0;
  let high = shape.cumulative.length - 1;
  while (low + 1 < high) {
    const middle = (low + high) >>> 1;
    if (shape.cumulative[middle] <= value) low = middle;
    else high = middle;
  }
  const start = shape.coordinates[low];
  const end = shape.coordinates[high];
  const span = shape.cumulative[high] - shape.cumulative[low];
  const fraction = span > 0 ? (value - shape.cumulative[low]) / span : 0;
  return {
    lat: start[1] + (end[1] - start[1]) * fraction,
    lng: start[0] + (end[0] - start[0]) * fraction,
  };
}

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
