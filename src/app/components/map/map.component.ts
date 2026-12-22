import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  DataSourceId,
  FAILURE_DESCRIPTION,
  LOADING_DESCRIPTION,
  SOURCE_DESCRIPTIONS,
} from '../../constants/data-sources.constant';
import { HexagonModel } from '../../models/hexagon.model';
import { QuakeModel } from '../../models/quake.model';
import { RegionModel } from '../../models/region.model';
import { HexagonService } from '../../services/hexagon.service';
import { resolutionForZoom } from '../../utils/hexagon-view';
import { formatMapUrlState, parseMapUrlState } from '../../utils/map-url-state';
import { ColorFilterComponent } from '../color-filter/color-filter.component';
import { InfoPanelComponent } from '../info-panel/info-panel.component';
import { QuakeListComponent } from '../quake-list/quake-list.component';
import { HexagonMap, MapView } from './hexagon-map';

/** Start view: the whole world, for the earthquake feed. */
const WORLD_VIEW: MapView = { center: [20, 0], zoom: 2 };
/** A phone shows a third of the world: start at the western Pacific, where most quakes are. */
const PHONE_VIEW: MapView = { center: [15, 140], zoom: 2 };
const PHONE_WIDTH = 600;
/** View of the fallback sample regions. */
const SAMPLE_VIEW: MapView = { center: [22.5, 41], zoom: 6 };

/** The page: loads the hexagons for the zoom level, and connects the map, the panel and the filter. */
@Component({
  selector: 'app-map',
  imports: [ColorFilterComponent, InfoPanelComponent, QuakeListComponent],
  templateUrl: './map.component.html',
  styleUrl: './map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapComponent implements OnInit, OnDestroy {
  private readonly hexagonService = inject(HexagonService);
  readonly strongest = this.hexagonService.strongest;

  /** The source that answered; null until one has. */
  readonly source = signal<DataSourceId | null>(null);
  /** What the panel above the map says about the data. */
  readonly description = computed(() => {
    if (this.loadFailed() && !this.colors().length) return FAILURE_DESCRIPTION;
    const source = this.source();
    return source ? SOURCE_DESCRIPTIONS[source] : LOADING_DESCRIPTION;
  });

  readonly isLoading = signal(false);
  /** True when no source could be loaded, or the connection broke after the first regions. */
  readonly loadFailed = signal(false);
  /** Regions received so far, shown while loading. */
  readonly loadedRegions = signal(0);
  /** Megabytes of the source received so far, while loading. */
  readonly receivedMegabytes = signal(0);
  /** True while the worker computes a resolution that is not cached yet. */
  readonly isComputing = signal(false);

  readonly colors = signal<string[]>([]);
  /** Names of the filter layers by color, e.g. magnitude bands. */
  readonly labels = signal<ReadonlyMap<string, string>>(new Map());
  readonly visibleCount = signal(0);
  readonly totalCount = signal(0);
  /** Hexagons in view per color, whether the color is active or not. */
  readonly countsInView = signal<ReadonlyMap<string, number>>(new Map());

  /** The view from the address bar, so a shared link opens the same map. */
  private readonly urlState = parseMapUrlState(location.search);
  /** Colors that start switched off, from the address bar. */
  readonly initiallyHidden: ReadonlySet<string> = this.urlState.hidden;

  map!: HexagonMap;
  private activeColors = new Set<string>();
  private resolution = 3;
  /** Hexagons of the current resolution: grows region by region while the data streams in. */
  private hexagons: HexagonModel[] = [];

  ngOnInit(): void {
    const start = startView();
    const zoom = this.urlState.zoom ?? start.zoom;
    this.resolution = resolutionForZoom(zoom);
    this.map = new HexagonMap(
      'map',
      { center: this.urlState.center ?? start.center, zoom },
      {
        onZoom: () => this.updateResolution(),
        onMove: () => this.writeUrlState(),
        onPanEnd: () => this.drawHexagons(),
        onHome: () => this.map.show(this.source() === 'sample' ? SAMPLE_VIEW : startView()),
      }
    );
    this.loadData();
  }

  ngOnDestroy(): void {
    this.map?.destroy();
  }

  onActiveColorsChange(activeColors: Set<string>): void {
    this.activeColors = activeColors;
    this.drawHexagons();
    this.writeUrlState();
  }

  /** Moves the map to a quake from the list and opens its details. */
  showQuake(quake: QuakeModel): void {
    this.map.showQuake(quake);
  }

  private async loadData(): Promise<void> {
    this.isLoading.set(true);
    const resolution = this.resolution;
    const regions = await this.hexagonService.loadData(resolution, {
      onSource: source => this.useSource(source),
      onProgress: bytes => this.receivedMegabytes.set(bytes / 1024 / 1024),
      onRegion: (region, hexagons) => this.addRegion(region, hexagons, resolution),
    });
    this.isLoading.set(false);
    this.loadFailed.set(!regions.length);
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
      this.drawHexagons();
    }
    if (source === 'sample' && !this.urlState.center) this.map.jumpTo(SAMPLE_VIEW);
  }

  /** Shows a region as soon as the worker has converted it, without waiting for the rest. */
  private addRegion(region: RegionModel, hexagons: HexagonModel[], resolution: number): void {
    this.loadedRegions.update(count => count + 1);
    this.addColor(region);
    if (resolution !== this.resolution) return;
    this.hexagons = [...this.hexagons, ...hexagons];
    this.drawHexagons();
  }

  private addColor({ color, label }: RegionModel): void {
    if (this.colors().includes(color)) return;
    this.colors.update(colors => [...colors, color]);
    if (label) this.labels.update(labels => new Map(labels).set(color, label));
    if (!this.initiallyHidden.has(color.toUpperCase())) this.activeColors.add(color);
  }

  /** After a zoom: gets the hexagons of the new resolution, or redraws when it is the same. */
  private async updateResolution(): Promise<void> {
    const resolution = resolutionForZoom(this.map.zoom);
    if (resolution !== this.resolution) {
      this.resolution = resolution;
      this.isComputing.set(true);
      const hexagons = await this.hexagonService.getHexagons(resolution);
      // A later zoom may have changed the resolution while this one was computed.
      if (resolution !== this.resolution) return;
      this.hexagons = hexagons;
      this.isComputing.set(false);
    }
    this.drawHexagons();
  }

  private drawHexagons(): void {
    const inView = this.map.draw(this.hexagons, this.resolution, this.activeColors);
    this.totalCount.set(this.hexagons.length);
    this.visibleCount.set(inView.visible);
    this.countsInView.set(inView.byColor);
  }

  /** Keeps zoom, center and the switched-off colors in the address bar, without a history entry. */
  private writeUrlState(): void {
    const hidden = this.colors().filter(color => !this.activeColors.has(color));
    // Colors from the URL that have not arrived yet stay hidden.
    for (const color of this.initiallyHidden) {
      if (!this.colors().some(known => known.toUpperCase() === color)) hidden.push(color);
    }
    const search = formatMapUrlState(this.map.zoom, this.map.center, hidden);
    history.replaceState(history.state, '', location.pathname + search + location.hash);
  }
}

function startView(): MapView {
  return innerWidth < PHONE_WIDTH ? PHONE_VIEW : WORLD_VIEW;
}
