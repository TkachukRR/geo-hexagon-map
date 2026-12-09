# Geo Hexagon Map

![CI](https://github.com/TkachukRR/geo-hexagon-map/actions/workflows/ci.yml/badge.svg)

![Preview](docs/preview.png)

An Angular 22 app that renders GeoJSON regions as an interactive H3 hexagon grid on a Leaflet map. Hexagon size follows the zoom level, and you can filter regions by color.

**Live demo:** https://geo-hexagon-map.netlify.app/

## Features

- **Precomputed H3 grid.** A build-time script reprojects the source polygons (EPSG:3857 → 4326, [proj4js](https://proj4js.org)) and converts them to H3 cells for every resolution. The app downloads only the cell ids. See [Performance](#performance).
- **Zoom-based H3 resolution.** Hexagon size changes with the zoom level (H3 resolution 2–6).
- **Per-resolution cache.** Hexagon boundaries for each resolution are built once, on first use, and reused.
- **Hexagon coloring.** Each hexagon takes the `COLOR_HEX` of its GeoJSON feature.
- **Viewport culling.** Only hexagons inside the visible map bounds are drawn.
- **Layer filter.** Turn regions on or off by color, with All / None controls.
- **Hover tooltip.** Shows the region ID, H3 index, resolution and color.
- **Hexagon counter.** A live `visible / total` count that updates on pan, zoom and filter changes.
- **Rendering performance.** Uses the Canvas renderer (`L.canvas`), a `LayerGroup` for batch updates, and RxJS-debounced pan events.

## Tech stack

| Library | Version | Purpose |
|---|---|---|
| [Angular](https://angular.dev) | 22.3 | Framework: standalone components, signals, zoneless change detection |
| [TypeScript](https://www.typescriptlang.org) | 6.0 | Language |
| [RxJS](https://rxjs.dev) | 7.8 | Debounced map events |
| [Leaflet](https://leafletjs.com) | 1.9 | Interactive map rendering |
| [h3-js](https://h3geo.org) | 4.1 | Hexagonal hierarchical grid |
| [geojson2h3](https://github.com/uber/geojson2h3) | 1.3 | GeoJSON polygon to H3 index conversion (build-time script only) |
| [proj4](https://proj4js.org) | 2.23 | Coordinate transformation, EPSG:3857 to EPSG:4326 (build-time script only) |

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
- **Tests**: zoom-to-resolution mapping, color filtering, H3 conversion and its per-resolution cache, reprojection, and the map component with a stubbed data service.
- **Git hooks** (husky): lint-staged on commit, Conventional Commits on the commit message, no direct push to `master`.
- **Dependabot**: monthly grouped updates for npm and GitHub Actions.
- **Independent audits**: read-only reviews by Kilo Code and GitHub Copilot of a PR or of the whole repository, see [scripts/agents/README.md](scripts/agents/README.md).
- Rules for coding agents: [AGENTS.md](AGENTS.md).

## Project structure

```
src/app/
├── components/map/            # Leaflet map that renders the hexagons
├── components/color-filter/   # filter hexagons by color
├── services/hexagon.service.ts  # loads the precomputed cells, builds hexagon boundaries per resolution (+ unit tests)
├── utils/hexagon-view.ts      # zoom → H3 resolution, color list, visible-hexagon filter (+ unit tests)
├── models/                    # GeoJSON feature and hexagon models
└── constants/url-data.constant.ts  # data source URL
```

## Data

The source is a GeoJSON `FeatureCollection` of 13 `MultiPolygon` regions in EPSG:3857 (19 MB, about 491,000 points). Each feature has a `COLOR_HEX` property, which sets the hexagon color. Source: [gis-point/angular-hexagon-test](https://github.com/gis-point/angular-hexagon-test).

`npm run data:build` (`scripts/data/build-hexagons.mjs`) downloads it, reprojects it and writes the H3 cells of every resolution to `public/data/hexagons.json`, which is committed. Pass a local file to skip the download: `npm run data:build -- data.json`.

## Performance

| | Before | After |
|---|---|---|
| Data downloaded | 19 MB GeoJSON | 0.8 MB JSON, about 80 KB with Brotli |
| Polygon → H3 conversion in the browser | 1.5–6 s per resolution, on the main thread | none (done at build time) |
| Initial JS bundle | 684 kB | 528 kB (proj4 and geojson2h3 left the bundle) |
| Lighthouse performance (mobile, local build) | 61 | 99 |
| Total Blocking Time | ~10 s | 130 ms |

## License

[MIT](LICENSE)
