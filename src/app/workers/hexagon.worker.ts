/// <reference lib="webworker" />
import { IndexedDbCellCache } from './cell-cache';
import { HexagonEngine } from './hexagon-engine';
import { HexagonWorkerRequest, HexagonWorkerResponse } from './hexagon-worker.messages';

const post = (message: HexagonWorkerResponse) => postMessage(message);
const engine = new HexagonEngine(fetch.bind(self), new IndexedDbCellCache(), post);

addEventListener('message', async ({ data }: MessageEvent<HexagonWorkerRequest>) => {
  try {
    if (data.type === 'load') {
      await engine.load(data.sources, data.resolution);
    } else {
      const hexagons = await engine.hexagons(data.resolution);
      post({ type: 'hexagons', requestId: data.requestId, resolution: data.resolution, hexagons });
    }
  } catch (error) {
    post({
      type: 'error',
      requestId: data.type === 'hexagons' ? data.requestId : undefined,
      message: error instanceof Error ? error.message : String(error),
    });
  }
});
