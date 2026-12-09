import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { HexagonService } from '../../services/hexagon.service';

import * as L from 'leaflet';
import { Subject } from 'rxjs';
import { debounceTime, takeUntil } from 'rxjs/operators';
import { ColorFilterComponent } from '../color-filter/color-filter.component';
import { HexagonModel } from '../../models/hexagon.model';
import { RegionModel } from '../../models/region.model';
import { countByColor, filterVisibleHexagons, resolutionForZoom } from '../../utils/hexagon-view';

@Component({
  selector: 'app-map',
  imports: [ColorFilterComponent],
  templateUrl: './map.component.html',
  styleUrl: './map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapComponent implements OnInit, OnDestroy {
  map!: L.Map;
  private hexagonLayer!: L.FeatureGroup;
  /** One tooltip for the whole layer, filled on hover, instead of one per hexagon. */
  private readonly tooltip = L.tooltip({ sticky: true });
  /** The hexagon behind each drawn polygon, for the tooltip. */
  private hexagonOf = new WeakMap<L.Layer, HexagonModel>();
  private renderer!: L.Canvas;
  readonly colors = signal<string[]>([]);
  private activeColors = new Set<string>();
  private resolution = 3;
  private hexagonOpacity = 0.5;
  private isZooming = false;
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
    this.map = L.map('map').setView([22.5, 41.0], 6);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(this.map);

    this.renderer = L.canvas();
    this.hexagonLayer = L.featureGroup().addTo(this.map);
    this.hexagonLayer.on('mousemove', event => this.showTooltip(event as L.LeafletMouseEvent));
    this.hexagonLayer.on('mouseout', () => this.map.closeTooltip(this.tooltip));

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
      if (this.isZooming) {
        this.isZooming = false;
        return;
      }
      this.moveEnd$.next();
    });
  }

  private loadData(): void {
    this.isLoading.set(true);
    const resolution = this.resolution;
    this.hexagonService
      .loadData(
        resolution,
        (region, hexagons) => this.addRegion(region, hexagons, resolution),
        bytes => this.receivedMegabytes.set(bytes / 1024 / 1024)
      )
      .finally(() => this.isLoading.set(false));
  }

  /** Shows a region as soon as the worker has converted it, without waiting for the rest. */
  private addRegion(region: RegionModel, hexagons: HexagonModel[], resolution: number): void {
    this.loadedRegions.update(count => count + 1);
    if (!this.colors().includes(region.color)) {
      this.colors.update(colors => [...colors, region.color]);
      this.activeColors.add(region.color);
    }
    if (resolution !== this.resolution) return;
    this.hexagons = [...this.hexagons, ...hexagons];
    this.renderHexagons();
  }

  onActiveColorsChange(activeColors: Set<string>): void {
    this.activeColors = activeColors;
    this.renderHexagons();
  }

  /** Draws the hexagons that are in view and of an active color. */
  private renderHexagons(): void {
    const hexagons = this.hexagons;
    this.hexagonLayer.clearLayers();
    this.map.closeTooltip(this.tooltip);
    this.hexagonOf = new WeakMap();

    const bounds = this.map.getBounds();
    const allColors = new Set(this.colors());
    const inView = filterVisibleHexagons(hexagons, allColors, vertex => bounds.contains(vertex));
    const visible = inView.filter(hex => this.activeColors.has(hex.color));
    this.countsInView.set(countByColor(inView));
    this.totalCount.set(hexagons.length);
    this.visibleCount.set(visible.length);

    visible.forEach(hex => {
      const polygon = L.polygon(hex.coordinates, {
        color: hex.color,
        fillOpacity: this.hexagonOpacity,
        renderer: this.renderer,
      }).addTo(this.hexagonLayer);
      this.hexagonOf.set(polygon, hex);
    });
  }

  /** Moves the shared tooltip to the cursor and fills it with the hovered hexagon. */
  private showTooltip(event: L.LeafletMouseEvent): void {
    const hex = this.hexagonOf.get(event.propagatedFrom as L.Layer);
    if (!hex) return;
    this.tooltip.setLatLng(event.latlng).setContent(this.tooltipContent(hex));
    if (!this.map.hasLayer(this.tooltip)) this.map.openTooltip(this.tooltip);
  }

  /** Built from DOM nodes, not an HTML string, because the values come from the data. */
  private tooltipContent(hex: HexagonModel): HTMLElement {
    const content = document.createElement('div');
    const rows: [string, string][] = [
      ['Region', String(hex.regionId)],
      ['H3', hex.h3Index],
      ['Res', String(this.resolution)],
      ['Color', hex.color],
    ];
    rows.forEach(([label, value], index) => {
      if (index) content.append(document.createElement('br'));
      const term = document.createElement('b');
      term.textContent = `${label}:`;
      content.append(term, ` ${value}`);
    });
    return content;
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
