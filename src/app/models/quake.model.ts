/** One earthquake of the USGS feed. */
export interface QuakeModel {
  lat: number;
  lng: number;
  magnitude: number;
  /** Where it was, as the feed says it, e.g. "12 km SSW of Volcano, Hawaii"; can be empty. */
  place: string;
  /** Milliseconds since the epoch. */
  time: number;
}

/** An entry of the list of the strongest earthquakes. */
export interface ListedQuakeModel extends QuakeModel {
  /** Color of its magnitude band. */
  color: string;
}
