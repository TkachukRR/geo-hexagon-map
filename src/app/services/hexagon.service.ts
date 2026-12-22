import { InjectionToken, OnDestroy, Service, inject, signal } from '@angular/core';
import { DATA_SOURCES, DataSourceId } from '../constants/data-sources.constant';
import { HexagonModel } from '../models/hexagon.model';
import { ListedQuakeModel } from '../models/quake.model';
import { RegionModel } from '../models/region.model';
import { HexagonWorkerRequest, HexagonWorkerResponse } from '../workers/hexagon-worker.messages';

/** The part of a Worker the service uses; tests replace it. */
export interface HexagonWorkerPort {
  postMessage(message: HexagonWorkerRequest): void;
  onmessage: ((event: MessageEvent<HexagonWorkerResponse>) => void) | null;
  terminate(): void;
}

export const HEXAGON_WORKER = new InjectionToken<() => HexagonWorkerPort>('HEXAGON_WORKER', {
  providedIn: 'root',
  factory: () => () =>
    new Worker(new URL('../workers/hexagon.worker', import.meta.url), { type: 'module' }),
});

/** Called for each region as soon as the worker has converted it. */
export type RegionListener = (region: RegionModel, hexagons: HexagonModel[]) => void;

/** Called with the number of bytes received so far while the source streams in. */
export type ProgressListener = (bytes: number) => void;

/** Called when a source answers: the first one, or a fallback after it failed. */
export type SourceListener = (source: DataSourceId) => void;

interface Pending {
  resolve: (hexagons: HexagonModel[]) => void;
  reject: (error: Error) => void;
}

/**
 * Main-thread side of the hexagon worker: streams the source, reports regions as they arrive
 * and returns the hexagons of a resolution, cached per resolution.
 */
@Service()
export class HexagonService implements OnDestroy {
  private readonly createWorker = inject(HEXAGON_WORKER);
  private readonly strongestQuakes = signal<readonly ListedQuakeModel[]>([]);
  /** The strongest earthquakes of the loaded feed; empty for the sample regions. */
  readonly strongest = this.strongestQuakes.asReadonly();
  private worker: HexagonWorkerPort | null = null;
  private loading: {
    resolve: (regions: RegionModel[]) => void;
    reject: (e: Error) => void;
  } | null = null;
  private onRegion: RegionListener = () => undefined;
  private onProgress: ProgressListener = () => undefined;
  private onSource: SourceListener = () => undefined;
  private loadResolution = -1;
  private loadHexagons: HexagonModel[] = [];
  private nextRequestId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly hexagonCache = new Map<number, Promise<HexagonModel[]>>();

  /**
   * Starts loading. `onRegion` gets each region with its hexagons at `resolution` as soon as
   * it is ready, `onProgress` the bytes received so far, `onSource` which source answered.
   * Resolves to every region, or to [] when no source could be loaded.
   */
  async loadData(
    resolution: number,
    onRegion: RegionListener,
    onProgress: ProgressListener = () => undefined,
    onSource: SourceListener = () => undefined
  ): Promise<RegionModel[]> {
    this.worker ??= this.connect();
    this.onRegion = onRegion;
    this.onProgress = onProgress;
    this.onSource = onSource;
    this.loadResolution = resolution;
    this.loadHexagons = [];
    const loaded = new Promise<RegionModel[]>((resolve, reject) => {
      this.loading = { resolve, reject };
    });
    this.worker.postMessage({ type: 'load', sources: DATA_SOURCES, resolution });
    try {
      return await loaded;
    } catch (error) {
      console.error('Error loading data:', error);
      return [];
    }
  }

  /** Every hexagon at this resolution; [] when it cannot be computed. */
  getHexagons(resolution: number): Promise<HexagonModel[]> {
    let hexagons = this.hexagonCache.get(resolution);
    if (!hexagons) {
      hexagons = this.request(resolution).catch(error => {
        console.error('Error computing hexagons:', error);
        this.hexagonCache.delete(resolution);
        return [];
      });
      this.hexagonCache.set(resolution, hexagons);
    }
    return hexagons;
  }

  ngOnDestroy(): void {
    this.worker?.terminate();
  }

  private request(resolution: number): Promise<HexagonModel[]> {
    if (!this.worker) return Promise.reject(new Error('Call loadData() first'));
    const requestId = this.nextRequestId++;
    const worker = this.worker;
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      worker.postMessage({ type: 'hexagons', requestId, resolution });
    });
  }

  private connect(): HexagonWorkerPort {
    const worker = this.createWorker();
    worker.onmessage = ({ data }) => this.handle(data);
    return worker;
  }

  private handle(message: HexagonWorkerResponse): void {
    switch (message.type) {
      case 'region':
        this.loadHexagons.push(...message.hexagons);
        this.onRegion(message.region, message.hexagons);
        break;
      case 'source':
        // A fallback starts from scratch: drop what the failed source had sent.
        this.loadHexagons = [];
        this.strongestQuakes.set([]);
        this.onSource(message.source);
        break;
      case 'strongest':
        this.strongestQuakes.set(message.quakes);
        break;
      case 'progress':
        this.onProgress(message.bytes);
        break;
      case 'loaded':
        this.hexagonCache.set(this.loadResolution, Promise.resolve(this.loadHexagons));
        this.loading?.resolve(message.regions);
        this.loading = null;
        break;
      case 'hexagons':
        this.pending.get(message.requestId)?.resolve(message.hexagons);
        this.pending.delete(message.requestId);
        break;
      case 'error': {
        const error = new Error(message.message);
        if (message.requestId === undefined) {
          this.loading?.reject(error);
          this.loading = null;
        } else {
          this.pending.get(message.requestId)?.reject(error);
          this.pending.delete(message.requestId);
        }
      }
    }
  }
}
