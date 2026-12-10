export interface HexagonModel {
  coordinates: [number, number][];
  color: string;
  h3Index: string;
  regionId: number;
  /** Point data only: number of events in the cell. */
  count?: number;
  /** Point data only: strongest magnitude in the cell. */
  maxMagnitude?: number;
}
