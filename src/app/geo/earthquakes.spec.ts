import { getResolution } from 'h3-js';
import {
  MAGNITUDE_BANDS,
  bandFor,
  quakeHexagons,
  toQuakePoint,
  unwrapAntimeridian,
} from './earthquakes';

describe('earthquakes', () => {
  it('puts a magnitude into its band', () => {
    expect([2.5, 3.99, 4, 5.5, 6, 9.1].map(m => bandFor(m).label)).toEqual([
      'M<4',
      'M<4',
      'M4–5',
      'M5–6',
      'M6+',
      'M6+',
    ]);
    expect(new Set(MAGNITUDE_BANDS.map(band => band.color)).size).toBe(MAGNITUDE_BANDS.length);
  });

  it('reads a feed feature and skips one without a position or magnitude', () => {
    const feature = (mag: number | null, coordinates: [number, number, number] | null) => ({
      type: 'Feature' as const,
      properties: { mag },
      geometry: coordinates && { type: 'Point' as const, coordinates },
    });
    expect(toQuakePoint(feature(4.5, [41, 22.5, 10]))).toEqual({
      lat: 22.5,
      lng: 41,
      magnitude: 4.5,
    });
    expect(toQuakePoint(feature(null, [41, 22.5, 10]))).toBeNull();
    expect(toQuakePoint(feature(4.5, null))).toBeNull();
  });

  it('groups quakes per cell with their count and strongest magnitude', () => {
    const hexagons = quakeHexagons(
      [
        { lat: 22.5, lng: 41, magnitude: 3 },
        { lat: 22.5001, lng: 41.0001, magnitude: 5.2 },
        { lat: -33, lng: -71, magnitude: 6.1 },
      ],
      4
    );

    expect(hexagons).toHaveLength(2);
    expect(hexagons.every(h => getResolution(h.h3Index) === 4)).toBe(true);
    expect(hexagons[0]).toMatchObject({ count: 2, maxMagnitude: 5.2, color: bandFor(5.2).color });
    expect(hexagons[1]).toMatchObject({ count: 1, maxMagnitude: 6.1, regionId: 4 });
    expect(hexagons[0].coordinates).toHaveLength(6);
  });

  it('keeps a cell on the 180° meridian in one piece', () => {
    const [fiji] = quakeHexagons([{ lat: -17, lng: 179.99, magnitude: 5 }], 2);
    const lngs = fiji.coordinates.map(([, lng]) => lng);
    expect(Math.max(...lngs) - Math.min(...lngs)).toBeLessThan(10);
    expect(Math.min(...lngs)).toBeGreaterThan(0);

    const plain: [number, number][] = [
      [0, 10],
      [1, 11],
    ];
    expect(unwrapAntimeridian(plain)).toBe(plain);
  });
});
