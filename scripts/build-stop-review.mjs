import { readFile, writeFile } from 'node:fs/promises';

const data = new URL('../data/', import.meta.url);
const read = async (name) =>
  JSON.parse(await readFile(new URL(name, data), 'utf8'));
const [confirmed, corridor, northern] = await Promise.all([
  read('confirmed-stop-list.json'),
  read('sources/overpass-corridor.json'),
  read('sources/overpass-northern-landmarks.json'),
]);
const existing = await read('stops.json');
if (existing.status === 'ready')
  throw new Error(
    'Coordinates are already approved. This review builder will not replace approved data.',
  );
const definitions = [
  ['C01', 'node', 1722528729, 'Bhatkal KSRTC stand', 'exact-bus-station'],
  [
    'C02',
    'node',
    11034254375,
    'Unnamed bus stop south of Bhatkal',
    'unnamed-bus-stop',
  ],
  [
    'C03',
    'node',
    6190470722,
    'Unnamed health subcentre south of Bhatkal',
    'context-only',
  ],
  ['C04', 'node', 3463574001, 'Belake village reference', 'context-only'],
  [
    'C05',
    'node',
    6398561093,
    'Shiroor Check Post (post office)',
    'context-only',
  ],
  [
    'C06',
    'node',
    7822994904,
    'Unnamed toll booth, east carriageway',
    'toll-booth',
  ],
  [
    'C07',
    'node',
    7822994993,
    'Unnamed toll booth, west carriageway',
    'toll-booth',
  ],
  ['C08', 'node', 245625418, 'Shiroor village reference', 'village-reference'],
  [
    'C09',
    'node',
    2789984079,
    'Grama Panchatayath Office, Shiroor',
    'landmark-reference',
  ],
  [
    'C10',
    'node',
    11003121237,
    'Pete Shri Venkataramana Temple',
    'landmark-reference',
  ],
  [
    'C11',
    'node',
    11034230600,
    'Unnamed bus stop south of Shiroor village reference',
    'unnamed-bus-stop',
  ],
  [
    'C12',
    'node',
    11034167040,
    'Unnamed bus stop north of Byndoor',
    'unnamed-bus-stop',
  ],
  [
    'C13',
    'node',
    11034251559,
    'Unnamed bus stop near northern Yedthare school area',
    'unnamed-bus-stop',
  ],
  [
    'C14',
    'node',
    2790759327,
    'Government Model Higher Primary School, Byndoor, Yedthare',
    'landmark-reference',
  ],
  [
    'C15',
    'node',
    2790766757,
    'Government Higher Primary School Yedthere, Byndoor',
    'landmark-reference',
  ],
  [
    'C16',
    'node',
    11034230601,
    'Unnamed bus stop beside southern Yedthere school',
    'unnamed-bus-stop',
  ],
  ['C17', 'node', 245625219, 'Bainduru town reference', 'town-reference'],
  [
    'C18',
    'node',
    11034195147,
    'Unnamed bus stop south of Byndoor town reference',
    'unnamed-bus-stop',
  ],
  [
    'C19',
    'node',
    11034266194,
    'Unnamed bus stop near Uppunda',
    'unnamed-bus-stop',
  ],
  ['C20', 'node', 4035322445, 'Uppunda village reference', 'village-reference'],
  [
    'C21',
    'node',
    2794825397,
    'Maravante village reference',
    'village-reference',
  ],
  [
    'C22',
    'node',
    3824546661,
    'Maravanthe Beach viewpoint',
    'landmark-reference',
  ],
  ['C23', 'node', 1990744367, 'Trasi village reference', 'village-reference'],
  [
    'C24',
    'way',
    188446896,
    'Kundapur KSRTC stand (OSM area center)',
    'exact-bus-station',
  ],
  [
    'C25',
    'node',
    1993275325,
    'New Kundapur Bus Terminal — different from KSRTC stand',
    'different-terminal',
  ],
];
const candidates = definitions.map(([code, type, id, label, kind]) => {
  const source = [corridor, northern].find((body) =>
    body.elements.some((e) => e.type === type && e.id === id),
  );
  const element = source.elements.find((e) => e.type === type && e.id === id);
  return {
    code,
    label,
    kind,
    lat: element.lat ?? element.center.lat,
    lng: element.lon ?? element.center.lon,
    osmType: type,
    osmId: id,
    sourceUrl: `https://www.openstreetmap.org/${type}/${id}`,
    tags: element.tags,
    coordinateMethod: element.center
      ? 'overpass-bounding-box-center'
      : 'osm-node',
    fetchedAt: source.fetchedAt,
    rawSource:
      source === corridor
        ? 'sources/overpass-corridor.json'
        : 'sources/overpass-northern-landmarks.json',
  };
});
const review = {
  'bhatkal-ksrtc': {
    selected: 'C01',
    candidates: ['C01'],
    note: 'Exact named KSRTC bus station, is_in=Bhatkal.',
  },
  purvarga: {
    candidates: ['C02', 'C03'],
    note: 'No exact name match. C02 is an unnamed bus stop; C03 is context only. Identify the actual stop on OSM.',
  },
  sarpankatte: {
    candidates: ['C02', 'C04'],
    note: 'No exact name match. C02 is an unnamed bus stop, not an identified Sarpankatte stop. C04 is context only.',
  },
  sodigadde: {
    candidates: ['C04', 'C05'],
    note: 'No exact name match or defensible bus-stop candidate. Both points are context only; please provide an OSM pin.',
  },
  gorte: {
    candidates: ['C04', 'C05'],
    note: 'No exact name match or defensible bus-stop candidate. Both points are context only; please provide an OSM pin.',
  },
  shiroor: {
    candidates: ['C08', 'C11'],
    note: 'Village reference or unnamed bus stop. Shiroor railway station was excluded. C08 lies south of the toll booths, so selecting it here would require backtracking in the supplied sequence.',
  },
  'shiroor-toll': {
    candidates: ['C06', 'C07'],
    note: 'Two real unnamed OSM toll booths; please confirm which represents this stop. They are about 27 m apart on opposite carriageways.',
  },
  karikalkatte: {
    candidates: ['C09', 'C11'],
    note: 'No exact name match. These are Shiroor-area context/unnamed stop references. Karikallu near Bhatkal was excluded as a different locality.',
  },
  'shiroor-market': {
    candidates: ['C08', 'C09'],
    note: 'No market-specific OSM point. Village and panchayat references need confirmation or a replacement OSM pin.',
  },
  'shiroor-pete': {
    candidates: ['C10', 'C11'],
    note: 'Pete temple is a named landmark, not a mapped bus stop. An unnamed stop is another reference; please choose or provide a pin.',
  },
  karnigadde: {
    candidates: ['C11', 'C12'],
    note: 'No exact name match. Two unnamed OSM bus stops in the Shiroor–Byndoor section are shown for identification, not assigned to Karnigadde.',
  },
  yedthere: {
    candidates: ['C13', 'C14', 'C15', 'C16'],
    note: 'Two different school areas carry Yedthare/Yedthere names. C13/C16 are actual unnamed bus stops. C16 lies south of Byndoor town and would require backtracking if Byndoor uses C17.',
  },
  byndoor: {
    candidates: ['C17', 'C18'],
    note: 'Town reference or unnamed bus stop to its south; no named bus stand found.',
  },
  uppunda: {
    candidates: ['C19', 'C20'],
    note: 'Unnamed mapped bus stop near Uppunda or village reference; not automatically assigned.',
  },
  maravanthe: {
    candidates: ['C21', 'C22'],
    note: 'Village reference and beach viewpoint are distinct. Neither is tagged as a bus stop.',
  },
  trasi: {
    candidates: ['C23'],
    note: 'Village reference only; please approve it as a demo reference or provide the actual bus-stop OSM pin.',
  },
  'kundapur-ksrtc': {
    selected: 'C24',
    candidates: ['C24', 'C25'],
    note: 'Exact KSRTC bus station area. C24 is its OSM bounding-box center, not a verified driveway entrance. C25 is a different bus terminal and was not selected.',
  },
};
const stops = confirmed.stops.map((stop, index) => {
  const detail = review[stop.id];
  const point = candidates.find(
    (candidate) => candidate.code === detail.selected,
  );
  return {
    id: stop.id,
    name: stop.name,
    sequence: index + 1,
    direction: 'SOUTHBOUND',
    lat: point?.lat ?? null,
    lng: point?.lng ?? null,
    status: point
      ? 'exact-osm-transit-match'
      : 'awaiting-user-coordinate-selection',
    candidates: detail.candidates,
    note: detail.note,
    provenance: point
      ? {
          provider: 'OpenStreetMap',
          osmType: point.osmType,
          osmId: point.osmId,
          sourceUrl: point.sourceUrl,
          fetchedAt: point.fetchedAt,
          rawSource: point.rawSource,
          coordinateMethod: point.coordinateMethod,
          selection: 'exact-osm-transit',
          requiresConfirmation: false,
        }
      : null,
  };
});
await writeFile(
  new URL('stop-candidates.json', data),
  JSON.stringify(
    { attribution: '© OpenStreetMap contributors, ODbL 1.0', candidates },
    null,
    2,
  ) + '\n',
);
await writeFile(
  new URL('stops.json', data),
  JSON.stringify(
    {
      routeId: 'bhatkal-kundapur',
      status: 'awaiting-coordinate-selection',
      listConfirmedBy: confirmed.confirmedBy,
      listConfirmedOn: confirmed.confirmedOn,
      note: 'The 17 names and their order are confirmed. 15 coordinate selections remain unresolved; null values are intentional and must never be seeded. Reverse direction uses the exact reversed sequence.',
      stops,
    },
    null,
    2,
  ) + '\n',
);
const lines = [
  '# Stop coordinate review — action needed before routing and seeding',
  '',
  'Your 17 stop names and their sequence are preserved exactly. Both KSRTC endpoint matches were found. The other 15 coordinates need your choice; no nearest-point guesses have been inserted.',
  '',
  'Run `npm run dev`, then open [the candidate map](http://localhost:5173/stop-review.html). Choose a stop on the left to see its OSM candidates. Reply in chat with `stop name = Cxx`, or an OpenStreetMap map-pin link for the actual stop. Context-only points are orientation aids; they are not proposed replacements for missing bus stops.',
  '',
  'A village, health centre, school, temple, or viewpoint is **not** a bus stand. Approving one uses it only as an explicitly approved demo reference. The unnamed bus stops are real mapped bus-stop features, but their local names cannot be verified from OSM.',
  '',
  '## The confirmed sequence and unresolved choices',
  '',
  '| # | Stop | Candidate codes | Finding |',
  '| --- | --- | --- | --- |',
  ...stops.map(
    (stop) =>
      `| ${stop.sequence} | ${stop.name} | ${stop.candidates.join(', ')}${review[stop.id].selected ? ` (selected ${review[stop.id].selected})` : ''} | ${stop.note} |`,
  ),
  '',
  '## Candidate points — all coordinates retrieved from OSM',
  '',
  '| Code | OSM feature | Kind | Latitude | Longitude | Coordinate method |',
  '| --- | --- | --- | --- | --- | --- |',
  ...candidates.map(
    (c) =>
      `| ${c.code} | [${c.label}](${c.sourceUrl}) | ${c.kind} | ${c.lat} | ${c.lng} | ${c.coordinateMethod} |`,
  ),
  '',
  '## Order checks before routing',
  '',
  '- Shiroor village (C08, 13.9131173 N) lies south of the toll booths (C06/C07, about 13.93356 N). If Shiroor means C08, the current Shiroor → toll order doubles back north. Please clarify the Shiroor stop or approve an order change. Nothing has been reordered.',
  '- Yedthere has northern and southern candidate school areas. The southern bus stop C16 (13.8516979 N) is south of Byndoor town C17 (13.8662536 N). Please choose the intended Yedthere location.',
  '- These are candidate checks, not proof that your local stop order is wrong. Local stop names can refer to different places from OSM village labels.',
  '',
  '## Source records',
  '',
  '- `sources/overpass-corridor.json`: all bus stops, bus stations, platforms, toll booths, places, and matching names in the corridor query.',
  '- `sources/overpass-northern-landmarks.json`: additional named northern landmarks to check alternate local names.',
  '- `sources/nominatim-*.json`: individual cached searches for every requested stop, including empty results.',
  '- Source files include queries, request URLs and fetch timestamps. Rail stations/platforms and the similarly named Karikallu near Bhatkal were excluded.',
  '',
  'No production route was regenerated through unresolved stops, and no production database seed was run. `npm run data:fetch` and `npm run seed` will fail clearly until every stop is selected.',
  '',
  'Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).',
];
await writeFile(new URL('STOP_REVIEW.md', data), lines.join('\n') + '\n');
console.log(
  'Saved 17 confirmed stop entries, 25 real OSM candidates, and data/STOP_REVIEW.md. Fifteen coordinate choices remain pending.',
);
