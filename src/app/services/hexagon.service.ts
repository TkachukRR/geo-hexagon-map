import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { cellToBoundary } from 'h3-js';
import { DATA_URL } from '../constants/url-data.constant';
import { HexagonModel } from '../models/hexagon.model';
import { HexagonDatasetModel, RegionCellsModel } from '../models/hexagon-dataset.model';

@Service()
export class HexagonService {
  private readonly http = inject(HttpClient);
  private regions: RegionCellsModel[] = [];
  /** Hexagons with their boundaries, built once per resolution on first use. */
  private readonly hexagonCache = new Map<number, HexagonModel[]>();

  /** Loads the precomputed cells. Resolves to the regions, or to [] when the request fails. */
  async loadData(): Promise<RegionCellsModel[]> {
    try {
      const dataset = await firstValueFrom(this.http.get<HexagonDatasetModel>(DATA_URL));
      this.regions = dataset.regions;
      this.hexagonCache.clear();
      return this.regions;
    } catch (error) {
      console.error('Error loading data:', error);
      return [];
    }
  }

  /** Every hexagon of the loaded regions at this resolution, as [lat, lng] polygons for Leaflet. */
  getHexagons(resolution: number): HexagonModel[] {
    let hexagons = this.hexagonCache.get(resolution);
    if (!hexagons) {
      hexagons = this.regions.flatMap(region =>
        (region.cells[resolution] ?? []).map(h3Index => ({
          coordinates: cellToBoundary(h3Index),
          color: region.color,
          h3Index,
          regionId: region.id,
        }))
      );
      this.hexagonCache.set(resolution, hexagons);
    }
    return hexagons;
  }
}
