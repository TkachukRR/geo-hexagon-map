import * as L from 'leaflet';
import { Subject, debounceTime } from 'rxjs';
import { HexagonModel } from '../../models/hexagon.model';
import { QuakeModel } from '../../models/quake.model';
import { Details, detailsElement, hexagonDetails, quakeDetails } from '../../utils/hexagon-details';
import { countByColor, visibleHexagons, worldShifts } from '../../utils/hexagon-view';

/** A place to look at: the center and the zoom level. */
export interface MapView {
  center: [lat: number, lng: number];
  zoom: number;
}

/** What the map tells its owner. */
export interface HexagonMapListener {
  /** The zoom level has changed. */
  onZoom(): void;
  /** The user has moved or zoomed the map. */
  onMove(): void;
  /** The map was moved without zooming and has rested for a moment. */
  onPanEnd(): void;
  /** The button that goes back to the start view was pressed. */
  onHome(): void;
}

/** How many of the drawn hexagons are in view. */
export interface HexagonsInView {
  /** Those of an active color, which are the ones on the screen. */
  visible: number;
  /** Per color, whether the color is active or not. */
  byColor: ReadonlyMap<string, number>;
}

/** Close enough to see where a quake from the list was. */
const QUAKE_ZOOM = 6;
const PAN_DEBOUNCE_MS = 150;
const FILL_OPACITY = 0.6;

/** Everything done with Leaflet: the base map, the hexagon layer, its tooltip and the buttons. */
export class HexagonMap {
  readonly leaflet: L.Map;
  private readonly layer = L.featureGroup();
  private readonly renderer = L.canvas();
  /** One tooltip for the whole layer, filled on hover, instead of one per hexagon. */
  private readonly tooltip = L.tooltip({ sticky: true, className: 'hex-tooltip' });
  /** The tooltip rows of each drawn polygon. */
  private detailsOf = new WeakMap<L.Layer, () => Details>();
  /** The quake chosen in the list; its details stay open while the map moves to it. */
  private chosenQuake: QuakeModel | null = null;
  private isZooming = false;
  /** False while the app itself moves the map. */
  private movedByUser = true;
  private readonly panEnd$ = new Subject<void>();
  private readonly panEndSubscription = this.panEnd$
    .pipe(debounceTime(PAN_DEBOUNCE_MS))
    .subscribe(() => this.listener.onPanEnd());

  constructor(
    container: string | HTMLElement,
    { center, zoom }: MapView,
    private readonly listener: HexagonMapListener
  ) {
    // The zoom buttons go to the bottom, so the description panel has the top.
    this.leaflet = L.map(container, { zoomControl: false }).setView(center, zoom);
    L.control.zoom({ position: 'bottomleft' }).addTo(this.leaflet);
    this.addHomeButton();
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(this.leaflet);
    this.layer.addTo(this.leaflet);
    this.listenToPointer();
    this.listenToMoves();
  }

  get zoom(): number {
    return this.leaflet.getZoom();
  }

  /** The center; panned past the edge of the world, it is moved back from the copy. */
  get center(): MapView['center'] {
    const { lat, lng } = this.leaflet.getCenter().wrap();
    return [lat, lng];
  }

  destroy(): void {
    this.panEndSubscription.unsubscribe();
    this.leaflet.remove();
  }

  /** Moves to a view the user asked for. */
  show({ center, zoom }: MapView): void {
    this.chosenQuake = null;
    this.leaflet.setView(center, zoom);
  }

  /** Moves to a view the app has chosen: at once, and without reporting `onMove`. */
  jumpTo({ center, zoom }: MapView): void {
    this.movedByUser = false;
    this.leaflet.setView(center, zoom, { animate: false });
    this.movedByUser = true;
  }

  /** Moves to a quake and opens its details. */
  showQuake(quake: QuakeModel): void {
    this.chosenQuake = quake;
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.leaflet.flyTo([quake.lat, quake.lng], QUAKE_ZOOM, { animate, duration: 1.2 });
    this.openQuakeDetails(quake);
  }

