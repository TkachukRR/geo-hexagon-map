import { DataSourceConfig } from '../constants/data-sources.constant';
import { FeatureStreamSplitter, Fnv1aHash } from '../geo/feature-stream';
import { HexagonModel } from '../models/hexagon.model';
import { CellCache } from './cell-cache';
import { PostToApp } from './hexagon-worker.messages';
import { QuakeHandler } from './quake-handler';
import { RegionHandler } from './region-handler';
import { SourceHandler } from './source-handler';

/** Received bytes between two progress messages. */
const PROGRESS_STEP = 256 * 1024;

/** How long to wait for a source to answer before trying the next one. */
export const SOURCE_TIMEOUT_MS = 10_000;

/**
 * Everything the hexagon worker does, without the worker globals, so it can be tested.
 *
 * 1. `load` streams the first source that answers (the next ones are fallbacks) and gives each
 *    feature to the handler of that kind of data, which posts the hexagons.
 * 2. `hexagons` returns every hexagon at a resolution, once the source has loaded.
 */
export class HexagonEngine {
  private loaded: Promise<SourceHandler> | null = null;

  constructor(
    private readonly fetchFn: typeof fetch,
    private readonly cache: CellCache,
    private readonly post: PostToApp,
    private readonly progressStep = PROGRESS_STEP
  ) {}

  async load(sources: readonly DataSourceConfig[], resolution: number): Promise<void> {
    this.loaded ??= this.loadFirstAvailable(sources, resolution);
    await this.loaded;
  }

  async hexagons(resolution: number): Promise<HexagonModel[]> {
    if (!this.loaded) throw new Error('Call load() first');
    const handler = await this.loaded;
    return handler.hexagons(resolution);
  }

  /**
   * Tries the sources in order. A source that fails before anything was shown (no answer,
   * an error status, a timeout, broken data) hands over to the next one.
   */
  private async loadFirstAvailable(
    sources: readonly DataSourceConfig[],
    resolution: number
  ): Promise<SourceHandler> {
    let lastError: unknown = new Error('No data source');
    for (const source of sources) {
      const handler = this.handlerFor(source, resolution);
      try {
        await this.stream(source, handler);
        return handler;
      } catch (error) {
        if (handler.shown) throw error;
        lastError = error;
      }
    }
    throw lastError;
  }

  private handlerFor({ kind }: DataSourceConfig, resolution: number): SourceHandler {
    return kind === 'points'
      ? new QuakeHandler(resolution, this.post)
      : new RegionHandler(resolution, this.post, this.cache);
  }

  private async stream(source: DataSourceConfig, handler: SourceHandler): Promise<void> {
    const body = await this.open(source.url);
    this.post({ type: 'source', source: source.id });
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const splitter = new FeatureStreamSplitter();
    const hash = new Fnv1aHash();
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
      for (const featureText of splitter.push(text)) handler.add(featureText);
    }
    handler.finish(hash.digest());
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
}
