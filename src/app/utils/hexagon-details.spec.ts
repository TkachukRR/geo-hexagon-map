import { HexagonModel } from '../models/hexagon.model';
import { detailsElement, hexagonDetails, quakeDetails } from './hexagon-details';

const hexagon: HexagonModel = { h3Index: 'abc', color: '#ff0000', regionId: 7, coordinates: [] };
const quake = { lat: 1, lng: 2, magnitude: 5, place: '', time: 0 };

describe('hexagon details', () => {
  it('describes a hexagon of the sample regions', () => {
    expect(hexagonDetails(hexagon, 3)).toEqual([
      ['Region', '7'],
      ['H3', 'abc'],
      ['Res', '3'],
      ['Color', '#ff0000'],
    ]);
  });

  it('describes the earthquakes of a hexagon by the strongest one', () => {
    expect(hexagonDetails({ ...hexagon, count: 2, strongest: quake }, 4)).toEqual([
      ['Earthquakes', '2'],
      ['Strongest', 'M5.0'],
      ['Place', 'unknown'],
      ['Time', '1 Jan 1970, 00:00 UTC'],
      ['H3', 'abc'],
      ['Res', '4'],
    ]);
  });

  it('shows values from the data as text, never as HTML', () => {
    const element = detailsElement(quakeDetails({ ...quake, place: '<img src=x>' }));

    expect(element.querySelector('img')).toBeNull();
    expect(element.textContent).toContain('Place: <img src=x>');
  });
});
