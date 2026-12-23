// Route planning and navigation for the phone (20.12., js/routespage.js, js/planner.js, js/navui.js). The phone only talks
// to this server; the outside services sit behind it (parsing: tools/nav-providers.mjs), so one can be swapped in one place.
// Signed in only (X-RF-Token, like the watch config). Fair use towards the free services: per account 1 request a second
// (burst 5), all accounts together 3 a second (burst 10), answers kept 15 min in memory (keyed by rounded coordinates), a
// plain User-Agent without any personal data, 12 s timeout, readable errors.
//   GET  /api/nav/search?q=…&lat=&lon=           -> { places: [{ name, sub, lat, lon, kind }] }
//   GET  /api/nav/reverse?lat=&lon=              -> { place }
//   POST /api/nav/route  { wps: [[lat, lon, 1?]…] (1 = a stop: the end of a stage), profile: road|gravel|bike, round? } -> { route: { pts, man, legs, len, time } }
//   POST /api/nav/match  { line: polyline6 } | { pts } , profile?  -> { man, len }  (maneuvers of an imported line)
//   POST /api/nav/komoot { url }                 -> { name, pts }
// Hosts (env): NAV_VALHALLA (https://valhalla1.openstreetmap.de, FOSSGIS), NAV_PHOTON (https://photon.komoot.io), NAV_KOMOOT (https://www.komoot.com)
import { accountOf, shared } from './accounts-api.mjs';
import { decodePolyline } from '../js/polyline.js';
import { NavError, routeBody, traceBody, heightBody, parseValhalla, heightsOnto, searchUrl, reverseUrl, parsePhoton, komootLink, komootUrl, komootPageUrl, parseKomoot, KOMOOT_PRIVATE } from './nav-providers.mjs';

const { send, body } = shared;
const HOST = { valhalla: process.env.NAV_VALHALLA || 'https://valhalla1.openstreetmap.de', photon: process.env.NAV_PHOTON || 'https://photon.komoot.io', komoot: process.env.NAV_KOMOOT || 'https://www.komoot.com' };
const UA = 'RIDEFRAME (private app)', TIMEOUT = +process.env.NAV_TIMEOUT_MS || 12000, TTL = 15 * 60e3;

// ---- fair use: token buckets ----
const buckets = new Map();
export function take(key, rate, burst, now = Date.now()) {
  let b = buckets.get(key); if (!b) { b = { t: burst, at: now }; buckets.set(key, b); }
  b.t = Math.min(burst, b.t + (now - b.at) / 1000 * rate); b.at = now;
  if (buckets.size > 5000) for (const [k, v] of buckets) if (now - v.at > 36e5) buckets.delete(k);
  if (b.t < 1) return false; b.t -= 1; return true;
}
const cache = new Map();
const cached = async (key, fn) => { const c = cache.get(key); if (c && Date.now() - c.at < TTL) return c.v; const v = await fn(); cache.set(key, { at: Date.now(), v }); if (cache.size > 400) cache.delete(cache.keys().next().value); return v; };
export const navStats = { calls: 0 }; // outside calls made (tests)

