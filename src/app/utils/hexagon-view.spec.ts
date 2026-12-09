import { FeatureModel } from '../models/feature.model';
import { HexagonModel } from '../models/hexagon.model';
import { filterVisibleHexagons, resolutionForZoom, uniqueColors } from './hexagon-view';

function hex(color: string, coordinates: [number, number][]): HexagonModel {
  return { color, coordinates, h3Index: `h-${color}`, regionId: 1 };
}

function feature(colorHex: string, id: number): FeatureModel {
  return {
    type: 'Feature',
    properties: { COLOR_HEX: colorHex, ID: id },
    geometry: {
      type: 'MultiPolygon',
      crs: { type: 'name', properties: { name: 'EPSG:4326' } },
      coordinates: [],
    },
  };
}

describe('resolutionForZoom', () => {
  it.each([
    [0, 2],
    [4.9, 2],
    [5, 3],
    [6, 3],
    [7, 4],
    [8, 4],
    [9, 5],
    [10, 5],
    [11, 6],
    [18, 6],
  ])('zoom %d uses resolution %d', (zoom, resolution) => {
    expect(resolutionForZoom(zoom)).toBe(resolution);
  });

  it('never makes hexagons bigger when zooming in', () => {
    const resolutions = Array.from({ length: 19 }, (_, zoom) => resolutionForZoom(zoom));
    expect(resolutions).toEqual([...resolutions].sort((a, b) => a - b));
  });
});

describe('uniqueColors', () => {
  it('returns each color once, with "#", in order of first appearance', () => {
    const features = [feature('ff0000', 1), feature('00ff00', 2), feature('ff0000', 3)];
    expect(uniqueColors(features)).toEqual(['#ff0000', '#00ff00']);
  });

  it('returns an empty list for no features', () => {
    expect(uniqueColors([])).toEqual([]);
  });
});

describe('filterVisibleHexagons', () => {
  // A view that contains only points with latitude between 0 and 10.
  const inView = ([lat]: [number, number]) => lat >= 0 && lat <= 10;

  const red = hex('#ff0000', [
    [5, 5],
    [6, 6],
  ]);
  const blue = hex('#0000ff', [
    [5, 5],
    [6, 6],
  ]);
  const redPartlyOut = hex('#ff0000', [
    [-1, 0],
    [1, 0],
  ]);
  const redOutside = hex('#ff0000', [
    [20, 0],
    [21, 0],
  ]);

  it('keeps hexagons of active colors with at least one vertex in view', () => {
    const result = filterVisibleHexagons(
      [red, blue, redPartlyOut, redOutside],
      new Set(['#ff0000']),
      inView
    );
    expect(result).toEqual([red, redPartlyOut]);
  });

  it('returns nothing when no color is active', () => {
    expect(filterVisibleHexagons([red, blue], new Set(), inView)).toEqual([]);
  });

  it('keeps every hexagon in view when all colors are active', () => {
    expect(filterVisibleHexagons([red, blue], new Set(['#ff0000', '#0000ff']), inView)).toEqual([
      red,
      blue,
    ]);
  });
});
