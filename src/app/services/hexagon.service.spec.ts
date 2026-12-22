import { TestBed } from '@angular/core/testing';
import { HexagonModel } from '../models/hexagon.model';
import { DATA_SOURCES } from '../constants/data-sources.constant';
import { HEXAGON_WORKER, HexagonService, HexagonWorkerPort } from './hexagon.service';
import { HexagonWorkerRequest, HexagonWorkerResponse } from '../workers/hexagon-worker.messages';

class FakeWorker implements HexagonWorkerPort {
  readonly sent: HexagonWorkerRequest[] = [];
  onmessage: ((event: MessageEvent<HexagonWorkerResponse>) => void) | null = null;
  terminate = vi.fn();

  postMessage(message: HexagonWorkerRequest): void {
    this.sent.push(message);
  }

  reply(data: HexagonWorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<HexagonWorkerResponse>);
  }
}

const hexagon = (h3Index: string, color = '#ff0000'): HexagonModel => ({
  h3Index,
  color,
  regionId: 1,
  coordinates: [[0, 0]],
});

describe('HexagonService', () => {
  let service: HexagonService;
  let worker: FakeWorker;
  const flush = () => new Promise(resolve => setTimeout(resolve));

  beforeEach(() => {
    worker = new FakeWorker();
    TestBed.configureTestingModule({
      providers: [{ provide: HEXAGON_WORKER, useValue: () => worker }],
    });
    service = TestBed.inject(HexagonService);
  });

  it('asks the worker to load the source and reports each region as it arrives', async () => {
    const onRegion = vi.fn();
    const loaded = service.loadData(3, onRegion);

    expect(worker.sent).toEqual([{ type: 'load', sources: DATA_SOURCES, resolution: 3 }]);
    worker.reply({
      type: 'region',
      region: { id: 1, color: '#ff0000' },
      resolution: 3,
      hexagons: [hexagon('a')],
    });
    worker.reply({
      type: 'region',
      region: { id: 2, color: '#00ff00' },
      resolution: 3,
      hexagons: [hexagon('b')],
    });
    worker.reply({
      type: 'loaded',
      regions: [
        { id: 1, color: '#ff0000' },
        { id: 2, color: '#00ff00' },
      ],
    });

    expect(await loaded).toHaveLength(2);
    expect(onRegion).toHaveBeenCalledTimes(2);
    expect(onRegion).toHaveBeenNthCalledWith(1, { id: 1, color: '#ff0000' }, [hexagon('a')]);
  });

  it('passes the progress of the download to the listener', async () => {
    const onProgress = vi.fn();
    const loaded = service.loadData(3, vi.fn(), onProgress);

    worker.reply({ type: 'progress', bytes: 1024 });
    worker.reply({ type: 'progress', bytes: 2048 });
    worker.reply({ type: 'loaded', regions: [] });

    await loaded;
    expect(onProgress.mock.calls).toEqual([[1024], [2048]]);
  });

  it('reports which source answered', async () => {
    const onSource = vi.fn();
    const loaded = service.loadData(3, vi.fn(), undefined, onSource);

    worker.reply({ type: 'source', source: 'earthquakes' });
    worker.reply({ type: 'source', source: 'sample' });
    worker.reply({ type: 'loaded', regions: [] });

    await loaded;
    expect(onSource.mock.calls).toEqual([['earthquakes'], ['sample']]);
  });

  it('keeps the strongest quakes until another source takes over', async () => {
    const loaded = service.loadData(3, vi.fn());
    const quake = { lat: 1, lng: 2, magnitude: 7, place: 'Here', time: 0, color: '#8E0000' };

    worker.reply({ type: 'strongest', quakes: [quake] });
    expect(service.strongest()).toEqual([quake]);

    worker.reply({ type: 'source', source: 'sample' });
    expect(service.strongest()).toEqual([]);
    worker.reply({ type: 'loaded', regions: [] });
    await loaded;
  });

  it('serves the load resolution from the streamed regions without asking the worker', async () => {
    const loaded = service.loadData(3, () => undefined);
    worker.reply({
      type: 'region',
      region: { id: 1, color: '#ff0000' },
      resolution: 3,
      hexagons: [hexagon('a')],
    });
    worker.reply({ type: 'loaded', regions: [{ id: 1, color: '#ff0000' }] });
    await loaded;

    expect((await service.getHexagons(3)).map(h => h.h3Index)).toEqual(['a']);
    expect(worker.sent).toHaveLength(1);
  });

  it('requests other resolutions once and matches the answers by request id', async () => {
    void service.loadData(3, () => undefined);
    const res4 = service.getHexagons(4);
    const res5 = service.getHexagons(5);
    const res4Again = service.getHexagons(4);

    expect(worker.sent.slice(1)).toEqual([
      { type: 'hexagons', requestId: 1, resolution: 4 },
      { type: 'hexagons', requestId: 2, resolution: 5 },
    ]);
    worker.reply({ type: 'hexagons', requestId: 2, resolution: 5, hexagons: [hexagon('five')] });
    worker.reply({ type: 'hexagons', requestId: 1, resolution: 4, hexagons: [hexagon('four')] });

    expect((await res4)[0].h3Index).toBe('four');
    expect((await res5)[0].h3Index).toBe('five');
    expect(res4Again).toBe(res4);
  });

  it('resolves loadData to [] and logs when loading fails', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    const loaded = service.loadData(3, () => undefined);
    worker.reply({ type: 'error', message: 'Request failed: 503' });

    expect(await loaded).toEqual([]);
    expect(console.error).toHaveBeenCalled();
  });

  it('resolves a failed resolution to [] and asks again next time', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    void service.loadData(3, () => undefined);
    const failed = service.getHexagons(4);
    worker.reply({ type: 'error', requestId: 1, message: 'boom' });

    expect(await failed).toEqual([]);
    await flush();
    void service.getHexagons(4);
    expect(worker.sent.at(-1)).toEqual({ type: 'hexagons', requestId: 2, resolution: 4 });
  });

  it('refuses hexagon requests before loadData', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    expect(await service.getHexagons(4)).toEqual([]);
  });

  it('terminates the worker when destroyed', () => {
    void service.loadData(3, () => undefined);
    TestBed.resetTestingModule();
    expect(worker.terminate).toHaveBeenCalled();
  });
});
