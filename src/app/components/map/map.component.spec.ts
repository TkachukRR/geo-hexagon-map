import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import * as L from 'leaflet';
import { MapComponent } from './map.component';
import { HexagonService, LoadListener } from '../../services/hexagon.service';
import { HexagonModel } from '../../models/hexagon.model';
import { ListedQuakeModel } from '../../models/quake.model';

type Listener = Required<LoadListener>;

/** What `loadData` must be given to report everything the page shows. */
const LISTENER = {
  onSource: expect.any(Function),
  onProgress: expect.any(Function),
  onRegion: expect.any(Function),
};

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
    getHexagons: vi.fn(),
    strongest: signal<ListedQuakeModel[]>([]),
  };

  const text = (selector: string) =>
    fixture.debugElement.query(By.css(selector))?.nativeElement.textContent.trim();

  beforeEach(() => {
    // Streams two regions, like the worker does, then resolves.
    service.loadData.mockImplementation(async (_resolution: number, listener: Listener) => {
      await Promise.resolve();
      listener.onRegion({ id: 1, color: '#ff0000' }, [hexagons[0], hexagons[2]]);
      listener.onRegion({ id: 2, color: '#00ff00' }, [hexagons[1]]);
      return [
        { id: 1, color: '#ff0000' },
        { id: 2, color: '#00ff00' },
      ];
    });
    service.getHexagons.mockResolvedValue(hexagons);

    stubCanvas();
    // The tests start at the view of the sample regions, like a shared link would.
    history.replaceState(null, '', '/?z=6&c=22.5,41');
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
    vi.unstubAllGlobals();
    service.strongest.set([]);
    history.replaceState(null, '', '/');
  });

  async function render(): Promise<void> {
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();
  }

  it('shows the loading state, then each streamed region, the color filter and the counter', async () => {
    fixture.detectChanges();
    expect(text('.status')).toBe('Loading regions… 0');
    expect(text('h1')).toBe('Loading map data…');

    await render();

    expect(text('.status')).toBe('');
    expect(service.loadData).toHaveBeenCalledWith(3, LISTENER);
    expect(fixture.debugElement.queryAll(By.css('.color-filter__item')).length).toBe(2);
    // Two hexagons are in view, one is far away.
    expect(text('.hex-counter')).toBe('2 / 3 hexagons');
  });

  it('shows a progress bar and the received megabytes while the source streams in', async () => {
    let report!: Listener['onProgress'];
    let finish!: () => void;
    service.loadData.mockImplementation((_resolution: number, { onProgress }: Listener) => {
      report = onProgress;
      return new Promise(resolve => (finish = () => resolve([{ id: 1, color: '#ff0000' }])));
    });
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.css('.load-progress'))).not.toBeNull();

    report(3.5 * 1024 * 1024);
    fixture.detectChanges();
    expect(text('.status')).toBe('Loading regions… 0 · 3.5 MB');

    finish();
    await settle();
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.css('.load-progress'))).toBeNull();
    expect(text('.status')).toBe('');
  });

  it('updates the counter when a color is switched off in the filter', async () => {
    await render();

    // Switch red off through the filter UI.
    fixture.debugElement.queryAll(By.css('.color-filter__item'))[0].nativeElement.click();
    fixture.detectChanges();

    expect(text('.hex-counter')).toBe('1 / 3 hexagons');
    // The count under a switched-off color still shows what is in view.
    expect(text('.color-filter__item:first-child .color-filter__count')).toBe('1');
  });

  it('asks for a finer H3 resolution after zooming in and shows progress meanwhile', async () => {
    await render();
    let finish!: (value: typeof hexagons) => void;
    service.getHexagons.mockReturnValueOnce(new Promise(resolve => (finish = resolve)));

    fixture.componentInstance.map.leaflet.setZoom(8, { animate: false });
    fixture.detectChanges();

    expect(service.getHexagons).toHaveBeenCalledWith(4);
    expect(text('.status')).toBe('Calculating hexagons…');

    finish([hexagons[0]]);
    await settle();
    fixture.detectChanges();
    expect(text('.status')).toBe('');
    expect(text('.hex-counter')).toBe('1 / 1 hexagons');
  });

  it('does not ask again when the zoom stays in the same resolution range', async () => {
    await render();

    fixture.componentInstance.map.leaflet.setZoom(5, { animate: false });
    await settle();

    expect(service.getHexagons).not.toHaveBeenCalled();
  });

  it('ignores a slow answer for a resolution the user has already zoomed away from', async () => {
    await render();
    let finishSlow!: (value: typeof hexagons) => void;
    service.getHexagons
      .mockReturnValueOnce(new Promise(resolve => (finishSlow = resolve)))
      .mockResolvedValueOnce([hexagons[1]]);

    fixture.componentInstance.map.leaflet.setZoom(8, { animate: false });
    fixture.componentInstance.map.leaflet.setZoom(10, { animate: false });
    await settle();
    finishSlow([hexagons[0], hexagons[2]]);
    await settle();
    fixture.detectChanges();

    expect(text('.hex-counter')).toBe('1 / 1 hexagons');
  });

  it('keeps the color filter (and its state) while the map changes', async () => {
    await render();
    const filterBefore = fixture.debugElement.query(By.css('app-color-filter')).componentInstance;

    fixture.componentInstance.map.leaflet.setZoom(8, { animate: false });
    fixture.detectChanges();
    await settle();
    fixture.detectChanges();

    expect(fixture.debugElement.query(By.css('app-color-filter')).componentInstance).toBe(
      filterBefore
    );
  });

  it('redraws after panning, once the debounce has passed', async () => {
    await render();
    expect(text('.hex-counter')).toBe('2 / 3 hexagons');

    // Pan to the far-away hexagon: the two at the old centre leave the view.
    fixture.componentInstance.map.leaflet.panTo([-60, -120], { animate: false });
    await new Promise(resolve => setTimeout(resolve, 200));
    fixture.detectChanges();

    expect(text('.hex-counter')).toBe('1 / 3 hexagons');
    expect(service.getHexagons).not.toHaveBeenCalled();
  });

  it('opens the view from the address bar: zoom, center and switched-off colors', async () => {
    history.replaceState(null, '', '/?z=8&c=22.6,41.1&hide=FF0000');
    fixture.destroy();
    fixture = TestBed.createComponent(MapComponent);
    const mapElement = fixture.nativeElement.querySelector('#map') as HTMLElement;
    Object.defineProperty(mapElement, 'clientWidth', { value: 800 });
    Object.defineProperty(mapElement, 'clientHeight', { value: 600 });
    await render();

    const map = fixture.componentInstance.map.leaflet;
    expect(map.getZoom()).toBe(8);
    expect(map.getCenter()).toMatchObject({ lat: 22.6, lng: 41.1 });
    expect(service.loadData).toHaveBeenCalledWith(4, LISTENER);
    // Red is off: only the green hexagon is drawn.
    expect(text('.hex-counter')).toBe('1 / 3 hexagons');
    const items = fixture.debugElement.queryAll(By.css('.color-filter__item'));
    expect(items.map(item => item.nativeElement.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
    ]);
  });

  it('writes zoom, center and switched-off colors to the address bar', async () => {
    await render();

    fixture.debugElement.queryAll(By.css('.color-filter__item'))[1].nativeElement.click();
    expect(location.search).toBe('?z=6&c=22.5000,41.0000&hide=00FF00');

    fixture.componentInstance.map.leaflet.setView([23, 42], 7, { animate: false });
    await settle();
    expect(location.search).toBe('?z=7&c=23.0000,42.0000&hide=00FF00');
  });

  it('uses one shared tooltip that follows the hovered hexagon', async () => {
    await render();
    const map = fixture.componentInstance.map.leaflet;
    const polygons: L.Polygon[] = [];
    map.eachLayer(layer => {
      if (layer instanceof L.Polygon) polygons.push(layer);
    });
    expect(polygons.length).toBe(2);
    const tooltips = () => document.querySelectorAll('.leaflet-tooltip');

    polygons[0].fire('mousemove', { latlng: L.latLng(22.5, 41) }, true);
    expect(tooltips().length).toBe(1);
    expect(tooltips()[0].textContent).toBe('Region: 1H3: h-#ff0000Res: 3Color: #ff0000');

    polygons[1].fire('mousemove', { latlng: L.latLng(22.6, 41.1) }, true);
    expect(tooltips().length).toBe(1);
    expect(tooltips()[0].textContent).toContain('H3: h-#00ff00');

    polygons[1].fire('mouseout', {}, true);
    expect(tooltips().length).toBe(0);
  });

  it('opens the details on a tap and closes them on a tap beside the hexagons', async () => {
    await render();
    const map = fixture.componentInstance.map.leaflet;
    const polygons: L.Polygon[] = [];
    map.eachLayer(layer => {
      if (layer instanceof L.Polygon) polygons.push(layer);
    });
    const tooltips = () => document.querySelectorAll('.leaflet-tooltip');
    const tap = { latlng: L.latLng(22.5, 41), originalEvent: new MouseEvent('click') };

    polygons[0].fire('click', tap, true);
    expect(tooltips().length).toBe(1);
    expect(tooltips()[0].textContent).toContain('H3: h-#ff0000');

    map.fire('click', tap);
    expect(tooltips().length).toBe(0);
  });

  /** Recreates the component, e.g. after changing the URL. */
  function recreate(): void {
    fixture.destroy();
    fixture = TestBed.createComponent(MapComponent);
    const mapElement = fixture.nativeElement.querySelector('#map') as HTMLElement;
    Object.defineProperty(mapElement, 'clientWidth', { value: 800 });
    Object.defineProperty(mapElement, 'clientHeight', { value: 600 });
  }

  it('describes the earthquake feed in the panel and labels the magnitude bands', async () => {
    const quake: HexagonModel = {
      ...hexAtCenter('#8E0000'),
      regionId: 4,
      count: 3,
      strongest: {
        lat: 22.5,
        lng: 41,
        magnitude: 6.25,
        place: 'Near Medina',
        time: Date.UTC(2026, 11, 10, 8, 45),
      },
    };
    service.loadData.mockImplementation(
      async (_resolution: number, { onRegion, onSource }: Listener) => {
        onSource('earthquakes');
        await Promise.resolve();
        onRegion({ id: 4, color: '#8E0000', label: 'M6+' }, [quake]);
        return [{ id: 4, color: '#8E0000', label: 'M6+' }];
      }
    );
    fixture.detectChanges();
    expect(text('h1')).toBe('Earthquakes, last 30 days');
    expect(text('.status')).toBe('Loading earthquakes…');
    await render();

    expect(text('.color-filter__label')).toBe('M6+');
    const polygons: L.Polygon[] = [];
    fixture.componentInstance.map.leaflet.eachLayer(layer => {
      if (layer instanceof L.Polygon) polygons.push(layer);
    });
    polygons[0].fire('mousemove', { latlng: L.latLng(22.5, 41) }, true);
    expect(document.querySelector('.leaflet-tooltip')?.textContent).toBe(
      'Earthquakes: 3Strongest: M6.3Place: Near MedinaTime: 10 Dec 2026, 08:45 UTCH3: h-#8E0000Res: 3'
    );
  });

  it('draws the hexagons on the next copy of the world and shares a normal longitude', async () => {
    await render();
    const map = fixture.componentInstance.map.leaflet;

    map.panTo([22.5, 401], { animate: false });
    await new Promise(resolve => setTimeout(resolve, 200));
    fixture.detectChanges();

    expect(text('.hex-counter')).toBe('2 / 3 hexagons');
    expect(location.search).toBe('?z=6&c=22.5000,41.0000');
  });

  it('goes back to the start view', async () => {
    await render();
    const map = fixture.componentInstance.map.leaflet;
    const home = fixture.nativeElement.querySelector('.home-button') as HTMLButtonElement;
    expect(home.getAttribute('aria-label')).toBe('Back to the start view');

    home.click();
    await settle();
    expect(map.getZoom()).toBe(2);
    expect(map.getCenter()).toMatchObject({ lat: 20, lng: 0 });
  });

  it('starts a phone at the western Pacific', async () => {
    vi.stubGlobal('innerWidth', 390);
    history.replaceState(null, '', '/');
    recreate();
    await render();

    expect(fixture.componentInstance.map.leaflet.getZoom()).toBe(2);
    expect(fixture.componentInstance.map.leaflet.getCenter()).toMatchObject({ lat: 15, lng: 140 });
  });

  it('blurs the hexagon edges in proportion to their size on the screen', async () => {
    await render();
    const container = fixture.componentInstance.map.leaflet.getContainer();
    const blur = () => parseFloat(container.style.getPropertyValue('--hexagon-blur'));
    expect(blur()).toBeGreaterThanOrEqual(1.5);
    const before = blur();

    fixture.componentInstance.map.leaflet.setView([22.5, 41], 10, { animate: false });
    await settle();
    expect(blur()).toBeGreaterThan(before);
    expect(blur()).toBeLessThanOrEqual(5);
  });

  it('moves to a quake chosen in the list and keeps its details open', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    service.strongest.set([
      { lat: -17, lng: 100, magnitude: 7.1, place: 'Far away', time: 0, color: '#8E0000' },
    ]);
    await render();
    const map = fixture.componentInstance.map.leaflet;

    fixture.debugElement.query(By.css('.quake-list__item')).nativeElement.click();
    await new Promise(resolve => setTimeout(resolve, 200));

    expect(map.getZoom()).toBe(6);
    expect(map.getCenter().lat).toBeCloseTo(-17, 0);
    expect(map.getCenter().lng).toBeCloseTo(100, 0);
    const tooltips = () => document.querySelectorAll('.leaflet-tooltip');
    expect(tooltips()[0].textContent).toBe(
      'Magnitude: M7.1Place: Far awayTime: 1 Jan 1970, 00:00 UTC'
    );

    map.fire('click', { latlng: map.getCenter() });
    expect(tooltips().length).toBe(0);
  });

  it('opens on the whole world and moves to the sample regions when they are the fallback', async () => {
    history.replaceState(null, '', '/');
    let useSource!: Listener['onSource'];
    service.loadData.mockImplementation((_resolution: number, { onSource }: Listener) => {
      useSource = onSource;
      return new Promise(() => undefined);
    });
    recreate();
    fixture.detectChanges();
    const map = fixture.componentInstance.map.leaflet;
    expect(map.getZoom()).toBe(2);
    expect(service.loadData).toHaveBeenCalledWith(2, LISTENER);
    expect(text('h1')).toBe('Loading map data…');

    useSource('earthquakes');
    useSource('sample');
    fixture.detectChanges();

    expect(text('h1')).toBe('Sample regions (fallback)');
    expect(map.getZoom()).toBe(6);
    expect(map.getCenter()).toMatchObject({ lat: 22.5, lng: 41 });
    // The app moved the map, not the user: nothing to share in the URL.
    expect(location.search).toBe('');
  });

  it('says that the data is not available when every source fails', async () => {
    service.loadData.mockResolvedValue([]);
    await render();

    expect(fixture.debugElement.query(By.css('app-color-filter'))).toBeNull();
    expect(fixture.debugElement.query(By.css('.hex-counter'))).toBeNull();
    expect(fixture.debugElement.query(By.css('.load-progress'))).toBeNull();
    expect(text('h1')).toBe('Map data is not available');
    expect(text('.info-panel__text')).toContain('reload the page');
    expect(fixture.debugElement.query(By.css('.info-panel__link'))).toBeNull();
    expect(text('.status')).toBe('Loading failed');
  });

  it('does not describe a feed that answered but could not be read', async () => {
    service.loadData.mockImplementation(async (_resolution: number, { onSource }: Listener) => {
      onSource('earthquakes');
      return [];
    });
    await render();

    expect(text('h1')).toBe('Map data is not available');
  });

  it('keeps the regions that arrived before the connection broke and says so', async () => {
    service.loadData.mockImplementation(
      async (_resolution: number, { onSource, onRegion }: Listener) => {
        onSource('sample');
        onRegion({ id: 1, color: '#ff0000' }, [hexagons[0]]);
        return [];
      }
    );
    await render();

    expect(text('h1')).toBe('Sample regions (fallback)');
    expect(text('.hex-counter')).toBe('1 / 1 hexagons');
    expect(text('.status')).toBe('Loading stopped, some regions are missing');
  });
});
