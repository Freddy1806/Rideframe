// Street-aware navigation (20.12., Freddy: "plan a route on the phone, Komoot for all I care, and navigate it"): the
// maneuver model, what the banner shows, what the voice says and when, the way back after leaving the route (reroute
// splice), the map tiles along the route for offline use, and small planner helpers. Pure, no DOM (Node tests:
// tools/nav-test.mjs). The ride screen (js/navui.js) feeds GPS points and speaks / draws what comes back.
//
// A maneuver: { at: metres along the route, k: kind (KINDS), exit?: roundabout exit, street?: name, lat, lon, quiet?: true
// (not announced: "continue", a name change), src?: 'geo' (from the line's shape only, no street map) }.
import { RouteNav, dist, bearing, turnOf, turnsOf, climbOf } from './navroute.js';

export const KINDS = ['depart', 'straight', 'slight-left', 'left', 'sharp-left', 'uturn', 'sharp-right', 'right', 'slight-right', 'keep-left', 'keep-right', 'roundabout', 'arrive'];
const R_E = 6371008.8, rad = x => x * Math.PI / 180, deg = x => x * 180 / Math.PI;
export const cumOf = pts => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + dist(pts[i - 1], pts[i])); return c; };

/** the point `a` metres along the line (and the segment index) */
export function pointAt(pts, cum, a) {
  if (a <= 0) return { pt: pts[0], i: 0 }; const n = pts.length - 1; if (a >= cum[n]) return { pt: pts[n], i: n - 1 };
  let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= a) lo = m; else hi = m; }
  const u = (a - cum[lo]) / ((cum[lo + 1] - cum[lo]) || 1), A = pts[lo], B = pts[lo + 1];
  return { pt: [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u], i: lo };
}
/** nearest spot on the line to p, searching segments from index i0 on: { a: metres along, d: metres off, i } */
export function project(pts, cum, p, i0 = 0, i1 = pts.length - 1) {
  let best = { a: 0, d: Infinity, i: 0 }; const k = Math.cos(rad(p[0]));
  for (let i = Math.max(0, i0); i < Math.min(i1, pts.length - 1); i++) {
    const A = pts[i], B = pts[i + 1], ax = (A[1] - p[1]) * k, ay = A[0] - p[0], bx = (B[1] - p[1]) * k, by = B[0] - p[0], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const u = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, d = Math.hypot(ax + dx * u, ay + dy * u) * rad(1) * R_E;
    if (d < best.d) best = { a: cum[i] + (cum[i + 1] - cum[i]) * u, d, i };
  }
  return best;
}

// ---------------- maneuvers ----------------
/** turns from the line's shape (no street names): the fallback when the route service cannot be reached */
export function fromTurns(pts, cum = cumOf(pts)) {
  const out = turnsOf(pts, cum).map(t => { const a = Math.abs(t.ang), s = t.ang > 0 ? 'right' : 'left', p = pointAt(pts, cum, t.at).pt;
    return { at: t.at, k: a >= 150 ? 'uturn' : a < 60 ? 'slight-' + s : a >= 120 ? 'sharp-' + s : s, lat: p[0], lon: p[1], src: 'geo' }; });
  const n = pts.length - 1; out.push({ at: Math.round(cum[n]), k: 'arrive', lat: pts[n][0], lon: pts[n][1], src: 'geo' });
  return out;
}
/** maneuvers that carry a position (from the route service) onto this route's own line: metres along, in order, never
 *  backwards; one that lies > 60 m away from the line is dropped (the map-matched line went elsewhere there) */
export function alignMan(pts, man) {
  const cum = cumOf(pts), out = []; let i0 = 0;
  for (const m of man || []) {
    if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) continue;
    let p = project(pts, cum, [m.lat, m.lon], i0, Math.min(pts.length - 1, i0 + 400));
    if (p.d > 60) { const q = project(pts, cum, [m.lat, m.lon], i0); if (q.d < p.d) p = q; }
    if (p.d > 60 && m.k !== 'arrive') continue;
    if (m.k === 'arrive') p = { a: cum[cum.length - 1], i: pts.length - 2 };
    if (out.length && p.a < out[out.length - 1].at) continue;
    i0 = p.i; out.push({ ...m, at: Math.round(p.a) });
  }
  if (!out.length || out[out.length - 1].k !== 'arrive') { const n = pts.length - 1; out.push({ at: Math.round(cum[n]), k: 'arrive', lat: pts[n][0], lon: pts[n][1] }); }
  return out;
}

