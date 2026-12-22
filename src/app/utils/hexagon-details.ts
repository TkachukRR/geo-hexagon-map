import { HexagonModel } from '../models/hexagon.model';
import { QuakeModel } from '../models/quake.model';
import { formatQuakeTime } from './quake-time';

/** Rows of the tooltip: label and value. */
export type Details = [label: string, value: string][];

/** What the tooltip says about a hexagon: its earthquakes, or its region in the sample data. */
export function hexagonDetails(hexagon: HexagonModel, resolution: number): Details {
  const cell: Details = [
    ['H3', hexagon.h3Index],
    ['Res', String(resolution)],
  ];
  if (!hexagon.strongest) {
    return [['Region', String(hexagon.regionId)], ...cell, ['Color', hexagon.color]];
  }
  return [
    ['Earthquakes', String(hexagon.count)],
    ...quakeDetails(hexagon.strongest, 'Strongest'),
    ...cell,
  ];
}

/** What the tooltip says about one earthquake. */
export function quakeDetails(
  { magnitude, place, time }: QuakeModel,
  magnitudeLabel = 'Magnitude'
): Details {
  return [
    [magnitudeLabel, `M${magnitude.toFixed(1)}`],
    ['Place', place || 'unknown'],
    ['Time', formatQuakeTime(time)],
  ];
}

/** Built from DOM nodes, not an HTML string, because the values come from the data. */
export function detailsElement(details: Details): HTMLElement {
  const content = document.createElement('div');
  details.forEach(([label, value], index) => {
    if (index) content.append(document.createElement('br'));
    const term = document.createElement('b');
    term.textContent = `${label}:`;
    content.append(term, ` ${value}`);
  });
  return content;
}
