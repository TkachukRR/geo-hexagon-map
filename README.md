# Geo Hexagon Map

![CI](https://github.com/TkachukRR/geo-hexagon-map/actions/workflows/ci.yml/badge.svg)

![Live map: earthquakes of the last 30 days as H3 hexagons](docs/preview.jpg)

An Angular 22 app that shows live data as an interactive H3 hexagon grid on a Leaflet map: earthquakes of the last 30 days from the USGS feed, grouped into hexagons by location and colored by the strongest quake. Hexagon size follows the zoom level, and you can filter by magnitude. If the feed does not answer, the map falls back to sample GeoJSON regions.

**Live demo:** https://geo-hexagon-map.netlify.app/

## Features

- **Live earthquakes with a fallback.** Every M2.5+ earthquake of the last 30 days from the [USGS GeoJSON feed](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php), grouped per H3 cell (count and strongest magnitude). When the feed fails or does not answer within 10 s, the sample regions are loaded instead ([ADR 0004](docs/adr/0004-live-earthquakes-with-fallback.md)).
- **Strongest earthquakes.** The five strongest quakes of the feed with magnitude, place and time (UTC); choosing one moves the map to it and opens its details.
- **Description panel.** A panel above the map says what it shows and where the data comes from, in one to three lines; it collapses to its title row and remembers that.
- **Data as from an API, processed off the main thread.** The raw GeoJSON is streamed in a Web Worker; each region is drawn as soon as it has arrived, before the rest of the response. See [How the data is processed](#how-the-data-is-processed).
- **Zoom-based H3 resolution.** Hexagon size changes with the zoom level (H3 resolution 2–6); each resolution is computed on first use.
- **Two-level cache.** Hexagons per resolution in memory, H3 cells in IndexedDB keyed by a fingerprint of the response, so a repeat visit skips the computation.
- **Soft hexagons.** The edges are blurred in proportion to the size of the hexagons on the screen, so neighbours melt together but small cells keep their shape.
- **Hexagon coloring.** Earthquakes: by the magnitude band of the strongest quake in the cell (M<4, M4–5, M5–6, M6+). Sample regions: the `COLOR_HEX` of the GeoJSON feature.
- **Viewport culling.** Only hexagons inside the visible map bounds are drawn, on every copy of the world that is in view.
- **Start view button.** Goes back to the whole world, on a phone to the western Pacific, where most of the quakes are (or to the sample regions).
- **Layer filter.** Turn magnitude bands (or sample regions) on or off, with All / None controls; each color shows how many of its hexagons are in view.
- **Details on hover or tap.** One shared tooltip follows the hovered hexagon, or opens where you tap on a touch screen, and shows the number of quakes and the strongest one with its place and time (or the region and color), the H3 index and the resolution; there is no tooltip object per hexagon.
- **Shareable view.** Zoom, center and switched-off colors are kept in the address bar (`?z=8&c=21.5,39.8&hide=660000`), so a link opens the same map.
- **Hexagon counter.** A live `visible / total` count that updates on pan, zoom and filter changes.
- **Rendering performance.** Uses the Canvas renderer (`L.canvas`), a `LayerGroup` for batch updates, and RxJS-debounced pan events.

## Tech stack

| Library                                          | Version | Purpose                                                              |
| ------------------------------------------------ | ------- | -------------------------------------------------------------------- |
| [Angular](https://angular.dev)                   | 22.3    | Framework: standalone components, signals, zoneless change detection |
| [TypeScript](https://www.typescriptlang.org)     | 6.0     | Language                                                             |
| [RxJS](https://rxjs.dev)                         | 7.8     | Debounced map events                                                 |
| [Leaflet](https://leafletjs.com)                 | 1.9     | Interactive map rendering                                            |
| [h3-js](https://h3geo.org)                       | 4.5     | Hexagonal hierarchical grid                                          |
| [geojson2h3](https://github.com/uber/geojson2h3) | 1.3     | GeoJSON polygon to H3 index conversion (in the Web Worker)           |

## Getting started

```bash
npm ci           # Node 24, see .nvmrc
npm start        # ng serve, then open http://localhost:4200/
npm run build    # production build
npm test         # unit tests (Vitest, watch mode)
npm test -- --watch=false --coverage   # single run with coverage, as in CI
npm run lint     # ESLint (flat config, angular-eslint)
npm run format   # Prettier
```

## Quality and CI

- **CI** (one job, `.github/workflows/ci.yml`): gitleaks secret scan, commitlint, ESLint, Prettier, Vitest with a 90% coverage threshold, production build with a size budget.
- **Quality audits** on pull requests (`.github/workflows/quality.yml`): Lighthouse (`npm run audit:lighthouse`) and pa11y with axe and HTML_CodeSniffer, WCAG 2.2 AA (`npm run audit:a11y`, needs the build served on port 8080).
- **Tests**: zoom-to-resolution mapping, color filtering, streaming with the fallback to the next source, H3 conversion and its per-resolution cache, reprojection, and the map component with a stubbed data service.
- **Git hooks** (husky): lint-staged on commit, Conventional Commits on the commit message, no direct push to `master`.
- **Dependabot**: monthly grouped updates for npm and GitHub Actions.
- **Independent audits**: read-only reviews by Kilo Code and GitHub Copilot of a PR or of the whole repository, see [scripts/agents/README.md](scripts/agents/README.md).
- Rules for coding agents: [AGENTS.md](AGENTS.md). Architecture decisions: [docs/adr](docs/adr/).

## Project structure

```
src/app/
├── components/map/
│   ├── map.component.ts         # the page: loading, resolution per zoom, counter, status, shared view in the URL
│   └── hexagon-map.ts           # everything done with Leaflet: hexagon layer, viewport culling, tooltip, buttons
├── components/color-filter/     # filter hexagons by color
├── services/hexagon.service.ts  # main-thread side of the worker: regions as they stream in, hexagons per resolution
├── workers/
│   ├── hexagon.worker.ts        # Web Worker entry: messages in, messages out
│   ├── hexagon-engine.ts        # streaming and fallback logic (testable without a worker)
│   ├── quake-handler.ts, region-handler.ts  # what each kind of data becomes on the map
│   └── cell-cache.ts            # IndexedDB cache of H3 cells
├── geo/
│   ├── feature-stream.ts        # splits a streamed FeatureCollection into features; FNV-1a fingerprint
│   ├── mercator.ts              # EPSG:3857 → EPSG:4326
│   ├── simplify.ts              # Ramer–Douglas–Peucker polygon simplification
│   └── hexagon-grid.ts          # polygon → H3 cells, children for the finest level, cells → hexagons
├── utils/hexagon-view.ts        # zoom → H3 resolution, visible-hexagon filter
├── utils/hexagon-details.ts     # rows of the tooltip
├── components/quake-list/       # the strongest earthquakes, collapsible
├── components/info-panel/       # description panel above the map, collapsible
├── geo/earthquakes.ts           # USGS points → H3 cells with count and strongest magnitude
└── constants/data-sources.constant.ts  # data sources in fallback order, panel texts
```

## Data

**Earthquakes (default).** The USGS feed [`2.5_month.geojson`](https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_month.geojson): every earthquake of magnitude 2.5 or more worldwide in the last 30 days, a GeoJSON `FeatureCollection` of points, updated every 15 minutes. The worker streams it and groups the quakes per H3 cell; cells that cross the 180° meridian are unwrapped so they are drawn in one piece.

**Sample regions (fallback).** The source is a GeoJSON `FeatureCollection` of 13 `MultiPolygon` regions in EPSG:3857: 19 MB, about 491,000 points, 2.4 MB gzipped. Each feature has a `COLOR_HEX` property, which sets the hexagon color. It is loaded straight from [gis-point/angular-hexagon-test](https://github.com/gis-point/angular-hexagon-test), the way an API response would be.

## Problems and solutions

| Problem                                                                                                                                                              | Solution                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The source is a 19 MB GeoJSON with about 491,000 points; parsing it and converting polygons to H3 took 1.5–6 s per zoom level on the main thread, and the map froze. | Parsing and conversion run in a Web Worker ([ADR 0001](docs/adr/0001-process-data-in-a-web-worker.md)).                                                      |
| The user saw nothing until the whole file had downloaded and been processed.                                                                                         | The response is streamed; each region is converted and drawn as soon as it arrives.                                                                          |
| Polygon fill was slow because of border detail far smaller than a hexagon.                                                                                           | Borders are simplified (Ramer–Douglas–Peucker) to 1/8 of the hexagon edge before the fill; the finest level is derived from the children of the level above. |
| Precomputing hexagons at build time was the fastest option, but it only works for fixed data.                                                                        | Dropped in favor of processing the raw data at runtime, as for a real API ([ADR 0002](docs/adr/0002-raw-data-from-the-network.md)).                          |
| Every visit repeated the same computation; `ETag` is not readable cross-origin.                                                                                      | H3 cells are cached in IndexedDB under a fingerprint of the response ([ADR 0003](docs/adr/0003-indexeddb-cell-cache.md)).                                    |

Result: Lighthouse performance 61 → 100, Total Blocking Time ~10 s → 30 ms, initial bundle 684 kB → 319 kB, and on a repeat visit resolution 5 comes from the cache in 32 ms. Details below.

## How the data is processed

Everything below runs in a Web Worker, so the map stays responsive.

1. **Streaming.** The response body is read chunk by chunk. `FeatureStreamSplitter` cuts out each feature as soon as its closing brace arrives; only that feature goes through `JSON.parse`.
2. **Per region.** The region is reprojected from Web Mercator, converted to H3 cells at the current resolution and sent to the map right away, so regions appear one by one.
3. **Simplification.** Before polygon fill, borders are simplified (Ramer–Douglas–Peucker) with a tolerance of 1/8 of the hexagon edge. Detail far below the cell size does not change which cell centres are inside, but it is what makes polygon fill slow.
4. **Finest level from the one above.** Resolution 6 is the children of resolution 5 (`cellToChildren`) instead of a polygon fill: milliseconds instead of seconds, and it differs from an exact fill only along region borders (under 1% of cells for this data).
5. **On demand and cached.** Other resolutions are computed when the zoom needs them. The cells are stored in IndexedDB under an FNV-1a fingerprint of the response (`ETag` is not readable cross-origin here), so a repeat visit, or the same data from the server's HTTP cache, skips the computation. Changed data gets a new fingerprint and replaces the old entries.

## Performance

Measured on a local production build (Lighthouse mobile preset, Playwright for timings).

|                         | Before                                     | After                                                         |
| ----------------------- | ------------------------------------------ | ------------------------------------------------------------- |
| Polygon → H3 conversion | 1.5–6 s per resolution, on the main thread | 20–450 ms per resolution in a Web Worker, 0 on a repeat visit |
| Map while converting    | frozen                                     | responsive, regions appear one by one                         |
| Initial JS bundle       | 684 kB                                     | 319 kB (+ 229 kB worker, loaded in parallel)                  |
| Lighthouse performance  | 61                                         | 100                                                           |
| Total Blocking Time     | ~10 s                                      | 30 ms                                                         |

## License

[MIT](LICENSE)
