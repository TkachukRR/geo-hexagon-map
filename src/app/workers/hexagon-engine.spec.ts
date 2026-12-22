import { getResolution } from 'h3-js';
import { HexagonEngine, SOURCE_TIMEOUT_MS } from './hexagon-engine';
import { HexagonWorkerResponse } from './hexagon-worker.messages';
import { MemoryCellCache } from './testing/memory-cell-cache';
import { DataSourceConfig } from '../constants/data-sources.constant';

const SAMPLE: DataSourceConfig[] = [{ id: 'sample', url: 'data.json', kind: 'regions' }];
const QUAKES: DataSourceConfig = { id: 'earthquakes', url: 'quakes.json', kind: 'points' };

/** A USGS-like feed: metadata first, then point features [lng, lat, depth]. */
const quakeText = JSON.stringify({
  type: 'FeatureCollection',
  metadata: { title: 'USGS Magnitude 2.5+ Earthquakes, Past Month', count: 4 },
  features: [
    {
      type: 'Feature',
      properties: { mag: 3.1 },
      geometry: { type: 'Point', coordinates: [41, 22.5, 10] },
    },
    {
      type: 'Feature',
      properties: { mag: 6.4, place: 'Near Medina', time: 1000 },
      geometry: { type: 'Point', coordinates: [41.001, 22.501, 5] },
    },
    {
      type: 'Feature',
      properties: { mag: 4.2 },
      geometry: { type: 'Point', coordinates: [-120, 36, 8] },
    },
    {
      type: 'Feature',
      properties: { mag: null },
      geometry: { type: 'Point', coordinates: [0, 0, 0] },
    },
  ],
});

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
  return vi.fn(async () => streamOf(text, chunkSize)) as unknown as typeof fetch;
}

function streamOf(text: string, chunkSize = 50): Response {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(offset, (offset += chunkSize)));
    },
  });
  return new Response(body);
}

