import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MapComponent } from './map.component';
import { HexagonService } from '../../services/hexagon.service';
import { FeatureModel } from '../../models/feature.model';
import { HexagonModel } from '../../models/hexagon.model';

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

/** A hexagon around the initial map center (lat 22.5, lng 41). */
function hexAtCenter(color: string): HexagonModel {
  return {
    color,
    h3Index: `h-${color}`,
    regionId: 1,
    coordinates: [
      [22.5, 41],
      [22.6, 41.1],
    ],
  };
}

/** A hexagon far outside the initial view. */
function hexFarAway(color: string): HexagonModel {
  return {
    color,
    h3Index: `far-${color}`,
    regionId: 2,
    coordinates: [
      [-60, -120],
      [-60.1, -120.1],
    ],
  };
}

/** jsdom has no canvas: give Leaflet's canvas renderer a no-op 2D context. */
function stubCanvas(): void {
  const methods = new Map<string | symbol, unknown>();
  const context = new Proxy(
    {},
    {
      get: (_target, key) => {
        if (!methods.has(key)) methods.set(key, vi.fn());
        return methods.get(key);
      },
    }
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as CanvasRenderingContext2D
  );
}

describe('MapComponent', () => {
  let fixture: ComponentFixture<MapComponent>;
  const hexagons = [hexAtCenter('#ff0000'), hexAtCenter('#00ff00'), hexFarAway('#ff0000')];
  const service = {
    loadData: vi.fn(),
    convertPolygonsToHexagons: vi.fn(),
    getCachedHexagons: vi.fn(),
  };

  const text = (selector: string) =>
    fixture.debugElement.query(By.css(selector))?.nativeElement.textContent.trim();

  beforeEach(() => {
    service.loadData.mockResolvedValue([feature('ff0000', 1), feature('00ff00', 2)]);
    service.convertPolygonsToHexagons.mockResolvedValue(hexagons);
    service.getCachedHexagons.mockReturnValue(hexagons);

    stubCanvas();
    TestBed.configureTestingModule({
      imports: [MapComponent],
      providers: [{ provide: HexagonService, useValue: service }],
    });
    fixture = TestBed.createComponent(MapComponent);
    // Leaflet needs a #map element with a size to compute the view bounds.
    const mapElement = fixture.nativeElement.querySelector('#map') as HTMLElement;
    Object.defineProperty(mapElement, 'clientWidth', { value: 800 });
    Object.defineProperty(mapElement, 'clientHeight', { value: 600 });
  });

  /** Lets promises, timers and Leaflet's animation frames run. */
  const settle = () => new Promise(resolve => setTimeout(resolve, 20));

  afterEach(async () => {
    await settle();
    fixture.destroy();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  async function render(): Promise<void> {
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
  }

  it('shows the loading state, then the color filter and the counter', async () => {
    fixture.detectChanges();
    expect(text('.loading')).toBe('Loading...');

    await render();

    expect(text('.loading')).toBeUndefined();
    expect(fixture.debugElement.queryAll(By.css('.color-filter__item')).length).toBe(2);
    expect(service.convertPolygonsToHexagons).toHaveBeenCalledWith(expect.any(Array), 3);
    // Two hexagons are in view, one is far away.
    expect(text('.hex-counter')).toBe('2 / 3 hexagons');
  });

  it('updates the counter when a color is switched off in the filter', async () => {
    await render();

    fixture.componentInstance.onActiveColorsChange(new Set(['#00ff00']));
    fixture.detectChanges();

    expect(text('.hex-counter')).toBe('1 / 3 hexagons');
    expect(service.getCachedHexagons).toHaveBeenCalledWith(3);
  });

  it('switches to a finer H3 resolution after zooming in', async () => {
    await render();
    service.convertPolygonsToHexagons.mockClear();

    fixture.componentInstance.map.setZoom(8, { animate: false });
    await settle();

    expect(service.convertPolygonsToHexagons).toHaveBeenCalledWith(expect.any(Array), 4);
  });

  it('keeps the color filter (and its state) while hexagons are recomputed', async () => {
    await render();
    const filterBefore = fixture.debugElement.query(By.css('app-color-filter')).componentInstance;

    fixture.componentInstance.map.setZoom(8, { animate: false });
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();

    expect(fixture.debugElement.query(By.css('app-color-filter')).componentInstance).toBe(
      filterBefore
    );
  });

  it('only redraws from the cache when the zoom keeps the same resolution', async () => {
    await render();
    service.convertPolygonsToHexagons.mockClear();

    fixture.componentInstance.map.setZoom(5, { animate: false });
    await settle();

    expect(service.convertPolygonsToHexagons).not.toHaveBeenCalled();
    expect(service.getCachedHexagons).toHaveBeenCalledWith(3);
  });

  it('keeps an empty map when loading fails', async () => {
    service.loadData.mockResolvedValue([]);
    service.convertPolygonsToHexagons.mockResolvedValue([]);
    await render();

    expect(fixture.debugElement.query(By.css('app-color-filter'))).toBeNull();
    expect(fixture.debugElement.query(By.css('.hex-counter'))).toBeNull();
  });
});
