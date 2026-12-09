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
  private hexagonLayer!: L.LayerGroup;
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
    this.hexagonLayer = L.layerGroup().addTo(this.map);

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
      .loadData(resolution, (region, hexagons) => this.addRegion(region, hexagons, resolution))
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

    const bounds = this.map.getBounds();
    const allColors = new Set(this.colors());
    const inView = filterVisibleHexagons(hexagons, allColors, vertex => bounds.contains(vertex));
    const visible = inView.filter(hex => this.activeColors.has(hex.color));
    this.countsInView.set(countByColor(inView));
    this.totalCount.set(hexagons.length);
    this.visibleCount.set(visible.length);

    visible.forEach(hex => {
      L.polygon(hex.coordinates, {
        color: hex.color,
        fillOpacity: this.hexagonOpacity,
        renderer: this.renderer,
      })
        .bindTooltip(
          `<b>Region:</b> ${hex.regionId}<br><b>H3:</b> ${hex.h3Index}<br><b>Res:</b> ${this.resolution}<br><b>Color:</b> ${hex.color}`,
          { sticky: true }
        )
        .addTo(this.hexagonLayer);
    });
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
