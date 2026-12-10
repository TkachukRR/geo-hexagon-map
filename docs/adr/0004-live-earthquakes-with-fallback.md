# ADR 0004: Live earthquakes as the main data, sample regions as the fallback

- Status: accepted
- Date: 2026-12-10

## Context

The sample GeoJSON (13 colored regions from the original task) has no names or meaning, so a visitor cannot tell what the map shows. The demo should show real data from a public API and say what it is, without a backend and without API keys.

## Decision

- Load the USGS feed of M2.5+ earthquakes of the last 30 days (GeoJSON points, CORS enabled, no key) and group the quakes per H3 cell: number of quakes and strongest magnitude; the cell is colored by magnitude band.
- Keep the sample regions as a fallback: the worker tries the sources in order and moves to the next when a source fails, sends broken or empty data, or does not answer within 10 s. Once regions are on the map, a failure is reported instead.
- Show what the map displays in a collapsible panel above it, with the source link.
- Grouped points are not stored in IndexedDB: grouping takes milliseconds, and the feed changes every 15 minutes.

## Consequences

- The map shows meaningful, current data, and still works when the feed is down.
- The pipeline handles two kinds of data (points and polygons) behind one worker protocol.
- The start view is the whole world; the fallback moves the map to the sample regions unless the URL sets a view.