/** A fetch that answers per URL; a missing URL is a network error. */
function fetchByUrl(responses: Record<string, () => Response>): typeof fetch {
  return vi.fn(async (url: string) => {
    const respond = responses[url];
    if (!respond) throw new TypeError('Failed to fetch');
    return respond();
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
    await engine.load(SAMPLE, 3);

    expect(messages.map(m => m.type)).toEqual(['source', 'region', 'region', 'loaded']);
    const [, first, second, loaded] = messages;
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
    await engine.load(SAMPLE, 3);

    const progress = messages.flatMap(m => (m.type === 'progress' ? [m.bytes] : []));
    expect(progress.length).toBe(Math.floor(sourceText.length / 100));
    expect(progress.every((bytes, i) => bytes === (i + 1) * 100)).toBe(true);
    expect(messages.at(-1)?.type).toBe('loaded');
  });

  it('downloads the source once, however often load is called', async () => {
    const fetchFn = streamingFetch(sourceText);
    const engine = new HexagonEngine(fetchFn, cache, post);
    await Promise.all([engine.load(SAMPLE, 3), engine.load(SAMPLE, 3)]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('computes other resolutions on request and caches them by the source fingerprint', async () => {
    const engine = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await engine.load(SAMPLE, 3);

    const hexagons = await engine.hexagons(4);

    expect(hexagons.length).toBeGreaterThan(0);
    expect(hexagons.every(h => getResolution(h.h3Index) === 4)).toBe(true);
    const keys = [...cache.entries.keys()];
    expect(keys).toHaveLength(2);
    expect(keys.every(key => /^[0-9a-f]{8}-\d+:[34]$/.test(key))).toBe(true);
  });

  it('derives the finest resolution from the children of the one above', async () => {
    const engine = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await engine.load(SAMPLE, 3);

    const res5 = await engine.hexagons(5);
    const res6 = await engine.hexagons(6);

    expect(res6.length).toBe(res5.length * 7);
  });

  it('uses cells from the cache instead of computing them again', async () => {
    const first = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await first.load(SAMPLE, 3);
    await first.hexagons(4);
    const [key4] = [...cache.entries.keys()].filter(key => key.endsWith(':4'));
    cache.entries.set(key4, [{ id: 9, color: '#123456', cells: ['842a107ffffffff'] }]);

    const second = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await second.load(SAMPLE, 3);

    expect((await second.hexagons(4)).map(h => h.regionId)).toEqual([9]);
  });

  it('reuses the hexagons of a resolution within one session', async () => {
    const engine = new HexagonEngine(streamingFetch(sourceText), cache, post);
    await engine.load(SAMPLE, 3);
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

    await expect(engine.load(SAMPLE, 3)).rejects.toThrow('503');
  });

  it('groups the earthquakes of a point source into hexagons per magnitude band', async () => {
    const engine = new HexagonEngine(streamingFetch(quakeText), cache, post);
    await engine.load([QUAKES], 5);

    expect(messages.map(m => m.type)).toEqual([
      'source',
      'strongest',
      'region',
      'region',
      'region',
      'region',
      'loaded',
    ]);
    expect(messages[0]).toEqual({ type: 'source', source: 'earthquakes' });
    const hexagons = messages.flatMap(m => (m.type === 'region' ? m.hexagons : []));
    // Two close quakes share a cell, the event without a magnitude is skipped.
    expect(hexagons.map(h => [h.count, h.strongest?.magnitude, h.regionId])).toEqual([
      [1, 4.2, 2],
      [2, 6.4, 4],
    ]);
    expect(
      messages
        .flatMap(m => (m.type === 'strongest' ? m.quakes : []))
        .map(q => [q.magnitude, q.place])
    ).toEqual([
      [6.4, 'Near Medina'],
      [4.2, ''],
      [3.1, ''],
    ]);
    expect(await engine.hexagons(2)).toHaveLength(2);
    expect(cache.entries.size).toBe(0);
  });

  it('falls back to the next source when the first one fails', async () => {
    const engine = new HexagonEngine(
      fetchByUrl({
        'quakes.json': () => new Response('down', { status: 503 }),
        'data.json': () => streamOf(sourceText),
      }),
      cache,
      post
    );
    await engine.load([QUAKES, ...SAMPLE], 3);

    expect(messages[0]).toEqual({ type: 'source', source: 'sample' });
    expect(messages.at(-1)?.type).toBe('loaded');
  });

  it('falls back when a point source sends broken or empty data', async () => {
    for (const broken of ['{"features":[{"oops"}]}', '{"features":[]}']) {
      messages = [];
      const engine = new HexagonEngine(
        fetchByUrl({
          'quakes.json': () => streamOf(broken),
          'data.json': () => streamOf(sourceText),
        }),
        cache,
        post
      );
      await engine.load([QUAKES, ...SAMPLE], 3);
      expect(
        messages.filter(m => m.type === 'source').map(m => m.type === 'source' && m.source)
      ).toEqual(['earthquakes', 'sample']);
      expect(messages.at(-1)?.type).toBe('loaded');
    }
  });

  it('gives up on a source that does not answer in time', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn(
      (url: string, init?: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          if (url === 'data.json') resolve(streamOf(sourceText));
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })
    ) as unknown as typeof fetch;
    const engine = new HexagonEngine(fetchFn, cache, post);
    const loaded = engine.load([QUAKES, ...SAMPLE], 3);

    await vi.advanceTimersByTimeAsync(SOURCE_TIMEOUT_MS);
    vi.useRealTimers();
    await loaded;

    expect(messages[0]).toEqual({ type: 'source', source: 'sample' });
  });

  it('rejects when every source fails', async () => {
    const engine = new HexagonEngine(fetchByUrl({}), cache, post);
    await expect(engine.load([QUAKES, ...SAMPLE], 3)).rejects.toThrow('Failed to fetch');
  });

  it('does not fall back once regions are on the map', async () => {
    const half = sourceText.slice(0, sourceText.indexOf('"ID":2'));
    let sent = false;
    const failing = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent) return controller.error(new Error('connection reset'));
        sent = true;
        controller.enqueue(new TextEncoder().encode(half));
      },
    });
    const engine = new HexagonEngine(
      fetchByUrl({
        'data.json': () => new Response(failing),
        'other.json': () => streamOf(sourceText),
      }),
      cache,
      post
    );

    await expect(
      engine.load([...SAMPLE, { id: 'sample', url: 'other.json', kind: 'regions' }], 3)
    ).rejects.toThrow('connection reset');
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
