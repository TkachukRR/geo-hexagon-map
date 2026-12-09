import { mercatorToLngLat, multiPolygonToLngLat } from './mercator';

describe('mercatorToLngLat', () => {
  it('maps the origin to 0, 0', () => {
    const [lng, lat] = mercatorToLngLat([0, 0]);
    expect(lng).toBeCloseTo(0, 9);
    expect(lat).toBeCloseTo(0, 9);
  });

  it('matches known EPSG:3857 → EPSG:4326 points', () => {
    // Reference values from proj4: lng 41, lat 22.5.
    const [lng, lat] = mercatorToLngLat([4564099.3, 2571663.0]);
    expect(lng).toBeCloseTo(41, 4);
    expect(lat).toBeCloseTo(22.5, 3);

    // Edge of the Web Mercator square is lat ±85.0511.
    expect(mercatorToLngLat([0, 20037508.34])[1]).toBeCloseTo(85.0511, 3);
    expect(mercatorToLngLat([-20037508.34, 0])[0]).toBeCloseTo(-180, 6);
  });

  it('converts every point of a MultiPolygon and keeps its structure', () => {
    const result = multiPolygonToLngLat([
      [
        [
          [0, 0],
          [4564099.3, 2571663.0],
        ],
      ],
    ]);
    expect(result).toHaveLength(1);
    expect(result[0][0]).toHaveLength(2);
    expect(result[0][0][1][0]).toBeCloseTo(41, 4);
  });
});
