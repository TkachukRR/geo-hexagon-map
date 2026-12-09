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
import { FeatureModel } from '../../models/feature.model';
import { HexagonModel } from '../../models/hexagon.model';
import { ColorFilterComponent } from '../color-filter/color-filter.component';
import { filterVisibleHexagons, resolutionForZoom, uniqueColors } from '../../utils/hexagon-view';

@Component({
  selector: 'app-map',
  imports: [ColorFilterComponent],
  templateUrl: './map.component.html',
  styleUrl: './map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapComponent implements OnInit, OnDestroy {
  map!: L.Map;
  private convertedData: FeatureModel[] = [];
  private hexagonLayer!: L.LayerGroup;
  private renderer!: L.Canvas;
  readonly colors = signal<string[]>([]);
  private activeColors = new Set<string>();
  private resolution = 3;
  private hexagonOpacity = 0.5;
  private isZooming = false;
  private readonly destroy$ = new Subject<void>();
  private readonly moveEnd$ = new Subject<void>();
  readonly isLoading = signal(false);
  readonly visibleCount = signal(0);
  readonly totalCount = signal(0);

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
      .subscribe(() => this.updateHexagons());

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
    this.hexagonService
      .loadData()
      .then((data: FeatureModel[]) => {
        this.convertedData = data;
        const colors = uniqueColors(data);
        this.colors.set(colors);
        this.activeColors = new Set(colors);
        this.updateHexagons();
      })
      .finally(() => {
        this.isLoading.set(false);
      });
  }

  onActiveColorsChange(activeColors: Set<string>): void {
    this.activeColors = activeColors;
    this.addHexagonsToMap(this.hexagonService.getCachedHexagons(this.resolution));
  }

  private addHexagonsToMap(hexagons: HexagonModel[]): void {
    this.hexagonLayer.clearLayers();

    const bounds = this.map.getBounds();
    const visible = filterVisibleHexagons(hexagons, this.activeColors, vertex =>
      bounds.contains(vertex)
    );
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

  private adjustHexagonResolution(): void {
    const zoomLevel = this.map.getZoom();
    const newResolution = resolutionForZoom(zoomLevel);

    if (newResolution !== this.resolution) {
      this.resolution = newResolution;
      this.updateHexagons();
    } else {
      this.addHexagonsToMap(this.hexagonService.getCachedHexagons(this.resolution));
    }
  }

  private async updateHexagons(): Promise<void> {
    this.isLoading.set(true);

    try {
      const hexagons = await this.hexagonService.convertPolygonsToHexagons(
        this.convertedData,
        this.resolution
      );
      this.addHexagonsToMap(hexagons);
    } catch (error) {
      console.error('Error updating hexagons:', error);
    } finally {
      this.isLoading.set(false);
    }
  }
}
