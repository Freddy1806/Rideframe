// The outside services behind route planning and navigation (20.12.), as pure functions: request bodies / URLs and the
// parsing of their answers into RIDEFRAME's own shapes. The only place that knows the providers, so one can be swapped
// here without touching the phone. HTTP, limits and caching: tools/nav-api.mjs. Tests: tools/nav-test.mjs with the real
// sample answers in tools/fixtures/nav/.
//   Valhalla (routing, maneuvers, map matching, heights)  https://valhalla.github.io/valhalla/api/
//   Photon (place search, Komoot's open geocoder)          https://photon.komoot.io
//   Komoot tours (unofficial, public or shared tours only)
import { decodePolyline, encodePolyline } from '../js/polyline.js';

const R_E = 6371008.8, rad = x => x * Math.PI / 180;
const dist = (a, b) => { const dl = rad(b[0] - a[0]), dn = rad(b[1] - a[1]), x = Math.sin(dl / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dn / 2) ** 2; return 2 * R_E * Math.asin(Math.min(1, Math.sqrt(x))); };
export class NavError extends Error { constructor(m, status = 502) { super(m); this.status = status; } }
const okPt = p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
const clean = (s, n = 120) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().replace(/\s+/g, ' ').slice(0, n);

// ---------------- Valhalla ----------------
export const PROFILES = { road: 'Road', gravel: 'Cross', bike: 'Hybrid' };
/** /route body: start, vias (through, so no stop and no "arrive" in between), destination; round = back to the start */
export function routeBody(wps, profile = 'bike', round = false) {
  // 23.12.: a via point with a third value 1 is a stop (the end of a stage: Valhalla "break", its own leg); else "through"
  const l = (wps || []).filter(okPt).map(p => [+(+p[0]).toFixed(6), +(+p[1]).toFixed(6), p[2] === 1 ? 1 : 0]);
  if (round && l.length >= 2) l.push(l[0]);
  if (l.length < 2) throw new NavError('Start and destination are needed.', 400);
  if (l.length > 27) throw new NavError('At most 25 via points.', 400);
  return { locations: l.map((p, i) => ({ lat: p[0], lon: p[1], type: i === 0 || i === l.length - 1 || p[2] ? 'break' : 'through' })), costing: 'bicycle',
    costing_options: { bicycle: { bicycle_type: PROFILES[profile] || 'Hybrid' } }, directions_options: { units: 'kilometers', language: 'en-US' }, shape_format: 'polyline6', elevation_interval: 30 };
}
/** /trace_route body: the imported line snapped to the street map, for its maneuvers */
export function traceBody(pts, profile = 'bike') {
  const l = (pts || []).filter(okPt); if (l.length < 2) throw new NavError('A line with at least two points is needed.', 400);
  return { encoded_polyline: encodePolyline(l), shape_match: 'map_snap', costing: 'bicycle', costing_options: { bicycle: { bicycle_type: PROFILES[profile] || 'Hybrid' } },
    directions_options: { units: 'kilometers', language: 'en-US' } };
}
/** /height body for a line without heights (range: answer as [metres along, height]) */
export const heightBody = pts => ({ range: true, encoded_polyline: encodePolyline(pts), shape_format: 'polyline6' });
const SIDE = { 9: 'slight-right', 10: 'right', 11: 'sharp-right', 12: 'uturn', 13: 'uturn', 14: 'sharp-left', 15: 'left', 16: 'slight-left',
  18: 'keep-right', 19: 'keep-left', 20: 'keep-right', 21: 'keep-left', 22: 'straight', 23: 'keep-right', 24: 'keep-left', 37: 'keep-right', 38: 'keep-left' };
/** a Valhalla maneuver type -> RIDEFRAME kind (js/navguide.js KINDS); quiet = not announced (continue, name change, merge) */
export function kindOf(t) {
  if (t >= 1 && t <= 3) return { k: 'depart', quiet: true };
  if (t >= 4 && t <= 6) return { k: 'arrive' };
  if (t === 26) return { k: 'roundabout' };
  if (t === 27) return { k: 'straight', quiet: true, skip: true }; // the exit itself: the "enter" maneuver already said which exit
  if (SIDE[t]) return { k: SIDE[t] };
  return { k: 'straight', quiet: true }; // 0 none, 7 becomes, 8 continue, 17 ramp straight, 25 merge, ferries, transit, steps …
}
/** a Valhalla /route or /trace_route answer -> { pts: [[lat, lon, ele|null]], man: [{ at, k, exit?, street?, lat, lon, text, quiet? }], len, time }.
 *  Several legs are joined; heights come from the leg's "elevation" array (every elevation_interval metres) when asked for.
 *  23.12.: legs = [{ at: metres along where the leg ends }], one per leg (stages: a stop in between ends a leg). */
