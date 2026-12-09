import { CELL_CACHE_VERSION, IndexedDbCellCache } from './cell-cache';

/** Just enough of IndexedDB for the cache: one database with one key-value store. */
function fakeIndexedDb(options: { failOpen?: boolean; failGet?: boolean } = {}) {
  const data = new Map<string, unknown>();
  let created = false;

  const request = <T>(result: () => T, fail = false) => {
    const req = {
      result: undefined as T | undefined,
      error: null as Error | null,
      onsuccess: null as (() => void) | null,
      onerror: null as (() => void) | null,
    };
    queueMicrotask(() => {
      if (fail) {
        req.error = new Error('failed');
        req.onerror?.();
      } else {
        req.result = result();
        req.onsuccess?.();
      }
    });
    return req;
  };

  const store = {
    get: (key: string) => request(() => data.get(key), options.failGet),
    put: (value: unknown, key: string) => request(() => data.set(key, value)),
    delete: (key: string) => request(() => data.delete(key)),
    getAllKeys: () => request(() => [...data.keys()]),
  };
  const db = {
    createObjectStore: () => {
      created = true;
      return store;
    },
    transaction: () => ({ objectStore: () => store }),
  };

  return {
    data,
    created: () => created,
    api: {
      open: () => {
        const req = request(() => db, options.failOpen) as ReturnType<typeof request> & {
          onupgradeneeded: (() => void) | null;
        };
        req.onupgradeneeded = null;
        queueMicrotask(() => {
          if (!options.failOpen) {
            (req as { result: unknown }).result = db;
            req.onupgradeneeded?.();
          }
        });
        return req;
      },
    },
  };
}

describe('IndexedDbCellCache', () => {
  const cells = [{ id: 1, color: '#fff', cells: ['842a107ffffffff'] }];

  afterEach(() => vi.unstubAllGlobals());

  it('stores and reads cells per dataset and resolution', async () => {
    const idb = fakeIndexedDb();
    vi.stubGlobal('indexedDB', idb.api);
    const cache = new IndexedDbCellCache();

    await cache.put('abc', 4, cells);

    expect(idb.created()).toBe(true);
    expect([...idb.data.keys()]).toEqual([`v${CELL_CACHE_VERSION}:abc:4`]);
    expect(await cache.get('abc', 4)).toEqual(cells);
    expect(await cache.get('abc', 5)).toBeUndefined();
  });

  it('removes entries of other datasets and of older cache versions', async () => {
    const idb = fakeIndexedDb();
    vi.stubGlobal('indexedDB', idb.api);
    const cache = new IndexedDbCellCache();
    await cache.put('old', 4, cells);
    idb.data.set('v0:new:4', cells);

    await cache.put('new', 3, cells);

    expect([...idb.data.keys()]).toEqual([`v${CELL_CACHE_VERSION}:new:3`]);
  });

  it('treats a missing IndexedDB as an empty cache', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const cache = new IndexedDbCellCache();

    await expect(cache.put('a', 3, cells)).resolves.toBeUndefined();
    await expect(cache.get('a', 3)).resolves.toBeUndefined();
  });

  it('treats a database that cannot be opened as an empty cache', async () => {
    vi.stubGlobal('indexedDB', fakeIndexedDb({ failOpen: true }).api);
    const cache = new IndexedDbCellCache();

    await expect(cache.put('a', 3, cells)).resolves.toBeUndefined();
    await expect(cache.get('a', 3)).resolves.toBeUndefined();
  });

  it('treats a failing read as a cache miss', async () => {
    vi.stubGlobal('indexedDB', fakeIndexedDb({ failGet: true }).api);
    const cache = new IndexedDbCellCache();

    await expect(cache.get('a', 3)).resolves.toBeUndefined();
  });
});
