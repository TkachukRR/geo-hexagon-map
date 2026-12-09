# ADR 0002: Treat the data as an API response, no build-time precompute

- Status: accepted
- Date: 2026-12-09

## Context

Precomputing the hexagons at build time and shipping them as small static files was measured to be the fastest option (about 77 kB brotli for all resolutions). It only works while the data is fixed and known at build time.

## Decision

Load the raw GeoJSON from the network at runtime, the way a real API response would arrive, and do all processing in the client (ADR 0001). The precompute script and its static output were removed.

## Consequences

- The app works unchanged if the data source changes or becomes dynamic.
- The first visit downloads the full response (2.4 MB gzipped); streaming keeps the first hexagons on screen early instead of after the whole download.
- Repeat visits rely on the cache from ADR 0003.
