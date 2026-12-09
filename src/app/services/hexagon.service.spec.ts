import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { cellToBoundary, getResolution, latLngToCell } from 'h3-js';
import { HexagonService } from './hexagon.service';
import { DATA_URL } from '../constants/url-data.constant';
import { HexagonDatasetModel } from '../models/hexagon-dataset.model';

const RED_RES_3 = latLngToCell(22.5, 41, 3);
const RED_RES_4 = latLngToCell(22.5, 41, 4);
const GREEN_RES_3 = latLngToCell(24, 45, 3);

const dataset: HexagonDatasetModel = {
  source: 'test',
  resolutions: [3, 4],
  regions: [
    { id: 1, color: '#ff0000', cells: { 3: [RED_RES_3], 4: [RED_RES_4] } },
    { id: 2, color: '#00ff00', cells: { 3: [GREEN_RES_3] } },
  ],
};

describe('HexagonService', () => {
  let service: HexagonService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(HexagonService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  async function load(): Promise<void> {
    const promise = service.loadData();
    httpMock.expectOne(DATA_URL).flush(dataset);
    await promise;
  }

  it('loadData requests the precomputed dataset and resolves to its regions', async () => {
    const promise = service.loadData();
    const req = httpMock.expectOne(DATA_URL);
    expect(req.request.method).toBe('GET');
    req.flush(dataset);

    expect(await promise).toEqual(dataset.regions);
  });

  it('loadData resolves to an empty list when the request fails', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    const promise = service.loadData();
    httpMock.expectOne(DATA_URL).flush('boom', { status: 500, statusText: 'Server Error' });

    expect(await promise).toEqual([]);
    expect(service.getHexagons(3)).toEqual([]);
    expect(console.error).toHaveBeenCalled();
  });

  it('getHexagons builds one hexagon per cell with the region color, id and [lat, lng] boundary', async () => {
    await load();

    const hexagons = service.getHexagons(3);

    expect(hexagons.map(h => [h.h3Index, h.color, h.regionId])).toEqual([
      [RED_RES_3, '#ff0000', 1],
      [GREEN_RES_3, '#00ff00', 2],
    ]);
    for (const hex of hexagons) {
      expect(getResolution(hex.h3Index)).toBe(3);
      expect(hex.coordinates).toEqual(cellToBoundary(hex.h3Index));
    }
    // [lat, lng]: the red cell is around lat 22.5, lng 41.
    const [lat, lng] = hexagons[0].coordinates[0];
    expect(lat).toBeCloseTo(22.5, 0);
    expect(lng).toBeCloseTo(41, 0);
  });

  it('skips regions that have no cells at a resolution', async () => {
    await load();

    expect(service.getHexagons(4).map(h => h.h3Index)).toEqual([RED_RES_4]);
    expect(service.getHexagons(6)).toEqual([]);
  });

  it('builds the hexagons of a resolution once and reuses them', async () => {
    await load();

    const first = service.getHexagons(3);
    expect(service.getHexagons(3)).toBe(first);
    expect(service.getHexagons(4)).not.toBe(first);
  });

  it('drops cached hexagons when the data is loaded again', async () => {
    await load();
    const before = service.getHexagons(3);

    await load();

    expect(service.getHexagons(3)).not.toBe(before);
    expect(service.getHexagons(3)).toEqual(before);
  });
});
