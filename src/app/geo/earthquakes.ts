import { cellToBoundary, latLngToCell } from 'h3-js';
import { HexagonModel } from '../models/hexagon.model';
import { ListedQuakeModel, QuakeModel } from '../models/quake.model';
import { RegionModel } from '../models/region.model';

/** A feature of the USGS GeoJSON feed; only the fields the map uses. */
export interface QuakeFeatureModel {
  type: 'Feature';
  properties: { mag: number | null; place?: string | null; time?: number };
  geometry: { type: 'Point'; coordinates: [lng: number, lat: number, depth?: number] } | null;
}

/** Magnitude bands, the layers of the color filter: a hexagon takes the band of its strongest quake. */
export const MAGNITUDE_BANDS: readonly (RegionModel & { label: string; below: number })[] = [
  { id: 1, color: '#FFD54F', label: 'M<4', below: 4 },
  { id: 2, color: '#FF9800', label: 'M4–5', below: 5 },
  { id: 3, color: '#E64A19', label: 'M5–6', below: 6 },
  { id: 4, color: '#8E0000', label: 'M6+', below: Infinity },
];

export function bandFor(magnitude: number): (typeof MAGNITUDE_BANDS)[number] {
  return (
    MAGNITUDE_BANDS.find(band => magnitude < band.below) ??
    MAGNITUDE_BANDS[MAGNITUDE_BANDS.length - 1]
  );
}

/** The quake of a feed feature, or null when it has no position or magnitude. */
export function toQuakePoint(feature: QuakeFeatureModel): QuakeModel | null {
  const [lng, lat] = feature.geometry?.coordinates ?? [NaN, NaN];
  const magnitude = feature.properties?.mag ?? NaN;
  if (![lat, lng, magnitude].every(Number.isFinite)) return null;
  const { place, time } = feature.properties;
  return { lat, lng, magnitude, place: place ?? '', time: time ?? 0 };
}

/** The strongest quakes, the later one first when two are equal. */
export function strongestQuakes(points: readonly QuakeModel[], limit: number): ListedQuakeModel[] {
  return [...points]
    .sort((a, b) => b.magnitude - a.magnitude || b.time - a.time)
    .slice(0, limit)
    .map(quake => ({ ...quake, color: bandFor(quake.magnitude).color }));
}

/**
 * Groups quakes into H3 cells: one hexagon per cell with the number of quakes and the strongest
 * one, colored by the band of that one.
 */
export function quakeHexagons(points: readonly QuakeModel[], resolution: number): HexagonModel[] {
  const cells = new Map<string, { count: number; strongest: QuakeModel }>();
  for (const quake of points) {
    const h3Index = latLngToCell(quake.lat, quake.lng, resolution);
    const cell = cells.get(h3Index);
    if (cell) {
      cell.count++;
      if (quake.magnitude > cell.strongest.magnitude) cell.strongest = quake;
    } else {
      cells.set(h3Index, { count: 1, strongest: quake });
    }
  }
  return [...cells].map(([h3Index, { count, strongest }]) => {
    const band = bandFor(strongest.magnitude);
    return {
      coordinates: unwrapAntimeridian(cellToBoundary(h3Index)),
      color: band.color,
      h3Index,
      regionId: band.id,
      count,
      strongest,
    };
  });
}

/**
 * A cell that crosses the 180° meridian has longitudes near +180 and -180; drawn as is, it
 * becomes a band across the whole map. Moving the negative ones by 360° keeps it in one piece.
 */
export function unwrapAntimeridian(boundary: [number, number][]): [number, number][] {
  const lngs = boundary.map(([, lng]) => lng);
  if (Math.max(...lngs) - Math.min(...lngs) <= 180) return boundary;
  return boundary.map(([lat, lng]) => [lat, lng < 0 ? lng + 360 : lng]);
}
