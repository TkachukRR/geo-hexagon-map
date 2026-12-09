import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { cellToBoundary, getResolution, isValidCell } from 'h3-js';
import { HexagonService } from './hexagon.service';
import { DATA_URL } from '../constants/url-data.constant';
import { FeatureModel } from '../models/feature.model';

/** A small square around lng 41, lat 22.5 (already in EPSG:4326). */
function makeFeature(colorHex: string, id: number): FeatureModel {
  return {
    type: 'Feature',
    properties: { COLOR_HEX: colorHex, ID: id },
    geometry: {
      type: 'MultiPolygon',
      crs: { type: 'name', properties: { name: 'EPSG:4326' } },
      coordinates: [
        [
          [
            [40.5, 22],
            [41.5, 22],
            [41.5, 23],
            [40.5, 23],
            [40.5, 22],
          ],
        ],
      ],
    },
  };
}

describe('HexagonService', () => {
  let service: HexagonService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(HexagonService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('loadData converts coordinates from EPSG:3857 to EPSG:4326', async () => {
    const promise = service.loadData();
    const req = httpMock.expectOne(DATA_URL);
    expect(req.request.method).toBe('GET');

    // Web Mercator origin and a point at roughly lng 41 / lat 22.5
    const feature = makeFeature('ff0000', 1);
    feature.geometry.coordinates = [
      [
        [
          [0, 0],
          [4564099.3, 2571663.0],
        ],
      ],
    ];
    req.flush({ type: 'FeatureCollection', features: [feature] });

    const [converted] = await promise;
    const [origin, point] = converted.geometry.coordinates[0][0];
    expect(origin[0]).toBeCloseTo(0, 6);
    expect(origin[1]).toBeCloseTo(0, 6);
    expect(point[0]).toBeCloseTo(41, 2);
    expect(point[1]).toBeCloseTo(22.5, 2);
    expect(converted.properties).toEqual(feature.properties);
  });

  it('loadData returns an empty list when the request fails', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    const promise = service.loadData();
    httpMock
      .expectOne(DATA_URL)
      .flush('boom', { status: 500, statusText: 'Server Error' });

    expect(await promise).toEqual([]);
    expect(console.error).toHaveBeenCalled();
  });

  it('convertPolygonsToHexagons builds valid H3 cells with the feature color and region id', async () => {
    const hexagons = await service.convertPolygonsToHexagons(
      [makeFeature('00ff00', 7)],
      4,
    );

    expect(hexagons.length).toBeGreaterThan(0);
    for (const hex of hexagons) {
      expect(isValidCell(hex.h3Index)).toBe(true);
      expect(getResolution(hex.h3Index)).toBe(4);
      expect(hex.color).toBe('#00ff00');
      expect(hex.regionId).toBe(7);
      // Boundary is returned as [lng, lat] pairs; the service swaps them to [lat, lng] for Leaflet.
      expect(hex.coordinates).toEqual(
        cellToBoundary(hex.h3Index, true).map(
          ([lng, lat]) => [lat, lng] as [number, number],
        ),
      );
    }
  });

  it('caches hexagons per resolution', async () => {
    expect(service.getCachedHexagons(3)).toEqual([]);

    const first = await service.convertPolygonsToHexagons(
      [makeFeature('0000ff', 1)],
      3,
    );
    const second = await service.convertPolygonsToHexagons(
      [makeFeature('ff00ff', 2)],
      3,
    );

    expect(second).toBe(first);
    expect(service.getCachedHexagons(3)).toBe(first);
    expect(service.getCachedHexagons(4)).toEqual([]);
  });
});