const ORD = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export const ordinal = ORD;
const ON = m => m.street ? ` onto ${m.street}` : '';
/** what to do, in words: "Turn left onto Hauptstraße", "At the roundabout take the 2nd exit" */
export function manText(m, street = true) {
  const on = street ? ON(m) : '';
  switch (m.k) {
    case 'left': case 'right': return `Turn ${m.k}${on}`;
    case 'slight-left': case 'slight-right': return `Bear ${m.k.slice(7)}${on}`;
    case 'sharp-left': case 'sharp-right': return `Turn sharp ${m.k.slice(6)}${on}`;
    case 'keep-left': case 'keep-right': return `Keep ${m.k.slice(5)}${on}`;
    case 'uturn': return 'Make a U-turn';
    case 'roundabout': return `At the roundabout take the ${m.exit ? ORD(m.exit) + ' ' : ''}exit${on}`;
    case 'arrive': return 'Arrive at the end of the route';
    case 'depart': return `Start${on || ''}`;
    default: return `Continue straight${on}`;
  }
}
/** spoken distance: 300 metres, 1.5 kilometres */
export function distWords(d) {
  if (d >= 950) { const k = Math.round(d / 100) / 10; return `${k % 1 ? k.toFixed(1) : k.toFixed(0)} kilometre${k === 1 ? '' : 's'}`; }
  const m = d >= 200 ? Math.round(d / 50) * 50 : Math.max(10, Math.round(d / 10) * 10); return `${m} metres`;
}
/** banner distance: { v: '300', u: 'm' } / { v: '1.2', u: 'km' } */
export function bannerDist(d) {
  if (d >= 950) return { v: (Math.round(d / 100) / 10).toFixed(1), u: 'km' };
  return { v: String(d >= 200 ? Math.round(d / 50) * 50 : d >= 20 ? Math.round(d / 10) * 10 : Math.max(0, Math.round(d))), u: 'm' };
}
/** what the voice says: far = "In 300 metres turn left onto Hauptstraße", near (no distance) = "Turn left", plus ", then
 *  turn right" when the next one follows right after */
export function sayText(m, d = null, then = null) {
  const t = m.k === 'arrive' ? (d == null ? 'You have arrived' : 'the route ends') : manText(m, d != null);
  const base = d == null ? t : `In ${distWords(d)} ${t.charAt(0).toLowerCase() + t.slice(1)}`;
  return then && m.k !== 'arrive' ? `${base}, then ${then.k === 'arrive' ? 'you arrive' : manText(then, false).toLowerCase()}` : base;
}
/** when to speak, scaled with speed (fast road riding earlier): far ~300 m at 30 km/h, near ~50 m */
export function announceAt(v) {
  const s = Math.max(0, +v || 0);
  return { far: Math.min(500, Math.max(150, Math.round(s * 36 / 50) * 50)), near: Math.min(80, Math.max(30, Math.round(s * 6 / 10) * 10)) };
}

/** follows a route with maneuvers: everything RouteNav does (progress, off route, left / climb left) plus the next maneuver,
 *  the "then" hint and what to say. update(pt, tSeconds, speedMps) -> state with man, then, say: [texts], offFor */
