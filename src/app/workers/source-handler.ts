import { HexagonModel } from '../models/hexagon.model';

/**
 * What the engine does with the features of one source while it streams, and the hexagons it
 * makes of them. There is one handler per kind of data; see `data-sources.constant.ts`.
 */
export interface SourceHandler {
  /** True once hexagons were posted: from then on another source cannot take over. */
  readonly shown: boolean;
  /** Takes the JSON of the next feature, as soon as it has arrived. */
  add(featureText: string): void;
  /** The response is complete; `fingerprint` identifies its content. Posts `loaded`. */
  finish(fingerprint: string): void;
  /** Every hexagon at a resolution. */
  hexagons(resolution: number): Promise<HexagonModel[]>;
}