export function parseValhalla(j) {
  if (!j || typeof j !== 'object') throw new NavError('The route service sent nothing usable.');
  if (j.error_code != null || j.error) throw valhallaError(j);
  const legs = j.trip?.legs; if (!Array.isArray(legs) || !legs.length) throw new NavError('The route service sent no route.');
  const pts = [], man = [], cum = [], legEnd = [];
  for (let li = 0; li < legs.length; li++) {
    const leg = legs[li], sh = decodePolyline(leg.shape, 6); if (!sh.length) continue;
    const off = pts.length ? pts.length - 1 : 0; // the next leg starts where the last one ended
    const lp = []; let c = 0; const lc = [0]; for (let i = 0; i < sh.length; i++) { if (i) { c += dist(sh[i - 1], sh[i]); lc.push(c); } lp.push([sh[i][0], sh[i][1], null]); }
    const iv = +leg.elevation_interval || 0, el = Array.isArray(leg.elevation) ? leg.elevation : null;
    if (el && iv > 0 && el.length) for (let i = 0; i < lp.length; i++) { const f = lc[i] / iv, k = Math.floor(f); const a = el[Math.min(k, el.length - 1)], b = el[Math.min(k + 1, el.length - 1)];
      if (Number.isFinite(a) && Number.isFinite(b)) lp[i][2] = Math.round((a + (b - a) * Math.min(1, f - k)) * 10) / 10; else if (Number.isFinite(a)) lp[i][2] = a; }
    const base = cum.length ? cum[cum.length - 1] : 0;
    lp.forEach((p, i) => { if (li && i === 0 && pts.length) return; pts.push(p); cum.push(base + lc[i]); });
    legEnd.push({ at: Math.round(cum[cum.length - 1]) });
    for (const m of leg.maneuvers || []) {
      const t = +m.type, kd = kindOf(t); if (kd.skip) continue;
      if (li > 0 && kd.k === 'depart') continue; if (li < legs.length - 1 && kd.k === 'arrive') continue;
      const si = Math.min(Math.max(0, +m.begin_shape_index || 0), sh.length - 1); if (+m.begin_shape_index > sh.length - 1 && kd.k !== 'arrive') continue; // beyond a cut shape
      const gi = (kd.k === 'arrive' ? sh.length - 1 : si) + off, p = pts[gi] || pts[pts.length - 1];
      const o = { at: Math.round(cum[gi] ?? cum[cum.length - 1]), k: kd.k, lat: p[0], lon: p[1], text: clean(m.instruction, 160).replace(/\.$/, '') };
      const st = (m.street_names || m.begin_street_names || []).map(x => clean(x, 60)).filter(Boolean)[0]; if (st) o.street = st;
      // VERIFY: roundabout_exit_count on a real roundabout (the sample answer has none)
      if (kd.k === 'roundabout' && +m.roundabout_exit_count > 0) o.exit = Math.min(12, +m.roundabout_exit_count);
      if (kd.quiet) o.quiet = true;
      man.push(o);
    }
  }
  if (pts.length < 2) throw new NavError('The route service sent an empty route.');
  const sum = j.trip.summary || {};
  return { pts: pts.map(p => [+p[0].toFixed(6), +p[1].toFixed(6), p[2]]), man, legs: legEnd, len: Math.round(Number.isFinite(+sum.length) ? +sum.length * 1000 : cum[cum.length - 1]), time: Math.round(+sum.time || 0) };
}
/** Valhalla's error answers in words the rider understands */
export function valhallaError(j) {
  const c = +j?.error_code;
  if (c === 442 || c === 443) return new NavError('No route found between these points.', 422);
  if (c === 171 || c === 170) return new NavError('A point is too far away from any road or path.', 422);
  if (c === 154 || c === 150) return new NavError('This route is too long for the route service.', 422);
  if (c === 444 || c === 445) return new NavError('This line could not be matched to the street map.', 422);
  return new NavError(j?.error ? `Route service: ${clean(j.error, 120)}` : 'The route service could not calculate this.', 422);
}
/** /height answer -> heights put onto the points by metres along (range_height [[m, h]]; "height" [h] = one per point) */
export function heightsOnto(pts, j) {
  const out = pts.map(p => [p[0], p[1], p[2] ?? null]);
  if (Array.isArray(j?.height) && j.height.length === pts.length) { j.height.forEach((h, i) => { if (Number.isFinite(h)) out[i][2] = h; }); return out; }
  const rh = Array.isArray(j?.range_height) ? j.range_height.filter(x => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1])) : [];
  if (rh.length < 2) return out;
  let c = 0, k = 0;
  for (let i = 0; i < out.length; i++) { if (i) c += dist(out[i - 1], out[i]); while (k < rh.length - 2 && rh[k + 1][0] < c) k++;
    const [a0, h0] = rh[k], [a1, h1] = rh[k + 1], u = a1 > a0 ? Math.max(0, Math.min(1, (c - a0) / (a1 - a0))) : 0; out[i][2] = Math.round((h0 + (h1 - h0) * u) * 10) / 10; }
  return out;
}