export class NavGuide extends RouteNav {
  constructor(route, o = {}) {
    super(route, o); this.turns = []; // the shape-only turn hints of RouteNav are replaced by the maneuvers
    const m = Array.isArray(route.man) && route.man.length ? route.man : fromTurns(this.pts, this.cum);
    this.man = m.filter(x => x && Number.isFinite(x.at)).sort((a, b) => a.at - b.at); this.geo = !route.man?.length || this.man.every(x => x.src === 'geo');
    this.said = new Map(); this.THEN = 150;
  }
  nextIdx(a = this.along) { return this.man.findIndex(m => !m.quiet && m.k !== 'depart' && m.at > a + 3); }
  update(pt, t, v = 0) {
    const s = super.update(pt, t), ev = s.events, say = [];
    if (ev.includes('off')) say.push('You have left the route');
    if (ev.includes('on')) say.push('Back on route');
    s.offFor = this.offAt != null && !s.done ? t - this.offAt : 0;
    s.man = null; s.then = null;
    if (ev.includes('complete')) { say.push('You have arrived'); ev.push('arrive'); }
    else if (!s.off && !s.done && this.started) {
      const i = this.nextIdx();
      if (i >= 0) {
        const m = this.man[i], d = m.at - this.along, j = this.man.findIndex((x, k) => k > i && !x.quiet), th = j > 0 && this.man[j].at - m.at <= this.THEN ? this.man[j] : null;
        s.man = { ...m, d: Math.round(d), i }; s.then = th ? { ...th, d: Math.round(th.at - m.at) } : null;
        const { far, near } = announceAt(v), st = this.said.get(i) || 0;
        if (d <= near && st < 2) { if (m.k !== 'arrive') { say.push(sayText(m, null, th)); ev.push('near'); } this.said.set(i, 2); }
        else if (d <= far && d > near * 1.6 && st < 1) { say.push(sayText(m, d, null)); ev.push('far'); this.said.set(i, 1); }
      }
    }
    s.say = say; return s;
  }
}

// ---------------- off route: the way back ----------------
/** where to rejoin the route AHEAD from an off-route position: the point that minimises the way there plus a little for
 *  every metre of route skipped; never behind where the rider left it */
export function rejoinTarget(pts, cum, along, pos, { min = 80, max = 3000, step = 25 } = {}) {
  const len = cum[cum.length - 1]; let best = null;
  for (let a = Math.min(len, along + min); a <= Math.min(len, along + max); a += step) {
    const p = pointAt(pts, cum, a).pt, s = dist(pos, p) + .3 * (a - along); if (!best || s < best.s) best = { s, at: a, pt: p };
    if (a === len) break;
  }
  return best ? { at: Math.round(best.at), pt: best.pt } : { at: Math.round(len), pt: pts[pts.length - 1] };
}
/** the detour (from the position to the rejoin point) and the rest of the route after it, as one new route to follow;
 *  maneuvers of the detour (without its start / arrival) then the route's own ones after the rejoin point */
export function splice(route, det, joinAt) {
  const cum = cumOf(route.pts), j = pointAt(route.pts, cum, joinAt), dpts = det.pts.map(p => [p[0], p[1], p[2] ?? null]);
  const rest = [[j.pt[0], j.pt[1], route.pts[j.i + 1]?.[2] ?? null], ...route.pts.slice(j.i + 1)];
  const pts = [...dpts, ...rest.filter((p, i) => i || dist(p, dpts[dpts.length - 1]) > 1)];
  const dl = cumOf(dpts).at(-1), dman = alignMan(dpts, det.man || []).filter(m => m.k !== 'arrive' && m.k !== 'depart');
  const man = [...dman, ...(route.man?.length ? route.man : fromTurns(route.pts, cum)).filter(m => m.at > joinAt + 1).map(m => ({ ...m, at: Math.round(m.at - joinAt + dl) }))];
  const c2 = cumOf(pts), cl = climbOf(pts);
  return { ...route, pts, man, len: Math.round(c2.at(-1)), climb: Math.round(cl.at(-1)), detour: Math.round(dl), joinAt };
}

// ---------------- map tiles along the route ----------------
export const tileOf = (lat, lon, z) => { const n = 2 ** z, x = Math.floor((lon + 180) / 360 * n), s = Math.sin(rad(Math.max(-85, Math.min(85, lat))));
  return [z, Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, Math.floor((.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n)))]; };
