# Geo Hexagon Map

![CI](https://github.com/TkachukRR/geo-hexagon-map/actions/workflows/ci.yml/badge.svg)

![Preview](docs/preview.png)

An Angular 22 app that renders GeoJSON regions as an interactive H3 hexagon grid on a Leaflet map. Hexagon size follows the zoom level, and you can filter regions by color.

**Live demo:** https://geo-hexagon-map.netlify.app/

## Features

- **Coordinate conversion.** Source data in EPSG:3857 is converted to EPSG:4326 with [proj4js](https://proj4js.org).
- **Zoom-based H3 resolution.** Hexagon size changes with the zoom level (H3 resolution 2–6).
- **Per-resolution cache.** Hexagons for each resolution are computed once and reused.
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
| [geojson2h3](https://github.com/uber/geojson2h3) | 1.2 | GeoJSON polygon to H3 index conversion |
| [proj4](https://proj4js.org) | 2.12 | Coordinate transformation (EPSG:3857 to EPSG:4326) |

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
├── services/hexagon.service.ts  # loads the data, reprojects EPSG:3857 → 4326, converts to H3 cells (+ unit tests)
├── utils/hexagon-view.ts      # zoom → H3 resolution, color list, visible-hexagon filter (+ unit tests)
├── models/                    # GeoJSON feature and hexagon models
└── constants/url-data.constant.ts  # data source URL
```

## Data

The data is a GeoJSON `FeatureCollection` of `MultiPolygon` geometries in the EPSG:3857 projection. Each feature has a `COLOR_HEX` property, which sets the hexagon fill color.

Source: [gis-point/angular-hexagon-test](https://github.com/gis-point/angular-hexagon-test)

## License

[MIT](LICENSE)