// ---------------- Photon ----------------
export function searchUrl(base, q, near, lang = 'en') {
  const u = new URL('/api/', base); u.searchParams.set('q', clean(q, 120)); u.searchParams.set('limit', '6'); u.searchParams.set('lang', lang);
  if (near && okPt(near)) { u.searchParams.set('lat', (+near[0]).toFixed(3)); u.searchParams.set('lon', (+near[1]).toFixed(3)); }
  return u.href;
}
export function reverseUrl(base, p, lang = 'en') { const u = new URL('/reverse', base); u.searchParams.set('lat', (+p[0]).toFixed(5)); u.searchParams.set('lon', (+p[1]).toFixed(5)); u.searchParams.set('lang', lang); return u.href; }
/** Photon GeoJSON -> [{ name, sub, lat, lon, kind }] (name: the place or "street number"; sub: street, postcode city, country) */
export function parsePhoton(j) {
  const out = [];
  for (const f of Array.isArray(j?.features) ? j.features : []) {
    const c = f?.geometry?.coordinates, p = f?.properties || {}; if (!Array.isArray(c) || !okPt([c[1], c[0]])) continue;
    const addr = [p.street, p.housenumber].filter(Boolean).join(' '), town = [p.postcode, p.city || p.town || p.village || p.district].filter(Boolean).join(' ');
    const name = clean(p.name || addr || p.city || p.state || 'Place', 80);
    const sub = clean([addr && addr !== name ? addr : null, town && town !== name ? town : (p.state && p.state !== name ? p.state : null), p.country].filter(Boolean).join(', '), 120);
    const key = `${name}|${sub}`; if (out.some(x => x.key === key)) continue;
    out.push({ key, name, sub, lat: +(+c[1]).toFixed(6), lon: +(+c[0]).toFixed(6), kind: clean(p.osm_value || p.type || '', 30) });
  }
  return out.map(({ key, ...x }) => x);
}

// ---------------- Komoot (unofficial) ----------------
/** a Komoot tour link -> { id, token } or null. komoot.com / komoot.de, with or without language path, share_token kept */
export function komootLink(s) {
  const t = String(s || '').trim().match(/https?:\/\/(?:www\.|m\.)?komoot\.(?:com|de)\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:tour|smarttour)\/(\d{3,15})(?:[/?#][^\s]*)?/i);
  if (!t) return null;
  let token = null; try { token = new URL(t[0]).searchParams.get('share_token'); } catch {}
  if (token && !/^[\w-]{4,80}$/.test(token)) token = null;
  return { id: t[1], token };
}
/** the unofficial tour endpoint (JSON with the coordinates embedded) VERIFY: checked against the documented shape only */
export function komootUrl(base, { id, token }) {
  const u = new URL(`/api/v007/tours/${id}`, base); u.searchParams.set('_embedded', 'coordinates'); if (token) u.searchParams.set('share_token', token); return u.href;
}
export const komootPageUrl = (base, { id, token }) => { const u = new URL(`/tour/${id}`, base); if (token) u.searchParams.set('share_token', token); return u.href; };
export const KOMOOT_PRIVATE = 'This tour is private. In Komoot set it to public or export it as GPX.';
/** the tour answer (API JSON, or the tour page with its embedded data as a fallback) -> { name, pts: [[lat, lon, ele]] }
 *  VERIFY: the field names (_embedded.coordinates.items[{lat, lng, alt}]) follow what is documented by others, not a real answer */
export function parseKomoot(body) {
  let j = body;
  if (typeof body === 'string') {
    try { j = JSON.parse(body); } catch { j = null; }
    if (!j) { // the tour page: the same data sits JSON-escaped in a script
      const s = body.replace(/\\"/g, '"'), m = s.match(/"coordinates"\s*:\s*\{\s*"items"\s*:\s*(\[[\s\S]*?\])/);
      if (!m) throw new NavError(/private|login|sign in/i.test(body) ? KOMOOT_PRIVATE : 'No route found in this Komoot link.', 422);
      let items; try { items = JSON.parse(m[1]); } catch { throw new NavError('No route found in this Komoot link.', 422); }
      const nm = s.match(/"tour"\s*:\s*\{[^{}]*?"name"\s*:\s*"([^"]{1,120})"/) || s.match(/<title>([^<]{1,160})<\/title>/);
      j = { name: nm ? nm[1].replace(/\s*\|\s*komoot.*$/i, '') : null, _embedded: { coordinates: { items } } };
    }
  }
  if (j?.status === 'private' && !j._embedded?.coordinates) throw new NavError(KOMOOT_PRIVATE, 403);
  const items = j?._embedded?.coordinates?.items || j?.coordinates?.items || (Array.isArray(j?.coordinates) ? j.coordinates : null);
  if (!Array.isArray(items)) throw new NavError('No route found in this Komoot link.', 422);
  const pts = items.map(c => [+c.lat, +(c.lng ?? c.lon), Number.isFinite(+c.alt) && c.alt != null ? Math.round(+c.alt * 10) / 10 : null]).filter(p => okPt(p) && !(p[0] === 0 && p[1] === 0));
  if (pts.length < 2) throw new NavError('No route found in this Komoot link.', 422);
  return { name: clean(j.name, 80) || 'Komoot tour', pts };
}