/** every tile [z, x, y] within pad metres of the line, for each zoom */
export function corridor(pts, zooms, pad = 250) {
  const out = [], seen = new Set(), cum = cumOf(pts), len = cum.at(-1);
  for (const z of zooms) {
    const step = Math.max(20, 40075016 * Math.cos(rad(pts[0][0])) / 2 ** z / 4);
    for (let a = 0; a <= len + step; a += step) {
      const p = pointAt(pts, cum, Math.min(a, len)).pt, dl = pad / 111320, dn = pad / (111320 * Math.cos(rad(p[0])));
      const t0 = tileOf(p[0] + dl, p[1] - dn, z), t1 = tileOf(p[0] - dl, p[1] + dn, z);
      for (let x = t0[1]; x <= t1[1]; x++) for (let y = t0[2]; y <= t1[2]; y++) { const k = `${z}/${x}/${y}`; if (!seen.has(k)) { seen.add(k); out.push([z, x, y]); } }
    }
  }
  return out;
}
/** the offline plan for a route: zoom 12–16, else 12–15 when that is too much; null when even that exceeds the cap
 *  (cap counts every tile of every layer) */
export function corridorPlan(pts, { cap = 1500, layers = 2, pad = 250 } = {}) {
  if (!pts || pts.length < 2) return null;
  for (const z of [[12, 13, 14, 15, 16], [12, 13, 14, 15]]) { const t = corridor(pts, z, pad); if (t.length * layers <= cap) return { zooms: z, tiles: t, n: t.length * layers }; }
  return null;
}

// ---------------- planner / numbers ----------------
/** riding time in seconds: the distance at the usual speed plus a little for the climbing (1000 m up ≈ 1 h more) */
export const etaSeconds = (len, climb, v) => Math.round(len / Math.max(1, v) + (climb || 0) * 3.6);
/** riding time for a tile: { v: '1:25', u: 'h' } / { v: '25', u: 'min' } */
export const hm = sec => { const m = Math.round(sec / 60); return m >= 60 ? { v: `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, u: 'h' } : { v: String(m), u: 'min' }; };
/** the default speed when the rider has no history: road 25, gravel 20, other bikes 20 km/h (m/s) */
export const defaultSpeed = profile => (profile === 'road' ? 25 : 20) / 3.6;
/** the rider's usual outdoor speed from past rides (moving average speed of the last ten rides over 10 km), m/s or null */
export function usualSpeed(rides) {
  const l = (rides || []).filter(r => r && r.distance >= 10000 && r.duration > 600 && (r.sport || 'ride') === 'ride').sort((a, b) => b.date - a.date).slice(0, 10);
  if (l.length < 2) return null; const v = l.reduce((a, r) => a + r.distance, 0) / l.reduce((a, r) => a + r.duration, 0); return v > 3 && v < 15 ? v : null;
}
/** where a new via point goes among the planned points (start, vias…, destination): the gap it lengthens least */
export function viaSlot(wps, p) {
  if (wps.length < 2) return wps.length; let best = 1, bs = Infinity;
  for (let i = 1; i < wps.length; i++) { const s = dist(wps[i - 1], p) + dist(p, wps[i]) - dist(wps[i - 1], wps[i]); if (s < bs) { bs = s; best = i; } }
  return best;
}
/** the elevation profile as SVG path data over w x h (filled area), from metres `from` to the end, plus the scale */
export function profilePath(pts, w, h, from = 0, cum = cumOf(pts)) {
  const len = cum.at(-1), span = Math.max(1, len - from), e = []; for (let i = 0; i < pts.length; i++) if (pts[i][2] != null && cum[i] >= from - 1) e.push([cum[i] - from, pts[i][2]]);
  if (e.length < 2) return null;
  const lo = Math.min(...e.map(x => x[1])), hi = Math.max(...e.map(x => x[1])), r = Math.max(20, hi - lo), step = Math.max(1, Math.floor(e.length / 300));
  const X = a => (Math.max(0, a) / span * w).toFixed(1), Y = v => (h - 2 - (v - lo) / r * (h - 6)).toFixed(1);
  const pick = e.filter((_, i) => i % step === 0 || i === e.length - 1);
  return { d: `M0,${h}` + pick.map(q => `L${X(q[0])},${Y(q[1])}`).join('') + `L${w},${h}Z`, lo: Math.round(lo), hi: Math.round(hi), line: pick.map((q, i) => `${i ? 'L' : 'M'}${X(q[0])},${Y(q[1])}`).join('') };
}
/** compass word for a bearing: north, north-east, … */
export const compass = b => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(((b % 360) + 360) % 360 / 45) % 8];
export { bearing, turnOf, deg };
