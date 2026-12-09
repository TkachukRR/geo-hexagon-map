# ADR 0003: Cache H3 cells in IndexedDB, keyed by a fingerprint of the response

- Status: accepted
- Date: 2026-12-09

## Context

Converting a resolution takes from tens to hundreds of milliseconds in the worker, every visit. The natural cache key, the `ETag` header, cannot be read cross-origin from raw.githubusercontent.com.

## Decision

Store the H3 cells per resolution in IndexedDB under a key made of a cache version, an FNV-1a fingerprint of the response body (computed while streaming) and the resolution. Writing a new fingerprint removes the old entries. Any IndexedDB failure counts as a cache miss.

## Consequences

- A repeat visit shows resolution 5 from the cache in 32 ms instead of computing it.
- Changed data gets a new fingerprint, so a stale grid is never shown.
- A change in the conversion logic needs a bump of `CELL_CACHE_VERSION` in `cell-cache.ts`.
- Private browsing or a blocked IndexedDB only costs speed, not correctness.
