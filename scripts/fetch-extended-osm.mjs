import { writeFile } from 'node:fs/promises';

// A second, bounded lookup catches local landmarks whose tags do not say bus_stop.
const query =
  '[out:json][timeout:60];nwr[name](13.84,74.53,14.00,74.65);out center tags;';
const sourceUrl = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
const response = await fetch(sourceUrl, {
  headers: {
    'User-Agent': 'KaravaliCollegeDemo/0.2 (local educational map prototype)',
  },
  signal: AbortSignal.timeout(90000),
});
if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
const data = await response.json();
if (data.remark) throw new Error(`Incomplete Overpass result: ${data.remark}`);
await writeFile(
  new URL('../data/sources/overpass-northern-landmarks.json', import.meta.url),
  JSON.stringify(
    { fetchedAt: new Date().toISOString(), sourceUrl, query, ...data },
    null,
    2,
  ) + '\n',
);
console.log(`Cached ${data.elements.length} named northern landmarks.`);
for (const element of data.elements) {
  if (
    /purv|purw|sarpa|sodi|gort|karni|karikal|yedth|yedte|market|pete|toll|ಪೂರ್ವ|ಸರ್ಪ|ಸೋಡಿ|ಗೊರ್ಟೆ|ಕರ್ನಿ|ಕರಿಕಲ್/i.test(
      JSON.stringify(element.tags),
    )
  )
    console.log(JSON.stringify(element));
}
