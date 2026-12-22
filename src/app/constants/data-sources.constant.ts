/** Where the map data comes from; the worker tries the sources in order. */
export interface DataSourceConfig {
  id: DataSourceId;
  url: string;
  /** `points`: events grouped into hexagons; `regions`: polygons filled with hexagons. */
  kind: 'points' | 'regions';
}

export type DataSourceId = 'earthquakes' | 'sample';

/** USGS: every earthquake of magnitude 2.5+ worldwide in the last 30 days, updated every 15 min. */
export const EARTHQUAKES_URL =
  'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_month.geojson';

/**
 * Fallback: the sample data of the original task (13 regions, EPSG:3857, ~19 MB, ~2.4 MB
 * gzipped), used when the earthquake feed does not answer.
 */
export const SAMPLE_URL =
  'https://raw.githubusercontent.com/gis-point/angular-hexagon-test/main/data.json';

export const DATA_SOURCES: readonly DataSourceConfig[] = [
  { id: 'earthquakes', url: EARTHQUAKES_URL, kind: 'points' },
  { id: 'sample', url: SAMPLE_URL, kind: 'regions' },
];

/** What the description panel says about the data on the map. */
export interface DataDescription {
  title: string;
  text: string;
  link?: string;
  linkText?: string;
}

/** Until a source answers. */
export const LOADING_DESCRIPTION: DataDescription = { title: 'Loading map data…', text: '' };

/** When no source could be loaded. */
export const FAILURE_DESCRIPTION: DataDescription = {
  title: 'Map data is not available',
  text: 'Neither the live earthquake feed nor the sample data could be loaded. Check your connection and reload the page.',
};

export const SOURCE_DESCRIPTIONS: Record<DataSourceId, DataDescription> = {
  earthquakes: {
    title: 'Earthquakes, last 30 days',
    text: 'Every M2.5+ quake worldwide, live. A hexagon groups the quakes inside it and takes the color of the strongest; zoom in for smaller ones.',
    link: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php',
    linkText: 'USGS',
  },
  sample: {
    title: 'Sample regions (fallback)',
    text: 'The live earthquake feed is not available, so the map shows the sample data of the original task: 13 regions from a 19 MB GeoJSON.',
    link: 'https://github.com/gis-point/angular-hexagon-test',
    linkText: 'Sample data',
  },
};
