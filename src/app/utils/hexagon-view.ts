import { HexagonModel } from '../models/hexagon.model';

/** Upper zoom bounds (exclusive) and the H3 resolution used below each of them. */
const ZOOM_TO_RESOLUTION: readonly (readonly [maxZoom: number, resolution: number])[] = [
  [5, 2],
  [7, 3],
  [9, 4],
  [11, 5],
];
const MAX_RESOLUTION = 6;

/** H3 resolution for a Leaflet zoom level: bigger zoom, smaller hexagons. */
export function resolutionForZoom(zoom: number): number {
  return ZOOM_TO_RESOLUTION.find(([maxZoom]) => zoom < maxZoom)?.[1] ?? MAX_RESOLUTION;
}

/**
 * The world repeats sideways on a zoomed-out map. Longitude shifts of the copies that can touch
 * the view: 0 for the main one, 360 for the one to its right. A hexagon on the 180° meridian
 * reaches past +180, hence the margin.
 */
export function worldShifts(west: number, east: number): number[] {
  const margin = 20;
  const shifts: number[] = [];
  for (
    let copy = Math.ceil((west - 180 - margin) / 360);
    copy <= Math.floor((east + 180) / 360);
    copy++
  ) {
    shifts.push(copy * 360 || 0); // not -0
  }
  return shifts;
}

/** A hexagon in view and its outline in each copy of the world where it is visible. */
export interface VisibleHexagon {
  hexagon: HexagonModel;
  outlines: [number, number][][];
}

/**
 * Hexagons with at least one vertex inside the view, in any of the world copies.
 * `isInView` receives a vertex as [lat, lng].
 */
export function visibleHexagons(
  hexagons: readonly HexagonModel[],
  shifts: readonly number[],
  isInView: (vertex: [number, number]) => boolean
): VisibleHexagon[] {
  return hexagons.flatMap(hexagon => {
    const outlines = shifts
      .map(shift =>
        shift === 0
          ? hexagon.coordinates
          : hexagon.coordinates.map(([lat, lng]): [number, number] => [lat, lng + shift])
      )
      .filter(outline => outline.some(isInView));
    return outlines.length ? [{ hexagon, outlines }] : [];
  });
}

/** Number of hexagons per color, for example of those in view. */
export function countByColor(hexagons: readonly HexagonModel[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const hex of hexagons) counts.set(hex.color, (counts.get(hex.color) ?? 0) + 1);
  return counts;
}
