import { RegionCellsModel } from '../../models/region.model';
import { CellCache } from '../cell-cache';

/** In-memory cache, for tests. */
export class MemoryCellCache implements CellCache {
  readonly entries = new Map<string, RegionCellsModel[]>();

  async get(dataset: string, resolution: number): Promise<RegionCellsModel[] | undefined> {
    return this.entries.get(`${dataset}:${resolution}`);
  }

  async put(dataset: string, resolution: number, regions: RegionCellsModel[]): Promise<void> {
    for (const key of [...this.entries.keys()]) {
      if (!key.startsWith(`${dataset}:`)) this.entries.delete(key);
    }
    this.entries.set(`${dataset}:${resolution}`, regions);
  }
}
