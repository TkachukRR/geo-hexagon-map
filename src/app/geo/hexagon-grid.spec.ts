import { cellToBoundary, cellToChildren, getResolution, latLngToCell } from 'h3-js';
import { MultiPolygonCoordinates } from '../models/source-data.model';
import {
  RegionGeometry,
  fillRegions,
  refineRegions,
  toHexagons,
  toleranceFor,
} from './hexagon-grid';

/** A square from lng 40–42, lat 22–24, in [lng, lat]. */
const square: MultiPolygonCoordinates = [
  [
    [
      [40, 22],
      [42, 22],
      [42, 24],
      [40, 24],
      [40, 22],
    ],
  ],
];

const region: RegionGeometry = { id: 7, color: '#00ff00', coordinates: square };

describe('toleranceFor', () => {
  it('shrinks with finer resolutions and stays well below the hexagon size', () => {
    expect(toleranceFor(3)).toBeGreaterThan(toleranceFor(4));
    expect(toleranceFor(4)).toBeGreaterThan(toleranceFor(5));
    // Resolution 4 edge is ~26 km, about 0.23°; the tolerance is an eighth of it.
    expect(toleranceFor(4)).toBeCloseTo(0.029, 2);
  });
});

describe('fillRegions', () => {
  it('returns the cells of each region at the resolution, keeping id and color', () => {
    const [result] = fillRegions([region], 4);

    expect(result.id).toBe(7);
    expect(result.color).toBe('#00ff00');
    expect(result.cells.length).toBeGreaterThan(10);
    expect(result.cells.every(cell => getResolution(cell) === 4)).toBe(true);
    expect(result.cells).toContain(latLngToCell(23, 41, 4));
    expect(result.cells).not.toContain(latLngToCell(30, 41, 4));
  });

  it('ignores detail far below the hexagon size', () => {
    const jagged: MultiPolygonCoordinates = [
      [
        [
          [40, 22],
          [41, 22.0001],
          [42, 22],
          [42, 24],
          [40, 24],
          [40, 22],
        ],
      ],
    ];
    expect(fillRegions([{ ...region, coordinates: jagged }], 3)[0].cells.sort()).toEqual(
      fillRegions([region], 3)[0].cells.sort()
    );
  });
});

describe('refineRegions', () => {
  it('replaces every cell by its children one resolution finer', () => {
    const parent = latLngToCell(23, 41, 5);
    const [result] = refineRegions([{ id: 1, color: '#fff', cells: [parent] }], 6);

    expect(result.cells.sort()).toEqual(cellToChildren(parent, 6).sort());
    expect(result).toMatchObject({ id: 1, color: '#fff' });
  });
});

describe('toHexagons', () => {
  it('creates one hexagon per cell with a [lat, lng] boundary and the region data', () => {
    const cell = latLngToCell(23, 41, 4);
    const [hexagon] = toHexagons([{ id: 3, color: '#123456', cells: [cell] }]);

    expect(hexagon).toEqual({
      h3Index: cell,
      color: '#123456',
      regionId: 3,
      coordinates: cellToBoundary(cell),
    });
    expect(hexagon.coordinates[0][0]).toBeCloseTo(23, 0);
    expect(hexagon.coordinates[0][1]).toBeCloseTo(41, 0);
  });
});
