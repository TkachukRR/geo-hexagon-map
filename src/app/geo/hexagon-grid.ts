import { featureToH3Set } from 'geojson2h3';
import { cellToBoundary, cellToChildren, getHexagonEdgeLengthAvg, UNITS } from 'h3-js';
import { HexagonModel } from '../models/hexagon.model';
import { RegionCellsModel } from '../models/region.model';
import { MultiPolygonCoordinates } from '../models/source-data.model';
import { simplifyMultiPolygon } from './simplify';

/** A region in [lng, lat] degrees, ready for the H3 conversion. */
export interface RegionGeometry {
  id: number;
  color: string;
  coordinates: MultiPolygonCoordinates;
}

/** Finest resolution the map uses; it is derived from the one above instead of polygon fill. */
export const FINEST_RESOLUTION = 6;

const KM_PER_DEGREE = 111.32;
/**
 * Simplification tolerance as a share of the hexagon edge. Detail far below the cell size
 * cannot change which cell centres fall inside a region, but it makes polygon fill slower.
 */
const TOLERANCE_PER_EDGE = 1 / 8;

/** Simplification tolerance in degrees for a resolution. */
export function toleranceFor(resolution: number): number {
  return (getHexagonEdgeLengthAvg(resolution, UNITS.km) / KM_PER_DEGREE) * TOLERANCE_PER_EDGE;
}

/** H3 cells whose centres fall inside each region, on geometry simplified for the resolution. */
export function fillRegions(regions: RegionGeometry[], resolution: number): RegionCellsModel[] {
  const tolerance = toleranceFor(resolution);
  return regions.map(({ id, color, coordinates }) => ({
    id,
    color,
    cells: featureToH3Set(
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'MultiPolygon',
          coordinates: simplifyMultiPolygon(coordinates, tolerance),
        },
      },
      resolution
    ),
  }));
}

/**
 * The cells one resolution finer, as children of the given ones. Polygon fill at the finest
 * level costs seconds on detailed borders; this takes milliseconds and differs from it only
 * along region borders (under 1% of cells for this data).
 */
export function refineRegions(regions: RegionCellsModel[], resolution: number): RegionCellsModel[] {
  return regions.map(region => ({
    ...region,
    cells: region.cells.flatMap(cell => cellToChildren(cell, resolution)),
  }));
}

/** One Leaflet-ready hexagon per cell, with a [lat, lng] boundary. */
export function toHexagons(regions: RegionCellsModel[]): HexagonModel[] {
  return regions.flatMap(region =>
    region.cells.map(h3Index => ({
      coordinates: cellToBoundary(h3Index),
      color: region.color,
      h3Index,
      regionId: region.id,
    }))
  );
}
