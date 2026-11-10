import { readFile, writeFile, mkdir } from 'node:fs/promises';

const directory = new URL('../data/sources/', import.meta.url);
await mkdir(directory, { recursive: true });
const list = JSON.parse(
  await readFile(
    new URL('../data/confirmed-stop-list.json', import.meta.url),
    'utf8',
  ),
);
const headers = {
  'User-Agent': 'KaravaliCollegeDemo/0.2 (local educational map prototype)',
};
const bbox = '13.58,74.50,14.03,74.75';
const query = `[out:json][timeout:60];(nwr[highway=bus_stop](${bbox});nwr[amenity=bus_station](${bbox});nwr[public_transport=platform](${bbox});nwr[barrier=toll_booth](${bbox});nwr[place](${bbox});nwr[name~"Purvarg|Purwarg|Sarpan|Sodigad|Gorte|Shiroor|Shirur|Karikal|Karnigad|Yedth|Yedte|Byndoor|Baindur|Uppund|Maravant|Trasi|Thrasi",i](${bbox}););out center tags;`;
const overpassUrl = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
let overpass;
try {
  overpass = JSON.parse(
    await readFile(new URL('overpass-corridor.json', directory), 'utf8'),
  );
} catch {
  const response = await fetch(overpassUrl, {
    headers,
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
  const body = await response.json();
  if (body.remark)
    throw new Error(`Incomplete Overpass result: ${body.remark}`);
  overpass = {
    fetchedAt: new Date().toISOString(),
    sourceUrl: overpassUrl,
    query,
    ...body,
  };
  await writeFile(
    new URL('overpass-corridor.json', directory),
    JSON.stringify(overpass, null, 2) + '\n',
  );
}
console.log(`Overpass: ${overpass.elements.length} corridor features cached.`);
for (const stop of list.stops) {
  const cache = new URL(`nominatim-${stop.id}.json`, directory);
  let result;
  try {
    result = JSON.parse(await readFile(cache, 'utf8'));
  } catch {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.search = new URLSearchParams({
      q: stop.query,
      format: 'json',
      countrycodes: 'in',
      limit: '8',
      viewbox: '74.50,14.03,74.75,13.58',
      bounded: '1',
      namedetails: '1',
    });
    try {
      const response = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(25000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      result = {
        fetchedAt: new Date().toISOString(),
        sourceUrl: url.href,
        results: await response.json(),
      };
      await writeFile(cache, JSON.stringify(result, null, 2) + '\n');
    } catch (error) {
      result = { error: error.message, results: [] };
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
  const regex = new RegExp(stop.match, 'i');
  const matches = overpass.elements.filter((element) =>
    regex.test(
      Object.entries(element.tags || {})
        .filter(([key]) => key.includes('name'))
        .map(([, value]) => value)
        .join(' '),
    ),
  );
  console.log(
    JSON.stringify({
      stop: stop.id,
      nominatim: result.results.map((r) => ({
        id: `${r.osm_type}/${r.osm_id}`,
        name: r.name,
        type: `${r.class}/${r.type}`,
        lat: r.lat,
        lng: r.lon,
      })),
      overpass: matches.map((r) => ({
        id: `${r.type}/${r.id}`,
        name: r.tags.name,
        type:
          r.tags.highway ||
          r.tags.amenity ||
          r.tags.place ||
          r.tags.barrier ||
          'landmark',
        lat: r.lat ?? r.center?.lat,
        lng: r.lon ?? r.center?.lon,
      })),
    }),
  );
}