async function call(url, { method = 'GET', json, accept = 'application/json', raw = false } = {}) {
  navStats.calls++;
  let r;
  try { r = await fetch(url, { method, headers: { 'User-Agent': UA, Accept: accept, ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : undefined, signal: AbortSignal.timeout(TIMEOUT), redirect: 'follow' }); }
  catch (e) { throw new NavError(e?.name === 'TimeoutError' ? 'The service is not answering. Try again in a moment.' : 'The service cannot be reached right now.', 504); }
  const text = await r.text(); if (text.length > 8e6) throw new NavError('The answer was too large.');
  if (raw) return { status: r.status, text, type: r.headers.get('content-type') || '' };
  let j = null; try { j = JSON.parse(text); } catch {}
  if (!r.ok && !j) throw new NavError(r.status === 429 ? 'The service is busy. Try again in a moment.' : `The service answered ${r.status}.`, r.status === 429 ? 503 : 502);
  return { status: r.status, j };
}
const R5 = v => (+v).toFixed(5);

export async function planRoute(wps, profile = 'bike', round = false) {
  const b = routeBody(wps, profile, round), key = 'r:' + profile + ':' + b.locations.map(l => R5(l.lat) + ',' + R5(l.lon) + (l.type === 'break' ? 'b' : '')).join(';'); // 23.12.: a stop (break) is another route than a shaping point there
  return cached(key, async () => {
    const { j } = await call(HOST.valhalla + '/route', { method: 'POST', json: b });
    const r = parseValhalla(j);
    if (r.pts.some(p => p[2] == null) && r.pts.length <= 4000) { // no heights in the answer: ask /height once (VERIFY with a real answer without elevation)
      try { const h = await call(HOST.valhalla + '/height', { method: 'POST', json: heightBody(r.pts) }); r.pts = heightsOnto(r.pts, h.j); } catch {}
    }
    return r;
  });
}
export async function matchLine(pts, profile = 'bike') {
  const b = traceBody(pts, profile);
  return cached('m:' + profile + ':' + b.encoded_polyline, async () => { const { j } = await call(HOST.valhalla + '/trace_route', { method: 'POST', json: b }); const r = parseValhalla(j); return { man: r.man, len: r.len }; });
}
export async function search(q, near) {
  q = String(q || '').trim(); if (q.length < 2) return [];
  return cached('s:' + q.toLowerCase() + ':' + (near ? (+near[0]).toFixed(2) + ',' + (+near[1]).toFixed(2) : ''), async () => parsePhoton((await call(searchUrl(HOST.photon, q, near))).j));
}
export async function reverse(p) { return cached('v:' + R5(p[0]) + ',' + R5(p[1]), async () => parsePhoton((await call(reverseUrl(HOST.photon, p))).j)[0] || null); }
export async function komoot(url) {
  const k = komootLink(url); if (!k) throw new NavError('Paste a Komoot tour link (komoot.com/tour/…).', 400);
  return cached('k:' + k.id + ':' + (k.token || ''), async () => {
    const a = await call(komootUrl(HOST.komoot, k), { raw: true });
    if (a.status === 401 || a.status === 403) throw new NavError(KOMOOT_PRIVATE, 403);
    if (a.status === 404) throw new NavError('This Komoot tour does not exist (any more).', 404);
    if (a.status >= 200 && a.status < 300) { try { return parseKomoot(a.text); } catch (e) { if (e.status === 403) throw e; } }
    const p = await call(komootPageUrl(HOST.komoot, k), { raw: true, accept: 'text/html' }); // fallback: the tour page with its embedded data
    if (p.status === 401 || p.status === 403) throw new NavError(KOMOOT_PRIVATE, 403);
    if (p.status === 404) throw new NavError('This Komoot tour does not exist (any more).', 404);
    return parseKomoot(p.text);
  });
}

const num = v => v != null && v !== '' && Number.isFinite(+v) ? +v : null;
export async function navApi(req, res, path) {
  if (!path.startsWith('/api/nav/')) return false;
  const me = await accountOf(req); if (!me) return send(res, 401, { error: 'Sign in to plan and navigate routes.' });
  if (!take('u:' + me.key, 1, 5) || !take('all', 3, 10)) return send(res, 429, { error: 'Too many requests. Wait a second.' });
  const op = path.slice('/api/nav/'.length), m = req.method, q = new URL(req.url, 'http://x').searchParams;
  try {
    if (op === 'search' && m === 'GET') { const near = num(q.get('lat')) != null && num(q.get('lon')) != null ? [num(q.get('lat')), num(q.get('lon'))] : null; return send(res, 200, { places: await search(q.get('q'), near) }); }
    if (op === 'reverse' && m === 'GET') { const p = [num(q.get('lat')), num(q.get('lon'))]; if (p.some(x => x == null)) return send(res, 400, { error: 'lat / lon needed.' }); return send(res, 200, { place: await reverse(p) }); }
    if (m !== 'POST') return send(res, op.match(/^(route|match|komoot|search|reverse)$/) ? 405 : 404, { error: 'unknown' });
    const b = await body(req, 400e3).catch(() => null); if (!b || typeof b !== 'object') return send(res, 400, { error: 'Bad request.' });
    if (op === 'route') return send(res, 200, { route: await planRoute(b.wps, b.profile, !!b.round) });
    if (op === 'match') { const pts = typeof b.line === 'string' ? decodePolyline(b.line, 6) : Array.isArray(b.pts) ? b.pts : []; if (pts.length > 5000) return send(res, 400, { error: 'The line is too long.' });
      return send(res, 200, await matchLine(pts, b.profile)); }
    if (op === 'komoot') return send(res, 200, await komoot(b.url));
    return send(res, 404, { error: 'unknown' });
  } catch (e) {
    if (e instanceof NavError) return send(res, e.status || 502, { error: e.message });
    console.log('nav:', e?.message || e); return send(res, 500, { error: 'Something went wrong.' });
  }
}
