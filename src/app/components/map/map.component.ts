import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HexagonService } from '../../services/hexagon.service';

import * as L from 'leaflet';
import { Subject } from 'rxjs';
import { debounceTime, takeUntil } from 'rxjs/operators';
import { ColorFilterComponent } from '../color-filter/color-filter.component';
import { QuakeListComponent } from '../quake-list/quake-list.component';
import { InfoPanelComponent } from '../info-panel/info-panel.component';
import { DataSourceId, SOURCE_DESCRIPTIONS } from '../../constants/data-sources.constant';
import { HexagonModel } from '../../models/hexagon.model';
import { QuakeModel } from '../../models/quake.model';
import { RegionModel } from '../../models/region.model';
import {
  countByColor,
  resolutionForZoom,
  visibleHexagons,
  worldShifts,
} from '../../utils/hexagon-view';
import { formatQuakeTime } from '../../utils/quake-time';
import { formatMapUrlState, parseMapUrlState } from '../../utils/map-url-state';

/** Start view: the whole world, for the earthquake feed. */
const WORLD_CENTER: [number, number] = [20, 0];
const WORLD_ZOOM = 2;
/** A phone shows a third of the world: start at the western Pacific, where most quakes are. */
const PHONE_CENTER: [number, number] = [15, 140];
const PHONE_WIDTH = 600;
/** View of the fallback sample regions. */
const SAMPLE_CENTER: [number, number] = [22.5, 41.0];
const SAMPLE_ZOOM = 6;
/** Close enough to see where a quake from the list was. */
const QUAKE_ZOOM = 6;

/** Rows of the tooltip: label and value. */
type Details = [label: string, value: string][];

