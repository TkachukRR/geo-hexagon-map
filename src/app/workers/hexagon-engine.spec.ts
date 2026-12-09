import { getResolution } from 'h3-js';
import { MemoryCellCache } from './cell-cache';
import { HexagonEngine } from './hexagon-engine';
import { HexagonWorkerResponse } from './hexagon-worker.messages';

/** A Web Mercator square around lng 41, lat 22.5 (about 2° wide). */
function feature(id: number, colorHex: string): object {
  const [x0, x1, y0, y1] = [4452779.6, 4675418.6, 2511525.2, 2753408.1];
  return {
    type: 'Feature',
    properties: { ID: id, COLOR_HEX: colorHex },
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [x0, y0],
            [x1, y0],
            [x1, y1],
            [x0, y1],
            [x0, y0],
          ],
        ],
      ],
    },
  };
}

const sourceText = JSON.stringify({
  type: 'FeatureCollection',
  features: [feature(1, 'ff0000'), feature(2, '00ff00')],
});

/** A fetch that streams the text in small chunks, like a slow network. */
function streamingFetch(text: string, chunkSize = 50): typeof fetch {
  return vi.fn(async () => {
    const bytes = new TextEncoder().encode(text);
    let offset = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= bytes.length) return controller.close();
        controller.enqueue(bytes.slice(offset, (offset += chunkSize)));
      },
    });
    return new Response(body);
  }) as unknown as typeof fetch;
}

describe('HexagonEngine', () => {
  let messages: HexagonWorkerResponse[];
  let cache: MemoryCellCache;
  const post = (message: HexagonWorkerResponse) => messages.push(message);

  beforeEach(() => {
    messages = [];
    cache = new MemoryCellCache();
  });

  it('posts each region with its hexagons as it arrives, then the full list', async () => {
    const engine = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await engine.load('data.json', 3);

    expect(messages.map(m => m.type)).toEqual(['region', 'region', 'loaded']);
    const [first, second, loaded] = messages;
    expect(first).toMatchObject({
      type: 'region',
      region: { id: 1, color: '#ff0000' },
      resolution: 3,
    });
    expect(second).toMatchObject({ region: { id: 2, color: '#00ff00' } });
    if (first.type !== 'region' || loaded.type !== 'loaded') throw new Error('unexpected');
    expect(first.hexagons.length).toBeGreaterThan(0);
    expect(first.hexagons.every(h => getResolution(h.h3Index) === 3 && h.regionId === 1)).toBe(
      true
    );
    expect(loaded.regions).toEqual([
      { id: 1, color: '#ff0000' },
      { id: 2, color: '#00ff00' },
    ]);
  });

  it('reports the received bytes every progress step while streaming', async () => {
    const engine = new HexagonEngine(streamingFetch(sourceText), cache, post, 100);
    await engine.load('data.json', 3);

    const progress = messages.flatMap(m => (m.type === 'progress' ? [m.bytes] : []));
    expect(progress.length).toBe(Math.floor(sourceText.length / 100));
    expect(progress.every((bytes, i) => bytes === (i + 1) * 100)).toBe(true);
    expect(messages.at(-1)?.type).toBe('loaded');
  });

  it('downloads the source once, however often load is called', async () => {
    const fetchFn = streamingFetch(sourceText);
    const engine = new HexagonEngine(fetchFn, cache, post);
    await Promise.all([engine.load('data.json', 3), engine.load('data.json', 3)]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('computes other resolutions on request and caches them by the source fingerprint', async () => {
    const engine = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await engine.load('data.json', 3);

    const hexagons = await engine.hexagons(4);

    expect(hexagons.length).toBeGreaterThan(0);
    expect(hexagons.every(h => getResolution(h.h3Index) === 4)).toBe(true);
    const keys = [...cache.entries.keys()];
    expect(keys).toHaveLength(2);
    expect(keys.every(key => /^[0-9a-f]{8}-\d+:[34]$/.test(key))).toBe(true);
  });

  it('derives the finest resolution from the children of the one above', async () => {
    const engine = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await engine.load('data.json', 3);

    const res5 = await engine.hexagons(5);
    const res6 = await engine.hexagons(6);

    expect(res6.length).toBe(res5.length * 7);
  });

  it('uses cells from the cache instead of computing them again', async () => {
    const first = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await first.load('data.json', 3);
    await first.hexagons(4);
    const [key4] = [...cache.entries.keys()].filter(key => key.endsWith(':4'));
    cache.entries.set(key4, [{ id: 9, color: '#123456', cells: ['842a107ffffffff'] }]);

    const second = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await second.load('data.json', 3);

    expect((await second.hexagons(4)).map(h => h.regionId)).toEqual([9]);
  });

  it('reuses the hexagons of a resolution within one session', async () => {
    const engine = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await engine.load('data.json', 3);
    const spy = vi.spyOn(cache, 'get');

    await engine.hexagons(4);
    await engine.hexagons(4);

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('rejects when the request fails', async () => {
    const fetchFn = vi.fn(
      async () => new Response('nope', { status: 503 })
    ) as unknown as typeof fetch;
    const engine = new HexagonEngine(fetchFn, cache, post);

    await expect(engine.load('data.json', 3)).rejects.toThrow('503');
  });

  it('refuses hexagon requests before load', async () => {
    const engine = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await expect(engine.hexagons(3)).rejects.toThrow('load()');
  });
});

describe('MemoryCellCache', () => {
  it('keeps only the entries of the latest dataset', async () => {
    const cache = new MemoryCellCache();
    await cache.put('a', 3, []);
    await cache.put('a', 4, []);
    await cache.put('b', 3, []);

    expect([...cache.entries.keys()]).toEqual(['b:3']);
    expect(await cache.get('a', 3)).toBeUndefined();
  });
});
