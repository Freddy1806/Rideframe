// The phone's side of route planning and navigation (20.12.): calls to our server (tools/nav-api.mjs), street maneuvers
// for imported routes, the reroute, and map tiles along a route loaded ahead for riding without signal.
import { account } from './account.js';
import { encodePolyline } from './polyline.js';
import { alignMan, rejoinTarget, splice, corridorPlan } from './navguide.js';
import { TILES, LABELS, NAV_CACHE, tileUrl } from './maptiles.js';

export const signedIn = () => !!account()?.token;
export class NavFail extends Error { constructor(m, status = 0) { super(m); this.status = status; } }
/** one call to /api/nav/<op>; 429 waits a second once */
export async function nav(op, { body, query, signal } = {}, retry = true) {
  if (!signedIn()) throw new NavFail('Sign in to plan routes.', 401);
  let r;
  try { r = await fetch('/api/nav/' + op + (query ? '?' + new URLSearchParams(query) : ''), { method: body ? 'POST' : 'GET', cache: 'no-store', signal, headers: { 'Content-Type': 'application/json', 'X-RF-Token': account()?.token || '' }, body: body ? JSON.stringify(body) : undefined }); }
  catch (e) { if (e?.name === 'AbortError') throw e; throw new NavFail(navigator.onLine === false ? 'No connection.' : 'Server is not answering.'); }
  if (r.status === 429 && retry) { await new Promise(x => setTimeout(x, 1100)); return nav(op, { body, query, signal }, false); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new NavFail(j.error || 'Server is not answering.', r.status); return j;
}
export const online = () => navigator.onLine !== false;

/** street maneuvers for a route that has only its line (file, Komoot, Strava, a past ride): the server matches the line
 *  to the street map. True when the route got them; false = it keeps the turns from its shape (works offline too). */
export async function ensureMan(r, save) {
  if (r.man?.length || !signedIn() || !online() || (r.manTried && Date.now() - r.manTried < 6e5)) return !!r.man?.length;
  r.manTried = Date.now();
  try { const j = await nav('match', { body: { line: encodePolyline(r.pts.map(p => [p[0], p[1]])), profile: r.profile || 'bike' } });
    const m = alignMan(r.pts, j.man || []); if (m.length < 2 && r.len > 2000) return false; r.man = m; r.manSrc = 'street'; delete r.manTried; await save?.(); return true; }
  catch { return false; }
}
/** off route: a way from here back onto the route AHEAD, the rest of the route kept. -> the new route to follow */
export async function reroute(g, base, pos) {
  const j = rejoinTarget(g.pts, g.cum, g.along, pos);
  const res = await nav('route', { body: { wps: [pos, j.pt], profile: base.profile || 'bike' } });
  return splice({ ...base, pts: g.pts, man: g.man }, res.route, j.at);
}

/** map tiles along the route (both layers, this theme) into the offline cache (VERIFY: Esri sends CORS headers, so no opaque
 *  answers that cost storage quota; a failed tile is left out). -> { n, ok } or { skip: 'long' } */
export async function preloadTiles(r, onStep) {
  if (!online() || typeof caches === 'undefined') return null;
  const plan = corridorPlan(r.pts, { cap: 1500, layers: 2 }); if (!plan) return { skip: 'long' };
  const c = await caches.open(NAV_CACHE), tpl = [TILES(), LABELS()], urls = [];
  for (const [z, x, y] of plan.tiles) for (const t of tpl) urls.push(tileUrl(t, z, x, y));
  let ok = 0, done = 0, i = 0;
  const work = async () => { while (i < urls.length) { const u = urls[i++];
    try { if (await c.match(u)) ok++; else { const res = await fetch(u, { mode: 'cors', credentials: 'omit' }); if (res.ok) { await c.put(u, res); ok++; } } } catch {}
    done++; if (done % 25 === 0) onStep?.(done, urls.length); } };
  await Promise.all([...Array(6)].map(work));
  return { n: urls.length, ok, z: plan.zooms.at(-1), theme: document.documentElement.dataset.theme || 'dark', at: Date.now() };
}
