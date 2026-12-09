import { HexagonModel } from '../models/hexagon.model';
import { RegionModel } from '../models/region.model';

/** Messages from the app to the hexagon worker. */
export type HexagonWorkerRequest =
  /** Stream the source and report each region with its hexagons at `resolution`. */
  | { type: 'load'; url: string; resolution: number }
  /** All hexagons at a resolution, once the source has loaded. */
  | { type: 'hexagons'; requestId: number; resolution: number };

/** Messages from the hexagon worker to the app. */
export type HexagonWorkerResponse =
  | { type: 'region'; region: RegionModel; resolution: number; hexagons: HexagonModel[] }
  /** Bytes of the response received so far (decompressed; the total is not known). */
  | { type: 'progress'; bytes: number }
  | { type: 'loaded'; regions: RegionModel[] }
  | { type: 'hexagons'; requestId: number; resolution: number; hexagons: HexagonModel[] }
  | { type: 'error'; requestId?: number; message: string };
