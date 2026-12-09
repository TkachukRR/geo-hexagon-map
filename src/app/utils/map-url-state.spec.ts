import { formatMapUrlState, parseMapUrlState } from './map-url-state';

describe('parseMapUrlState', () => {
  it('reads zoom, center and hidden colors', () => {
    const state = parseMapUrlState('?z=8&c=22.5,41.25&hide=ff0000,00FF00');
    expect(state.zoom).toBe(8);
    expect(state.center).toEqual([22.5, 41.25]);
    expect([...state.hidden]).toEqual(['#FF0000', '#00FF00']);
  });

  it('returns an empty state for an empty query', () => {
    expect(parseMapUrlState('')).toEqual({ hidden: new Set() });
  });

  it('leaves out invalid values', () => {
    const state = parseMapUrlState('?z=99&c=95,41&hide=red,12345,<b>');
    expect(state).toEqual({ hidden: new Set() });
    expect(parseMapUrlState('?z=7.5&c=22').zoom).toBeUndefined();
    expect(parseMapUrlState('?c=22,').center).toBeUndefined();
    expect(parseMapUrlState('?c=abc,41').center).toBeUndefined();
  });
});

describe('formatMapUrlState', () => {
  it('writes zoom, a rounded center and sorted hidden colors', () => {
    expect(formatMapUrlState(7, [22.512345, 41], ['#ff0000', '#00FF00'])).toBe(
      '?z=7&c=22.5123,41.0000&hide=00FF00,FF0000'
    );
  });

  it('leaves out hide when every color is shown, and round-trips', () => {
    const search = formatMapUrlState(6, [22.5, 41], []);
    expect(search).toBe('?z=6&c=22.5000,41.0000');
    expect(parseMapUrlState(search)).toEqual({ zoom: 6, center: [22.5, 41], hidden: new Set() });
  });
});
