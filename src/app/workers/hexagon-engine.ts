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
import { RegionCellsModel, RegionModel } from '../models/region.model';
import { SourceFeatureModel } from '../models/source-data.model';
import { CellCache } from './cell-cache';
import { HexagonWorkerResponse } from './hexagon-worker.messages';

type Post = (message: HexagonWorkerResponse) => void;

/** Received bytes between two progress messages. */
export const PROGRESS_STEP = 256 * 1024;

/**
 * Everything the hexagon worker does, without the worker globals, so it can be tested.
 *
 * 1. `load` streams the source GeoJSON, reprojects each region as soon as it arrives and
 *    posts it with its hexagons at the current resolution, so the map fills in region by region.
 * 2. `hexagons` returns every hexagon at a resolution: from memory, from the cache, or computed
 *    (polygon fill on simplified borders; the finest level from the children of the one above).
 */
export class HexagonEngine {
  private regions: RegionGeometry[] = [];
  /** Fingerprint of the loaded source, the cache key. */
  private dataset = '';
  private loaded: Promise<void> | null = null;
  private readonly cells = new Map<number, Promise<RegionCellsModel[]>>();

  constructor(
    private readonly fetchFn: typeof fetch,
    private readonly cache: CellCache,
    private readonly post: Post,
    private readonly progressStep = PROGRESS_STEP
  ) {}

  load(url: string, resolution: number): Promise<void> {
    this.loaded ??= this.stream(url, resolution);
    return this.loaded;
  }

  async hexagons(resolution: number): Promise<HexagonModel[]> {
    if (!this.loaded) throw new Error('Call load() first');
    await this.loaded;
    return toHexagons(await this.cellsAt(resolution));
  }

  private async stream(url: string, resolution: number): Promise<void> {
    const response = await this.fetchFn(url);
    if (!response.ok || !response.body) {
      throw new Error(`Request failed: ${response.status} ${url}`);
    }
    const reader = response.body.getReader();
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

    this.dataset = hash.digest();
    this.cells.set(resolution, Promise.resolve(cellsAtLoad));
    void this.cache.put(this.dataset, resolution, cellsAtLoad);
    this.post({
      type: 'loaded',
      regions: this.regions.map(({ id, color }): RegionModel => ({ id, color })),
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
