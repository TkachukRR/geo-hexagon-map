import { FeatureModel } from '../models/feature.model';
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

/** Distinct region colors as CSS hex strings, in the order they first appear. */
export function uniqueColors(features: FeatureModel[]): string[] {
  return [...new Set(features.map(f => '#' + f.properties.COLOR_HEX))];
}

/**
 * Hexagons whose color is active and that have at least one vertex inside the view.
 * `isInView` receives a vertex as [lat, lng].
 */
export function filterVisibleHexagons(
  hexagons: HexagonModel[],
  activeColors: ReadonlySet<string>,
  isInView: (vertex: [number, number]) => boolean
): HexagonModel[] {
  return hexagons.filter(hex => activeColors.has(hex.color) && hex.coordinates.some(isInView));
}
