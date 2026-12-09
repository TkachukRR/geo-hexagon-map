import { RegionCellsModel } from '../models/region.model';

/** Where computed cells are kept between visits. */
export interface CellCache {
  /** Cells of one dataset at one resolution, if they were stored before. */
  get(dataset: string, resolution: number): Promise<RegionCellsModel[] | undefined>;
  /** Stores cells; entries of every other dataset are removed. */
  put(dataset: string, resolution: number, regions: RegionCellsModel[]): Promise<void>;
}

/** Bump when the conversion changes, so cells computed by older code are not reused. */
export const CELL_CACHE_VERSION = 1;
const DB_NAME = 'geo-hexagon-map';
const STORE = 'cells';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * IndexedDB cache. Every failure (no IndexedDB, private mode, quota) is treated as a cache
 * miss: the cells are then simply computed again.
 */
export class IndexedDbCellCache implements CellCache {
  private db: Promise<IDBDatabase | null> | null = null;

  private open(): Promise<IDBDatabase | null> {
    this.db ??= new Promise(resolve => {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    return this.db;
  }

  private key(dataset: string, resolution: number): string {
    return `v${CELL_CACHE_VERSION}:${dataset}:${resolution}`;
  }

  async get(dataset: string, resolution: number): Promise<RegionCellsModel[] | undefined> {
    try {
      const db = await this.open();
      if (!db) return undefined;
      const store = db.transaction(STORE).objectStore(STORE);
      return await request<RegionCellsModel[] | undefined>(
        store.get(this.key(dataset, resolution))
      );
    } catch {
      return undefined;
    }
  }

  async put(dataset: string, resolution: number, regions: RegionCellsModel[]): Promise<void> {
    try {
      const db = await this.open();
      if (!db) return;
      const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
      const prefix = `v${CELL_CACHE_VERSION}:${dataset}:`;
      const keys = await request(store.getAllKeys());
      for (const key of keys) {
        if (!String(key).startsWith(prefix)) store.delete(key);
      }
      await request(store.put(regions, this.key(dataset, resolution)));
    } catch {
      // A cache that cannot be written is a cache miss next time.
    }
  }
}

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
