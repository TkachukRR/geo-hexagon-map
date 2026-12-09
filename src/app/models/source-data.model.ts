/** A [x, y] point: metres in EPSG:3857 in the source, [lng, lat] degrees after reprojection. */
export type Position = [number, number];
/** Polygons of a MultiPolygon: polygon → rings → points. The first ring is the outer one. */
export type MultiPolygonCoordinates = Position[][][];

/** One region of the source GeoJSON (the API response). */
export interface SourceFeatureModel {
  type: 'Feature';
  properties: { COLOR_HEX: string; ID: number };
  geometry: {
    type: 'MultiPolygon';
    crs?: { type: string; properties: { name: string } };
    coordinates: MultiPolygonCoordinates;
  };
}

/** The source GeoJSON FeatureCollection in Web Mercator (EPSG:3857). */
export interface SourceDataModel {
  type: 'FeatureCollection';
  features: SourceFeatureModel[];
}
