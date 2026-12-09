/** A region as the app shows it: its id and CSS color, e.g. "#ff0000". */
export interface RegionModel {
  id: number;
  color: string;
}

/** A region with its H3 cell ids at one resolution. */
export interface RegionCellsModel extends RegionModel {
  cells: string[];
}
