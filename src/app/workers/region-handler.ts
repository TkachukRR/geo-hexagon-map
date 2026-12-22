import {
  FINEST_RESOLUTION,
  RegionGeometry,
  fillRegions,
  refineRegions,
  toHexagons,
} from '../geo/hexagon-grid';
import { multiPolygonToLngLat } from '../geo/mercator';
import { HexagonModel } from '../models/hexagon.model';
import { RegionCellsModel } from '../models/region.model';
import { SourceFeatureModel } from '../models/source-data.model';
import { CellCache } from './cell-cache';
import { PostToApp } from './hexagon-worker.messages';
import { SourceHandler } from './source-handler';

/**
 * Polygons: each region is reprojected as soon as it arrives and posted with its hexagons, so
 * the map fills in region by region. The cells of another resolution come from memory, from the
 * cache, or are computed (polygon fill on simplified borders; the finest level from the children
 * of the one above).
 */
export class RegionHandler implements SourceHandler {
  private readonly regions: RegionGeometry[] = [];
  private readonly cellsAtLoad: RegionCellsModel[] = [];
  private readonly cells = new Map<number, Promise<RegionCellsModel[]>>();
  /** Fingerprint of the loaded source, the cache key. */
  private dataset = '';

  constructor(
    private readonly resolution: number,
    private readonly post: PostToApp,
    private readonly cache: CellCache
  ) {}

  get shown(): boolean {
    return this.regions.length > 0;
  }

  add(featureText: string): void {
    const region = toRegion(JSON.parse(featureText) as SourceFeatureModel);
    this.regions.push(region);
    const [cells] = fillRegions([region], this.resolution);
    this.cellsAtLoad.push(cells);
    this.post({
      type: 'region',
      region: { id: region.id, color: region.color },
      resolution: this.resolution,
      hexagons: toHexagons([cells]),
    });
  }

  finish(fingerprint: string): void {
    this.dataset = fingerprint;
    this.cells.set(this.resolution, Promise.resolve(this.cellsAtLoad));
    void this.cache.put(this.dataset, this.resolution, this.cellsAtLoad);
    this.post({ type: 'loaded', regions: this.regions.map(({ id, color }) => ({ id, color })) });
  }

  async hexagons(resolution: number): Promise<HexagonModel[]> {
    return toHexagons(await this.cellsAt(resolution));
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

function toRegion(feature: SourceFeatureModel): RegionGeometry {
  return {
    id: feature.properties.ID,
    color: '#' + feature.properties.COLOR_HEX,
    coordinates: multiPolygonToLngLat(feature.geometry.coordinates),
  };
}
