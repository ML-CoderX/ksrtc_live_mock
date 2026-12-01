import { readFile, writeFile } from 'node:fs/promises';

const directory = new URL('../data/', import.meta.url);
const read = async (name) =>
  JSON.parse(await readFile(new URL(name, directory), 'utf8'));
const [confirmed, current, candidateData, selectionData] = await Promise.all([
  read('confirmed-stop-list.json'),
  read('stops.json'),
  read('stop-candidates.json'),
  read('stop-selections.json'),
]);
if (
  Object.keys(selectionData.selections).some(
    (id) => !confirmed.stops.some((stop) => stop.id === id),
  )
)
  throw new Error('Unknown stop ID in stop-selections.json.');
const stops = confirmed.stops.map((stop, index) => {
  const base = current.stops.find((item) => item.id === stop.id);
  const selection = selectionData.selections[stop.id];
  if (!selection)
    return {
      ...base,
      id: stop.id,
      name: stop.name,
      sequence: index + 1,
      lat: null,
      lng: null,
      status: 'awaiting-user-coordinate-selection',
      provenance: null,
    };
  const common = {
    id: stop.id,
    name: stop.name,
    sequence: index + 1,
    direction: 'SOUTHBOUND',
    candidates: base.candidates,
    note: base.note,
    status: 'selected',
  };
  if (/^C\d+$/.test(selection)) {
    const candidate = candidateData.candidates.find(
      (point) => point.code === selection,
    );
    if (!candidate || !base.candidates.includes(selection))
      throw new Error(
        `${selection} is not a listed candidate for ${stop.name}.`,
      );
    if (
      candidate.kind === 'context-only' ||
      candidate.kind === 'different-terminal'
    )
      throw new Error(
        `${selection} is context only or a different terminal. Provide the actual stop's OSM map-pin URL instead.`,
      );
    return {
      ...common,
      lat: candidate.lat,
      lng: candidate.lng,
      provenance: {
        provider: 'OpenStreetMap',
        osmType: candidate.osmType,
        osmId: candidate.osmId,
        sourceUrl: candidate.sourceUrl,
        fetchedAt: candidate.fetchedAt,
        rawSource: candidate.rawSource,
        coordinateMethod: candidate.coordinateMethod,
        selection:
          candidate.kind === 'exact-bus-station'
            ? 'exact-osm-transit'
            : 'user-selected-osm-reference',
        requiresConfirmation: false,
        approvedIn: 'data/stop-selections.json',
        candidateCode: selection,
      },
    };
  }
  const url = new URL(selection);
  if (
    url.protocol !== 'https:' ||
    !['www.openstreetmap.org', 'openstreetmap.org'].includes(url.hostname)
  )
    throw new Error('Use an https OpenStreetMap link.');
  if (!url.searchParams.has('mlat') || !url.searchParams.has('mlon'))
    throw new Error(
      'Use an OSM marker link containing both mlat and mlon, not only a map viewport center.',
    );
  if (
    !url.searchParams.get('mlat').trim() ||
    !url.searchParams.get('mlon').trim()
  )
    throw new Error('OSM marker coordinates cannot be empty.');
  const lat = Number(url.searchParams.get('mlat'));
  const lng = Number(url.searchParams.get('mlon'));
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  )
    throw new Error(`Invalid OSM pin for ${stop.name}.`);
  return {
    ...common,
    lat,
    lng,
    provenance: {
      provider: 'OpenStreetMap',
      sourceUrl: url.href,
      selection: 'user-selected-osm-map-point',
      requiresConfirmation: false,
      approvedIn: 'data/stop-selections.json',
      coordinateMethod: 'explicit-user-selected-map-pin',
    },
  };
});
const missing = stops.filter((stop) => stop.lat === null);
await writeFile(
  new URL('stops.json', directory),
  JSON.stringify(
    {
      ...current,
      status: missing.length ? 'awaiting-coordinate-selection' : 'ready',
      stops,
      note: missing.length
        ? `${missing.length} user coordinate selections remain. Do not route or seed.`
        : `All ${stops.length} coordinates selected. Reverse direction uses the exact reversed sequence. References remain explicitly labelled in provenance.`,
    },
    null,
    2,
  ) + '\n',
);
console.log(
  missing.length
    ? `Saved partial selections; ${missing.length} remain unresolved. Route and database were not changed.`
    : 'All stop coordinates selected. Next run npm run data:fetch, then npm run seed.',
);
