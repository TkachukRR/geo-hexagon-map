import {
  MAGNITUDE_BANDS,
  QuakeFeatureModel,
  quakeHexagons,
  strongestQuakes,
  toQuakePoint,
} from '../geo/earthquakes';
import { HexagonModel } from '../models/hexagon.model';
import { QuakeModel } from '../models/quake.model';
import { PostToApp } from './hexagon-worker.messages';
import { SourceHandler } from './source-handler';

/** How many of the strongest quakes are listed. */
const STRONGEST_LIMIT = 5;

/**
 * Points: the events are collected while streaming, then grouped into hexagons and posted per
 * magnitude band. Another resolution is grouped again, which takes milliseconds.
 */
export class QuakeHandler implements SourceHandler {
  readonly shown = false;
  private readonly quakes: QuakeModel[] = [];

  constructor(
    private readonly resolution: number,
    private readonly post: PostToApp
  ) {}

  add(featureText: string): void {
    const quake = toQuakePoint(JSON.parse(featureText) as QuakeFeatureModel);
    if (quake) this.quakes.push(quake);
  }

  finish(): void {
    if (!this.quakes.length) throw new Error('No events in the feed');
    this.post({ type: 'strongest', quakes: strongestQuakes(this.quakes, STRONGEST_LIMIT) });

    const hexagons = quakeHexagons(this.quakes, this.resolution);
    const bands = MAGNITUDE_BANDS.map(({ id, color, label }) => ({ id, color, label }));
    for (const band of bands) {
      this.post({
        type: 'region',
        region: band,
        resolution: this.resolution,
        hexagons: hexagons.filter(hexagon => hexagon.regionId === band.id),
      });
    }
    this.post({ type: 'loaded', regions: bands });
  }

  async hexagons(resolution: number): Promise<HexagonModel[]> {
    return quakeHexagons(this.quakes, resolution);
  }
}
