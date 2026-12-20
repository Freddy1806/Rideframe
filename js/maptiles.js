// The map tiles of the phone app, in ONE place (20.12.). Esri's grey canvas without a key (16.11.: CARTO started answering
// every tile with an "API KEY REQUIRED" image), and for planning and navigating Esri's matching label layer on top, so
// street and place names show. Same host for both: the service worker (sw.js) keeps tiles of this host for offline use,
// and the corridor along a route is loaded ahead into NAV_CACHE (js/navapi.js). Never tile.openstreetmap.org: its policy
// forbids loading ahead.
export const TILE_HOST = 'server.arcgisonline.com';
const T = (layer, dark) => `https://${TILE_HOST}/ArcGIS/rest/services/Canvas/World_${dark ? 'Dark' : 'Light'}_Gray_${layer}/MapServer/tile/{z}/{y}/{x}`;
const dark = () => document.documentElement.dataset.theme !== 'light';
/** the grey base map (dark or light theme) */
export const TILES = () => T('Base', dark());
/** street and place names over it (VERIFY: the Canvas *_Gray_Reference layer names, not reachable from the sandbox) */
export const LABELS = () => T('Reference', dark());
export const ATTR = 'Esri, HERE, Garmin, © OpenStreetMap';
export const NATIVE_MAX = 16; // the canvas tiles exist up to zoom 16; closer ones are scaled up
/** the cache for tiles loaded ahead along routes (sw.js answers from it first and never deletes it) */
export const NAV_CACHE = 'rf-navtiles-1';
export const tileUrl = (tpl, z, x, y) => tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
