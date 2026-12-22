import { HexagonModel } from '../models/hexagon.model';
import { countByColor, resolutionForZoom, visibleHexagons, worldShifts } from './hexagon-view';

function hex(color: string, coordinates: [number, number][]): HexagonModel {
  return { color, coordinates, h3Index: `h-${color}`, regionId: 1 };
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

describe('visibleHexagons', () => {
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

  it('keeps hexagons with at least one vertex in view', () => {
    const result = visibleHexagons([red, blue, redPartlyOut, redOutside], [0], inView);
    expect(result.map(({ hexagon }) => hexagon)).toEqual([red, blue, redPartlyOut]);
    expect(result[0].outlines).toEqual([red.coordinates]);
  });

  it('returns one entry with an outline per visible copy of the world', () => {
    const eastOfZero = ([, lng]: [number, number]) => lng > 0;
    expect(visibleHexagons([red], [-360, 0, 360], eastOfZero)).toEqual([
      {
        hexagon: red,
        outlines: [
          red.coordinates,
          [
            [5, 365],
            [6, 366],
          ],
        ],
      },
    ]);
  });
});

describe('worldShifts', () => {
  it.each([
    ['one country', 20, 60, [0]],
    ['the whole world and what reaches over its edges', -180, 180, [-360, 0, 360]],
    ['a view past the right edge', 100, 300, [0, 360]],
    ['a view past the left edge', -300, -100, [-360, 0]],
    ['hexagons that reach over +180', 185, 195, [0, 360]],
    ['the third copy', 600, 700, [720]],
  ])('%s', (_name, west, east, shifts) => {
    expect(worldShifts(west, east)).toEqual(shifts);
  });
});

describe('countByColor', () => {
  it('counts hexagons per color and is empty for no hexagons', () => {
    const counts = countByColor([hex('#a', []), hex('#b', []), hex('#a', [])]);
    expect([...counts]).toEqual([
      ['#a', 2],
      ['#b', 1],
    ]);
    expect(countByColor([]).size).toBe(0);
  });
});
