/** A region (a layer of the color filter) as the app shows it: id and CSS color, e.g. "#FF0000". */
export interface RegionModel {
  id: number;
  color: string;
  /** Short name shown in the filter, e.g. a magnitude band. */
  label?: string;
}

/** A region with its H3 cell ids at one resolution. */
export interface RegionCellsModel extends RegionModel {
  cells: string[];
}
