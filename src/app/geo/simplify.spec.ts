import { Position } from '../models/source-data.model';
import { simplifyLine, simplifyMultiPolygon } from './simplify';

describe('simplifyLine', () => {
  it('drops points that lie within the tolerance of the line', () => {
    const line: Position[] = [
      [0, 0],
      [1, 0.01],
      [2, -0.01],
      [3, 0],
    ];
    expect(simplifyLine(line, 0.1)).toEqual([
      [0, 0],
      [3, 0],
    ]);
  });

  it('keeps points that move the line by more than the tolerance', () => {
    const line: Position[] = [
      [0, 0],
      [1, 1],
      [2, 0],
    ];
    expect(simplifyLine(line, 0.5)).toEqual(line);
  });

  it('keeps first and last points and short lines as they are', () => {
    expect(simplifyLine([[5, 5]], 1)).toEqual([[5, 5]]);
    expect(
      simplifyLine(
        [
          [0, 0],
          [9, 9],
        ],
        100
      )
    ).toEqual([
      [0, 0],
      [9, 9],
    ]);
  });

  it('handles a closed ring, whose first and last points are the same', () => {
    const square: Position[] = [
      [0, 0],
      [1, 0],
      [1, 0.001],
      [1, 1],
      [0, 1],
      [0, 0],
    ];
    expect(simplifyLine(square, 0.01)).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ]);
  });

  it('handles very long rings without recursion', () => {
    const circle: Position[] = Array.from({ length: 200_000 }, (_, i) => {
      const a = (i / 199_999) * 2 * Math.PI;
      return [Math.cos(a), Math.sin(a)];
    });
    const simplified = simplifyLine(circle, 0.01);
    expect(simplified.length).toBeGreaterThan(8);
    expect(simplified.length).toBeLessThan(100);
  });
});

describe('simplifyMultiPolygon', () => {
  const big: Position[] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
    [0, 0],
  ];
  const tiny: Position[] = [
    [5, 5],
    [5.001, 5],
    [5.001, 5.001],
    [5, 5.001],
    [5, 5],
  ];

  it('drops polygons and holes that collapse below a triangle', () => {
    const result = simplifyMultiPolygon([[big, tiny], [tiny]], 0.1);
    expect(result).toEqual([[big]]);
  });

  it('keeps everything when the tolerance is small', () => {
    expect(simplifyMultiPolygon([[big, tiny]], 0.00001)).toEqual([[big, tiny]]);
  });
});
