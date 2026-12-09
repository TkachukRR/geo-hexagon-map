import { MultiPolygonCoordinates, Position } from '../models/source-data.model';

const EARTH_RADIUS_M = 6378137;
const DEGREES_PER_RADIAN = 180 / Math.PI;

/** Spherical Web Mercator (EPSG:3857) metres to WGS84 (EPSG:4326) [lng, lat] degrees. */
export function mercatorToLngLat([x, y]: Position): Position {
  return [
    (x / EARTH_RADIUS_M) * DEGREES_PER_RADIAN,
    (2 * Math.atan(Math.exp(y / EARTH_RADIUS_M)) - Math.PI / 2) * DEGREES_PER_RADIAN,
  ];
}

export function multiPolygonToLngLat(
  coordinates: MultiPolygonCoordinates
): MultiPolygonCoordinates {
  return coordinates.map(polygon => polygon.map(ring => ring.map(mercatorToLngLat)));
}
