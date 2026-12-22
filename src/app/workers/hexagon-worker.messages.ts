import { DataSourceConfig, DataSourceId } from '../constants/data-sources.constant';
import { HexagonModel } from '../models/hexagon.model';
import { ListedQuakeModel } from '../models/quake.model';
import { RegionModel } from '../models/region.model';

/** Messages from the app to the hexagon worker. */
export type HexagonWorkerRequest =
  /**
   * Stream the first source that answers and report each region with its hexagons at
   * `resolution`; the next source is the fallback.
   */
  | { type: 'load'; sources: readonly DataSourceConfig[]; resolution: number }
  /** All hexagons at a resolution, once the source has loaded. */
  | { type: 'hexagons'; requestId: number; resolution: number };

/** Messages from the hexagon worker to the app. */
export type HexagonWorkerResponse =
  /** The source that answered and is being streamed. */
  | { type: 'source'; source: DataSourceId }
  | { type: 'region'; region: RegionModel; resolution: number; hexagons: HexagonModel[] }
  /** Bytes of the response received so far (decompressed; the total is not known). */
  | { type: 'progress'; bytes: number }
  /** Point sources only: the strongest events, for the list. */
  | { type: 'strongest'; quakes: ListedQuakeModel[] }
  | { type: 'loaded'; regions: RegionModel[] }
  | { type: 'hexagons'; requestId: number; resolution: number; hexagons: HexagonModel[] }
  | { type: 'error'; requestId?: number; message: string };

/** Sends a message from the worker to the app. */
export type PostToApp = (message: HexagonWorkerResponse) => void;
