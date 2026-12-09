/** The part of the map view that is kept in the address bar, so a view can be shared. */
export interface MapUrlState {
  zoom?: number;
  center?: [lat: number, lng: number];
  /** Colors switched off in the filter, as `#RRGGBB` in upper case. */
  hidden: Set<string>;
}

const MAX_ZOOM = 18;
const HEX_COLOR = /^[0-9a-f]{6}$/i;

/** Reads `?z=7&c=22.5,41&hide=FF0000,00FF00`; values that are missing or invalid are left out. */
export function parseMapUrlState(search: string): MapUrlState {
  const params = new URLSearchParams(search);
  const state: MapUrlState = { hidden: new Set() };

  const zoom = Number(params.get('z') ?? NaN);
  if (Number.isInteger(zoom) && zoom >= 0 && zoom <= MAX_ZOOM) state.zoom = zoom;

  const [lat, lng] = (params.get('c') ?? '').split(',').map(part => Number(part || NaN));
  if (Math.abs(lat) <= 85 && Math.abs(lng) <= 180) state.center = [lat, lng];

  for (const color of (params.get('hide') ?? '').split(',')) {
    if (HEX_COLOR.test(color)) state.hidden.add('#' + color.toUpperCase());
  }
  return state;
}

/** Writes the state as a query string, without `hide` when every color is shown. */
export function formatMapUrlState(
  zoom: number,
  center: [lat: number, lng: number],
  hidden: Iterable<string>
): string {
  const params = new URLSearchParams({
    z: String(zoom),
    c: center.map(value => value.toFixed(4)).join(','),
  });
  const hide = [...hidden].map(color => color.replace('#', '').toUpperCase()).sort();
  if (hide.length) params.set('hide', hide.join(','));
  return '?' + params.toString().replaceAll('%2C', ',');
}