  /** Replaces the drawn hexagons with those that are in view and of an active color. */
  draw(
    hexagons: readonly HexagonModel[],
    resolution: number,
    activeColors: ReadonlySet<string>
  ): HexagonsInView {
    this.layer.clearLayers();
    this.closeTooltip();
    this.detailsOf = new WeakMap();

    const bounds = this.leaflet.getBounds();
    const shifts = worldShifts(bounds.getWest(), bounds.getEast());
    const inView = visibleHexagons(hexagons, shifts, vertex => bounds.contains(vertex));
    const visible = inView.filter(({ hexagon }) => activeColors.has(hexagon.color));

    for (const { hexagon, outlines } of visible) {
      for (const outline of outlines) {
        const polygon = L.polygon(outline, {
          color: hexagon.color,
          weight: 2,
          fillOpacity: FILL_OPACITY,
          renderer: this.renderer,
        }).addTo(this.layer);
        this.detailsOf.set(polygon, () => hexagonDetails(hexagon, resolution));
      }
    }
    if (visible.length) this.softenEdges(visible[0].outlines[0]);
    if (this.chosenQuake) this.openQuakeDetails(this.chosenQuake);

    return {
      visible: visible.length,
      byColor: countByColor(inView.map(({ hexagon }) => hexagon)),
    };
  }

  /** A button above the zoom buttons that goes back to the start view. */
  private addHomeButton(): void {
    const control = new L.Control({ position: 'bottomleft' });
    control.onAdd = () => {
      const bar = L.DomUtil.create('div', 'leaflet-bar');
      const button = L.DomUtil.create('button', 'home-button', bar);
      button.type = 'button';
      button.title = 'Back to the start view';
      button.setAttribute('aria-label', button.title);
      button.append('⌂');
      L.DomEvent.disableClickPropagation(bar);
      button.addEventListener('click', () => this.listener.onHome());
      return bar;
    };
    control.addTo(this.leaflet);
  }

  private listenToPointer(): void {
    this.layer.on('mousemove', event => this.openHexagonDetails(event as L.LeafletMouseEvent));
    this.layer.on('mouseout', () => this.closeTooltip());
    // A touch screen has no hover: a tap opens the details, a tap beside the hexagons closes them.
    this.layer.on('click', event => {
      L.DomEvent.stopPropagation(event);
      this.openHexagonDetails(event as L.LeafletMouseEvent);
    });
    this.leaflet.on('click', () => {
      this.chosenQuake = null;
      this.closeTooltip();
    });
  }

  private listenToMoves(): void {
    this.leaflet.on('zoomstart', () => (this.isZooming = true));
    this.leaflet.on('zoomend', () => this.listener.onZoom());
    this.leaflet.on('moveend', () => {
      if (this.movedByUser) this.listener.onMove();
      if (this.isZooming) {
        this.isZooming = false;
        return;
      }
      this.panEnd$.next();
    });
  }

  /**
   * Hexagons have soft edges: the canvas is blurred (styles.scss) in proportion to their size on
   * the screen, so small ones keep their shape and large ones still look soft.
   */
  private softenEdges(outline: [number, number][]): void {
    const [start, end] = outline.map(vertex => this.leaflet.latLngToContainerPoint(vertex));
    const blur = Math.min(5, Math.max(1.5, start.distanceTo(end) * 0.15));
    this.leaflet.getContainer().style.setProperty('--hexagon-blur', `${blur.toFixed(1)}px`);
  }

  /** Moves the shared tooltip to the cursor or tap and fills it with that hexagon. */
  private openHexagonDetails(event: L.LeafletMouseEvent): void {
    const details = this.detailsOf.get(event.propagatedFrom as L.Layer);
    if (!details) return;
    this.chosenQuake = null;
    this.openTooltip(event.latlng, details());
  }

  private openQuakeDetails(quake: QuakeModel): void {
    this.openTooltip([quake.lat, quake.lng], quakeDetails(quake));
  }

  private openTooltip(position: L.LatLngExpression, details: Details): void {
    this.tooltip.setLatLng(position).setContent(detailsElement(details));
    if (!this.leaflet.hasLayer(this.tooltip)) this.leaflet.openTooltip(this.tooltip);
  }

  private closeTooltip(): void {
    this.leaflet.closeTooltip(this.tooltip);
  }
}
