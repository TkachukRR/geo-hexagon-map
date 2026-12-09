// Precomputes the H3 hexagon grid for every zoom-dependent resolution, so the
// browser downloads a small list of cell ids instead of 19 MB of polygons and
// never runs the polygon-to-H3 conversion itself.
//
// Usage: node scripts/data/build-hexagons.mjs [source.json]
//   With no argument the source GeoJSON is downloaded from SOURCE_URL.
// Output: public/data/hexagons.json
import { readFile, writeFile } from 'node:fs/promises';
import proj4 from 'proj4';
import geojson2h3 from 'geojson2h3';

const SOURCE_URL =
  'https://raw.githubusercontent.com/gis-point/angular-hexagon-test/main/data.json';
// Must match the resolutions used by resolutionForZoom() in src/app/utils/hexagon-view.ts.
const RESOLUTIONS = [2, 3, 4, 5, 6];
const OUTPUT = new URL('../../public/data/hexagons.json', import.meta.url);

async function readSource(path) {
  if (path) return JSON.parse(await readFile(path, 'utf8'));
  const response = await fetch(SOURCE_URL);
  if (!response.ok) throw new Error(`Download failed: ${response.status} ${SOURCE_URL}`);
  return response.json();
}

/** The source is in Web Mercator (EPSG:3857); H3 needs WGS84 longitude/latitude. */
function toWgs84(feature) {
  return {
    ...feature,
    geometry: {
      ...feature.geometry,
      coordinates: feature.geometry.coordinates.map(polygon =>
        polygon.map(ring => ring.map(point => proj4('EPSG:3857', 'EPSG:4326', point)))
      ),
    },
  };
}

const source = await readSource(process.argv[2]);
const started = performance.now();
const regions = source.features.map(toWgs84).map(feature => ({
  id: feature.properties.ID,
  color: '#' + feature.properties.COLOR_HEX,
  cells: Object.fromEntries(
    RESOLUTIONS.map(resolution => [resolution, geojson2h3.featureToH3Set(feature, resolution)])
  ),
}));

const output = { source: SOURCE_URL, resolutions: RESOLUTIONS, regions };
await writeFile(OUTPUT, JSON.stringify(output) + '\n');

const counts = RESOLUTIONS.map(
  r => `res ${r}: ${regions.reduce((sum, region) => sum + region.cells[r].length, 0)}`
);
console.log(
  `${regions.length} regions, ${counts.join(', ')}; ${Math.round(performance.now() - started)} ms`
);
