import { DataSourceConfig } from '../constants/data-sources.constant';
import {
  MAGNITUDE_BANDS,
  QuakeFeatureModel,
  quakeHexagons,
  strongestQuakes,
  toQuakePoint,
} from '../geo/earthquakes';
import { FeatureStreamSplitter, Fnv1aHash } from '../geo/feature-stream';
import {
  FINEST_RESOLUTION,
  RegionGeometry,
  fillRegions,
  refineRegions,
  toHexagons,
} from '../geo/hexagon-grid';
import { multiPolygonToLngLat } from '../geo/mercator';
import { HexagonModel } from '../models/hexagon.model';
import { QuakeModel } from '../models/quake.model';
import { RegionCellsModel, RegionModel } from '../models/region.model';
import { SourceFeatureModel } from '../models/source-data.model';
import { CellCache } from './cell-cache';
import { HexagonWorkerResponse } from './hexagon-worker.messages';

/** How many of the strongest quakes are listed. */
export const STRONGEST_LIMIT = 5;

type Post = (message: HexagonWorkerResponse) => void;

/** Received bytes between two progress messages. */
export const PROGRESS_STEP = 256 * 1024;

/** How long to wait for a source to answer before trying the next one. */
export const SOURCE_TIMEOUT_MS = 10_000;

/**
 * Everything the hexagon worker does, without the worker globals, so it can be tested.
 *
 * 1. `load` streams the first source that answers (the next ones are fallbacks).
 *    - Regions (polygons): each region is reprojected as soon as it arrives and posted with its
 *      hexagons at the current resolution, so the map fills in region by region.
 *    - Points (earthquakes): the events are collected while streaming, then grouped into
 *      hexagons and posted per magnitude band.
 * 2. `hexagons` returns every hexagon at a resolution. For regions: from memory, from the cache,
 *    or computed (polygon fill on simplified borders; the finest level from the children of the
 *    one above). For points: grouped again, which takes milliseconds.
 */
export class HexagonEngine {
  private regions: RegionGeometry[] = [];
  /** Fingerprint of the loaded source, the cache key. */
  private dataset = '';
  private loaded: Promise<void> | null = null;
  private readonly cells = new Map<number, Promise<RegionCellsModel[]>>();
  /** Point sources only: the events, grouped per resolution on request. */
  private points: QuakeModel[] | null = null;

  constructor(
    private readonly fetchFn: typeof fetch,
    private readonly cache: CellCache,
    private readonly post: Post,
    private readonly progressStep = PROGRESS_STEP
  ) {}

  load(sources: readonly DataSourceConfig[], resolution: number): Promise<void> {
    this.loaded ??= this.loadFirstAvailable(sources, resolution);
    return this.loaded;
  }

  async hexagons(resolution: number): Promise<HexagonModel[]> {
    if (!this.loaded) throw new Error('Call load() first');
    await this.loaded;
    if (this.points) return quakeHexagons(this.points, resolution);
    return toHexagons(await this.cellsAt(resolution));
  }

  /**
   * Tries the sources in order. A source that fails before anything was shown (no answer,
   * an error status, a timeout, broken data) hands over to the next one.
   */
  private async loadFirstAvailable(
    sources: readonly DataSourceConfig[],
    resolution: number
  ): Promise<void> {
    let lastError: unknown = new Error('No data source');
    for (const source of sources) {
      try {
        await this.stream(source, resolution);
        return;
      } catch (error) {
        if (this.regions.length) throw error;
        lastError = error;
        this.points = null;
      }
    }
    throw lastError;
  }

  /** Fetches a source; gives up if it has not answered within the timeout. */
  private async open(url: string): Promise<ReadableStream<Uint8Array>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SOURCE_TIMEOUT_MS);
    try {
      const response = await this.fetchFn(url, { signal: controller.signal });
      if (!response.ok || !response.body) {
        throw new Error(`Request failed: ${response.status} ${url}`);
      }
      return response.body;
    } finally {
      clearTimeout(timer);
    }
  }

  private async stream(source: DataSourceConfig, resolution: number): Promise<void> {
    const body = await this.open(source.url);
    this.post({ type: 'source', source: source.id });
    const points: QuakeModel[] = [];
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const splitter = new FeatureStreamSplitter();
    const hash = new Fnv1aHash();
    const cellsAtLoad: RegionCellsModel[] = [];
    let bytes = 0;
    let reportedBytes = 0;

    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      bytes += chunk.value.byteLength;
      if (bytes - reportedBytes >= this.progressStep) {
        reportedBytes = bytes;
        this.post({ type: 'progress', bytes });
      }
      const text = decoder.decode(chunk.value, { stream: true });
      hash.update(text);
      for (const featureText of splitter.push(text)) {
        if (source.kind === 'points') {
          const point = toQuakePoint(JSON.parse(featureText) as QuakeFeatureModel);
          if (point) points.push(point);
          continue;
        }
        const region = this.toRegion(JSON.parse(featureText) as SourceFeatureModel);
        this.regions.push(region);
        const [cells] = fillRegions([region], resolution);
        cellsAtLoad.push(cells);
        this.post({
          type: 'region',
          region: { id: region.id, color: region.color },
          resolution,
          hexagons: toHexagons([cells]),
        });
      }
    }

    if (source.kind === 'points') {
      if (!points.length) throw new Error(`No events in ${source.url}`);
      this.points = points;
      this.post({ type: 'strongest', quakes: strongestQuakes(points, STRONGEST_LIMIT) });
      this.postBands(quakeHexagons(points, resolution), resolution);
      return;
    }

    this.dataset = hash.digest();
    this.cells.set(resolution, Promise.resolve(cellsAtLoad));
    void this.cache.put(this.dataset, resolution, cellsAtLoad);
    this.post({
      type: 'loaded',
      regions: this.regions.map(({ id, color }): RegionModel => ({ id, color })),
    });
  }

  /** Posts the hexagons of each magnitude band as a region, then the list of bands. */
  private postBands(hexagons: HexagonModel[], resolution: number): void {
    for (const { id, color, label } of MAGNITUDE_BANDS) {
      this.post({
        type: 'region',
        region: { id, color, label },
        resolution,
        hexagons: hexagons.filter(hex => hex.regionId === id),
      });
    }
    this.post({
      type: 'loaded',
      regions: MAGNITUDE_BANDS.map(({ id, color, label }) => ({ id, color, label })),
    });
  }

  private toRegion(feature: SourceFeatureModel): RegionGeometry {
    return {
      id: feature.properties.ID,
      color: '#' + feature.properties.COLOR_HEX,
      coordinates: multiPolygonToLngLat(feature.geometry.coordinates),
    };
  }

  private cellsAt(resolution: number): Promise<RegionCellsModel[]> {
    let cells = this.cells.get(resolution);
    if (!cells) {
      cells = this.cachedOrComputed(resolution);
      this.cells.set(resolution, cells);
    }
    return cells;
  }

  private async cachedOrComputed(resolution: number): Promise<RegionCellsModel[]> {
    const cached = await this.cache.get(this.dataset, resolution);
    if (cached) return cached;
    const computed =
      resolution === FINEST_RESOLUTION
        ? refineRegions(await this.cellsAt(resolution - 1), resolution)
        : fillRegions(this.regions, resolution);
    void this.cache.put(this.dataset, resolution, computed);
    return computed;
  }
}
