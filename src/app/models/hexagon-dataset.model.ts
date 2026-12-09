/** One source region with its H3 cells per resolution (see scripts/data/build-hexagons.mjs). */
export interface RegionCellsModel {
  id: number;
  /** CSS color, e.g. "#ff0000". */
  color: string;
  /** H3 cell ids keyed by resolution. */
  cells: Record<string, string[]>;
}

/** Shape of public/data/hexagons.json. */
export interface HexagonDatasetModel {
  source: string;
  resolutions: number[];
  regions: RegionCellsModel[];
}
