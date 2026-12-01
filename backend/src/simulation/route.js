import { readFile } from 'node:fs/promises';
import { prepareGeometry } from './geometry.js';
import { DIRECTIONS } from './config.js';

export async function loadFleetRoute() {
  const [route, stopData] = await Promise.all(
    ['route', 'stops'].map(async (name) =>
      JSON.parse(
        await readFile(
          new URL(`../../../data/${name}.json`, import.meta.url),
          'utf8',
        ),
      ),
    ),
  );
  return routeFromData(route, stopData);
}
export function routeFromData(route, stopData) {
  const provisional =
    route.status === 'provisional-projected-route' &&
    stopData.status === 'provisional';
  const complete =
    provisional || (route.status === 'ready' && stopData.status === 'ready');
  const directions = {};
  for (const direction of DIRECTIONS) {
    const south = direction === 'SOUTHBOUND';
    const source = complete ? route.directions?.[direction] : null;
    if (complete && !source)
      throw new Error(`Confirmed route is missing ${direction} geometry.`);
    const geometry =
      source?.geometry ||
      (south
        ? route.geometry
        : {
            type: 'LineString',
            coordinates: [...route.geometry.coordinates].reverse(),
          });
    const shape = prepareGeometry(
      geometry,
      source?.distanceKm ?? route.distanceKm,
    );
    let stops;
    if (complete) {
      const passengerStops = stopData.stops.filter(
        (stop) => stop.id !== 'shiroor-toll',
      );
      const ordered = south ? passengerStops : [...passengerStops].reverse();
      stops = ordered.map((stop, index) => ({
        id: stop.id,
        name: stop.name,
        lat: stop.lat,
        lng: stop.lng,
        sequence: index + 1,
        distance_from_start_km:
          index === 0
            ? 0
            : index === ordered.length - 1
              ? shape.lengthKm
              : south
                ? stop.distance_from_start_km
                : stop.direction_distances_from_start_km?.NORTHBOUND,
      }));
    } else {
      // The previously approved town-center preview is usable road geometry,
      // but is not evidence for any of the unresolved intermediate stops.
      const endpoints = south
        ? route.endpoints
        : [...route.endpoints].reverse();
      stops = endpoints.map((point, index) => ({
        id:
          south === (index === 0)
            ? 'bhatkal-town-reference'
            : 'kundapur-town-reference',
        name: `${point.name} (OSM town reference)`,
        lat: point.lat,
        lng: point.lng,
        sequence: index + 1,
        distance_from_start_km: index === 0 ? 0 : shape.lengthKm,
      }));
    }
    if (
      stops.length < 2 ||
      stops.some(
        (stop, index) =>
          !Number.isFinite(stop.distance_from_start_km) ||
          (index > 0 &&
            stop.distance_from_start_km <=
              stops[index - 1].distance_from_start_km),
      )
    )
      throw new Error(
        `Every ${direction} stop requires a strictly increasing measured route distance.`,
      );
    directions[direction] = { ...shape, stops };
  }
  return {
    id: route.id,
    name: route.name,
    status: provisional
      ? 'provisional-stops'
      : complete
        ? 'confirmed-stops'
        : 'town-center-preview',
    provenance: {
      sourceFile: 'data/route.json',
      fetchedAt: route.fetchedAt,
      attribution: route.attribution,
    },
    warnings: complete
      ? []
      : [
          'Intermediate stop coordinates/distances are not approved. This fleet uses the saved OSM/OSRM town-center preview with two reference endpoints only; no intermediate stops or dwell locations have been invented.',
        ],
    directions,
  };
}
