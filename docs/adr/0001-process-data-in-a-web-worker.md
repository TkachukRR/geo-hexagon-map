# ADR 0001: Process the data in a Web Worker, streamed

- Status: accepted
- Date: 2026-12-09

## Context

The source is a 19 MB GeoJSON (13 regions, about 491,000 points). The first version parsed it and ran the polygon → H3 conversion on the main thread: 1.5–6 s per resolution, during which the map was frozen. Lighthouse performance was 61 and Total Blocking Time about 10 s.

## Decision

Move parsing and conversion into a Web Worker. The worker reads the response as a stream, cuts out each feature as soon as it is complete and converts it, so the map can draw a region before the rest of the file has arrived. Borders are simplified (Ramer–Douglas–Peucker, tolerance 1/8 of the hexagon edge) before polygon fill, and the finest resolution is derived from the children of the one above.

## Consequences

- The main thread only draws: Total Blocking Time 30 ms, Lighthouse 100.
- The main bundle dropped from 684 kB to 319 kB; the worker (229 kB) loads in parallel.
- Simplification and the derived finest level make the grid differ from an exact fill along region borders (under 1% of cells for this data).
- The worker logic lives in `hexagon-engine.ts`, which is tested without a real worker.