@Component({
  selector: 'app-map',
  imports: [ColorFilterComponent, InfoPanelComponent, QuakeListComponent],
  templateUrl: './map.component.html',
  styleUrl: './map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapComponent implements OnInit, OnDestroy {
  map!: L.Map;
  private hexagonLayer!: L.FeatureGroup;
  /** One tooltip for the whole layer, filled on hover, instead of one per hexagon. */
  private readonly tooltip = L.tooltip({ sticky: true, className: 'hex-tooltip' });
  /** The quake chosen in the list; its details stay open while the map moves to it. */
  private chosenQuake: QuakeModel | null = null;
  /** The hexagon behind each drawn polygon, for the tooltip. */
  private hexagonOf = new WeakMap<L.Layer, HexagonModel>();
  private renderer!: L.Canvas;
  readonly colors = signal<string[]>([]);
  /** Names of the filter layers by color, e.g. magnitude bands. */
  readonly labels = signal<ReadonlyMap<string, string>>(new Map());
  /** The source that answered; null until one has. */
  readonly source = signal<DataSourceId | null>(null);
  /** What the panel above the map says about the data. */
  readonly description = computed(() => {
    const source = this.source();
    return source
      ? SOURCE_DESCRIPTIONS[source]
      : { title: 'Loading map data…', text: '', link: '', linkText: '' };
  });
  private activeColors = new Set<string>();
  private resolution = 3;
  private hexagonOpacity = 0.6;
  private isZooming = false;
  /** False while the app itself moves the map, so that view is not written to the URL. */
  private followsUser = true;
  private readonly destroy$ = new Subject<void>();
  private readonly moveEnd$ = new Subject<void>();
  /** Hexagons of the current resolution: grows region by region while the data streams in. */
  private hexagons: HexagonModel[] = [];
  readonly isLoading = signal(false);
  /** Regions received so far, shown while loading. */
  readonly loadedRegions = signal(0);
  /** Megabytes of the source received so far, while loading. */
  readonly receivedMegabytes = signal(0);
  /** True while the worker computes a resolution that is not cached yet. */
  readonly isComputing = signal(false);
  readonly visibleCount = signal(0);
  readonly totalCount = signal(0);
  /** Hexagons in view per color, whether the color is active or not. */
  readonly countsInView = signal<ReadonlyMap<string, number>>(new Map());

  private readonly hexagonService = inject(HexagonService);
  readonly strongest = this.hexagonService.strongest;
  /** The view from the address bar, so a shared link opens the same map. */
  private readonly urlState = parseMapUrlState(location.search);
  /** Colors that start switched off, from the address bar. */
  readonly initiallyHidden: ReadonlySet<string> = this.urlState.hidden;

  ngOnInit(): void {
    this.initMap();
    this.loadData();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.map?.remove();
  }

  private initMap(): void {
    const zoom = this.urlState.zoom ?? WORLD_ZOOM;
    // The zoom buttons go to the bottom, so the description panel has the top.
    this.map = L.map('map', { zoomControl: false }).setView(
      this.urlState.center ?? worldCenter(),
      zoom
    );
    L.control.zoom({ position: 'bottomleft' }).addTo(this.map);
    this.addHomeButton();
    this.resolution = resolutionForZoom(zoom);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(this.map);

    this.renderer = L.canvas();
    this.hexagonLayer = L.featureGroup().addTo(this.map);
    this.hexagonLayer.on('mousemove', event => this.showTooltip(event as L.LeafletMouseEvent));
    this.hexagonLayer.on('mouseout', () => this.map.closeTooltip(this.tooltip));
    // A touch screen has no hover: a tap opens the details, a tap beside the hexagons closes them.
    this.hexagonLayer.on('click', event => {
      L.DomEvent.stopPropagation(event);
      this.showTooltip(event as L.LeafletMouseEvent);
    });
    this.map.on('click', () => {
      this.chosenQuake = null;
      this.map.closeTooltip(this.tooltip);
    });

    this.moveEnd$
      .pipe(debounceTime(150), takeUntil(this.destroy$))
      .subscribe(() => this.renderHexagons());

    this.map.on('zoomstart', () => {
      this.isZooming = true;
    });

    this.map.on('zoomend', () => {
      this.adjustHexagonResolution();
    });

    this.map.on('moveend', () => {
      if (this.followsUser) this.writeUrlState();
      if (this.isZooming) {
        this.isZooming = false;
        return;
      }
      this.moveEnd$.next();
    });
  }

  /** A button above the zoom buttons that goes back to the start view of the current data. */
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
      button.addEventListener('click', () => this.showStartView());
      return bar;
    };
    control.addTo(this.map);
  }

  private showStartView(): void {
    this.chosenQuake = null;
    if (this.source() === 'sample') this.map.setView(SAMPLE_CENTER, SAMPLE_ZOOM);
    else this.map.setView(worldCenter(), WORLD_ZOOM);
  }

  private loadData(): void {
    this.isLoading.set(true);
    const resolution = this.resolution;
    this.hexagonService
      .loadData(
        resolution,
        (region, hexagons) => this.addRegion(region, hexagons, resolution),
        bytes => this.receivedMegabytes.set(bytes / 1024 / 1024),
        source => this.useSource(source)
      )
      .finally(() => this.isLoading.set(false));
  }

  /**
   * A source answered. When it is the fallback after a failed one, what the failed one sent is
   * dropped, and without a view in the URL the map moves to the sample regions.
   */
  private useSource(source: DataSourceId): void {
    const previous = this.source();
    this.source.set(source);
    if (previous) {
      this.hexagons = [];
      this.colors.set([]);
      this.labels.set(new Map());
      this.loadedRegions.set(0);
      this.renderHexagons();
    }
    if (source === 'sample' && !this.urlState.center) {
      this.followsUser = false;
      this.map.setView(SAMPLE_CENTER, SAMPLE_ZOOM, { animate: false });
      this.followsUser = true;
    }
  }

  /** Shows a region as soon as the worker has converted it, without waiting for the rest. */
  private addRegion(region: RegionModel, hexagons: HexagonModel[], resolution: number): void {
    this.loadedRegions.update(count => count + 1);
    if (!this.colors().includes(region.color)) {
      this.colors.update(colors => [...colors, region.color]);
      const label = region.label;
      if (label) this.labels.update(labels => new Map(labels).set(region.color, label));
      if (!this.initiallyHidden.has(region.color.toUpperCase()))
        this.activeColors.add(region.color);
    }
    if (resolution !== this.resolution) return;
    this.hexagons = [...this.hexagons, ...hexagons];
    this.renderHexagons();
  }

  onActiveColorsChange(activeColors: Set<string>): void {
    this.activeColors = activeColors;
    this.renderHexagons();
    this.writeUrlState();
  }

  /** Keeps zoom, center and the switched-off colors in the address bar, without a history entry. */
  private writeUrlState(): void {
    // Panned past the edge of the world, the center is on one of its copies.
    const { lat, lng } = this.map.getCenter().wrap();
    const hidden = this.colors().filter(color => !this.activeColors.has(color));
    // Colors from the URL that have not arrived yet stay hidden.
    for (const color of this.initiallyHidden) {
      if (!this.colors().some(known => known.toUpperCase() === color)) hidden.push(color);
    }
    const search = formatMapUrlState(this.map.getZoom(), [lat, lng], hidden);
    history.replaceState(history.state, '', location.pathname + search + location.hash);
  }

  /** Draws the hexagons that are in view and of an active color. */
  private renderHexagons(): void {
    const hexagons = this.hexagons;
    this.hexagonLayer.clearLayers();
    this.map.closeTooltip(this.tooltip);
    this.hexagonOf = new WeakMap();

    const bounds = this.map.getBounds();
    const shifts = worldShifts(bounds.getWest(), bounds.getEast());
    const inView = visibleHexagons(hexagons, shifts, vertex => bounds.contains(vertex));
    const visible = inView.filter(({ hexagon }) => this.activeColors.has(hexagon.color));
    this.countsInView.set(countByColor(inView.map(({ hexagon }) => hexagon)));
    this.totalCount.set(hexagons.length);
    this.visibleCount.set(visible.length);

    for (const { hexagon, outlines } of visible) {
      for (const outline of outlines) {
        const polygon = L.polygon(outline, {
          color: hexagon.color,
          weight: 2,
          fillOpacity: this.hexagonOpacity,
          renderer: this.renderer,
        }).addTo(this.hexagonLayer);
        this.hexagonOf.set(polygon, hexagon);
      }
    }
    if (visible.length) this.softenEdges(visible[0].outlines[0]);
    if (this.chosenQuake) this.openQuakeDetails(this.chosenQuake);
  }

  /**
   * Hexagons have soft edges: the canvas is blurred (styles.scss) in proportion to their size on
   * the screen, so small ones keep their shape and large ones still look soft.
   */
  private softenEdges(outline: [number, number][]): void {
    const [start, end] = outline.map(vertex => this.map.latLngToContainerPoint(vertex));
    const blur = Math.min(5, Math.max(1.5, start.distanceTo(end) * 0.15));
    this.map.getContainer().style.setProperty('--hexagon-blur', `${blur.toFixed(1)}px`);
  }

  /** Moves the shared tooltip to the cursor or tap and fills it with that hexagon. */
  private showTooltip(event: L.LeafletMouseEvent): void {
    const hex = this.hexagonOf.get(event.propagatedFrom as L.Layer);
    if (!hex) return;
    this.chosenQuake = null;
    this.openTooltip(event.latlng, this.hexagonDetails(hex));
  }

  /** Moves the map to a quake from the list and opens its details. */
  showQuake(quake: QuakeModel): void {
    this.chosenQuake = quake;
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.map.flyTo([quake.lat, quake.lng], QUAKE_ZOOM, { animate, duration: 1.2 });
    this.openQuakeDetails(quake);
  }

  private openQuakeDetails(quake: QuakeModel): void {
    this.openTooltip([quake.lat, quake.lng], quakeDetails(quake));
  }

  private openTooltip(position: L.LatLngExpression, details: Details): void {
    this.tooltip.setLatLng(position).setContent(detailsElement(details));
    if (!this.map.hasLayer(this.tooltip)) this.map.openTooltip(this.tooltip);
  }

  private hexagonDetails(hex: HexagonModel): Details {
    const cell: Details = [
      ['H3', hex.h3Index],
      ['Res', String(this.resolution)],
    ];
    if (!hex.strongest) return [['Region', String(hex.regionId)], ...cell, ['Color', hex.color]];
    return [
      ['Earthquakes', String(hex.count)],
      ...quakeDetails(hex.strongest, 'Strongest'),
      ...cell,
    ];
  }

  private async adjustHexagonResolution(): Promise<void> {
    const resolution = resolutionForZoom(this.map.getZoom());
    if (resolution === this.resolution) {
      this.renderHexagons();
      return;
    }
    this.resolution = resolution;
    this.isComputing.set(true);
    const hexagons = await this.hexagonService.getHexagons(resolution);
    // A later zoom may have changed the resolution while this one was computed.
    if (resolution !== this.resolution) return;
    this.hexagons = hexagons;
    this.isComputing.set(false);
    this.renderHexagons();
  }
}

function worldCenter(): [number, number] {
  return innerWidth < PHONE_WIDTH ? PHONE_CENTER : WORLD_CENTER;
}

function quakeDetails({ magnitude, place, time }: QuakeModel, label = 'Magnitude'): Details {
  return [
    [label, `M${magnitude.toFixed(1)}`],
    ['Place', place || 'unknown'],
    ['Time', formatQuakeTime(time)],
  ];
}

/** Built from DOM nodes, not an HTML string, because the values come from the data. */
function detailsElement(details: Details): HTMLElement {
  const content = document.createElement('div');
  details.forEach(([label, value], index) => {
    if (index) content.append(document.createElement('br'));
    const term = document.createElement('b');
    term.textContent = `${label}:`;
    content.append(term, ` ${value}`);
  });
  return content;
}
