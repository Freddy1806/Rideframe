// The height profile of a route (23.12., Freddy: "plan a route in the app, send it to the watch, and it gives me the original
// climbing"). One definition of a route's climb for the phone, the server and the watch: the heights of ALL points the source
// sent (before the line is thinned for the map), resampled every few metres, smoothed against the noise of terrain models
// (a road cut into a slope, hairpins: the model's cells are about 30 m), freed of impossible ramps (limitGrade), then reduced to the few points that carry the shape
// (never more than TOL metres off). The climb is the sum of the rises of that reduced line, so every place that shows a
// climb, draws the profile or rides its gradients (the watch on the trainer) uses the very same numbers.
//   profile = { d: [metres along, ascending, d[0] = 0], e: [metres above sea level, 0.1 m], len, up, down, hi, lo }
// Pure, no DOM (tests: tools/elevation-test.mjs).
import { dist } from './navroute.js';

export const SMOOTH_M = 120; // the smoothing window along the road, metres
export const TOL_M = 1.5;    // the reduced line stays within this of the smoothed heights
export const MAX_GRADE = 15; // percent: steeper is taken as a fault of the terrain model and spread out (see limitGrade)
export const MAX_PTS = 600;  // points of a stored profile at most (a 150 km Alpine route still keeps its ramps)

const r1 = x => Math.round(x * 10) / 10;

/** [[lat, lon, ele|null]] -> { d, e } with every gap filled from its neighbours; null when no point has a height */
export function rawProfile(pts) {
  if (!Array.isArray(pts) || pts.length < 2) return null;
  const d = [0], e = [pts[0][2] ?? null];
  for (let i = 1; i < pts.length; i++) { const s = dist(pts[i - 1], pts[i]); if (s <= 0) { if (e[e.length - 1] == null && pts[i][2] != null) e[e.length - 1] = pts[i][2]; continue; } d.push(d[d.length - 1] + s); e.push(pts[i][2] ?? null); }
  if (d.length < 2 || !e.some(x => x != null)) return null;
  let last = -1;
  for (let i = 0; i < e.length; i++) { if (e[i] == null) continue;
    if (last < 0) for (let k = 0; k < i; k++) e[k] = e[i]; // before the first height: flat
    else for (let k = last + 1; k < i; k++) e[k] = e[last] + (e[i] - e[last]) * (d[k] - d[last]) / (d[i] - d[last]);
    last = i; }
  for (let k = last + 1; k < e.length; k++) e[k] = e[last];
  return { d, e };
}
/** heights every `step` metres (the last sample sits on the end) */
export function resample(p, step) {
  const len = p.d[p.d.length - 1], n = Math.max(1, Math.ceil(len / step)), d = [], e = []; let j = 0;
  for (let i = 0; i <= n; i++) { const x = Math.min(len, i * step); while (j < p.d.length - 2 && p.d[j + 1] < x) j++;
    const s = p.d[j + 1] - p.d[j], u = s > 0 ? Math.min(1, Math.max(0, (x - p.d[j]) / s)) : 0; d.push(x); e.push(p.e[j] + (p.e[j + 1] - p.e[j]) * u); }
  return { d, e };
}
/** a centred moving average over `win` metres of an evenly sampled profile; the window shrinks towards both ends, so the
 *  first and the last height stay what they are (a pass's top a little lower, never the start or the finish) */
export function smooth(p, win) {
  const n = p.e.length; if (n < 3) return p;
  const step = p.d[1] - p.d[0], h = Math.max(0, Math.round(win / step / 2)); if (!h) return p;
  const pre = [0]; for (let i = 0; i < n; i++) pre.push(pre[i] + p.e[i]);
  const e = p.e.map((_, i) => { const k = Math.min(h, i, n - 1 - i); return (pre[i + k + 1] - pre[i - k]) / (2 * k + 1); });
  return { d: p.d, e };
}
/** no stretch steeper than `max` percent. A terrain model does not know the road: where a road is cut into a rock face or
 *  climbs it in hairpins, the model's heights jump by 30 m within 100 m (seen on the first bends of Alpe d'Huez: 38 % where
 *  the road has 10). Such a jump is spread to both sides: the mean of the highest line below the heights and the lowest line
 *  above them that never run steeper than max. A steady climb keeps its total; a real ramp above 15 % is flattened to 15. */
export function limitGrade(p, max = MAX_GRADE) {
  const n = p.e.length; if (n < 3) return p;
  const lo = [...p.e], hi = [...p.e];
  for (let i = 1; i < n; i++) { const s = (p.d[i] - p.d[i - 1]) * max / 100; if (lo[i] > lo[i - 1] + s) lo[i] = lo[i - 1] + s; if (hi[i] < hi[i - 1] - s) hi[i] = hi[i - 1] - s; }
  for (let i = n - 2; i >= 0; i--) { const s = (p.d[i + 1] - p.d[i]) * max / 100; if (lo[i] > lo[i + 1] + s) lo[i] = lo[i + 1] + s; if (hi[i] < hi[i + 1] - s) hi[i] = hi[i + 1] - s; }
  return { d: p.d, e: lo.map((x, i) => (x + hi[i]) / 2) };
}
/** the fewest points that stay within `tol` metres (height) of the line; more than `max` points: the tolerance grows */
export function reduce(p, tol = TOL_M, max = MAX_PTS) {
  const n = p.d.length; if (n <= 2) return { d: [...p.d], e: [...p.e] };
  const run = eps => { const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
    while (st.length) { const [a, b] = st.pop(); if (b - a < 2) continue; const sl = (p.e[b] - p.e[a]) / (p.d[b] - p.d[a]); let m = -1, md = eps;
      for (let i = a + 1; i < b; i++) { const o = Math.abs(p.e[i] - (p.e[a] + sl * (p.d[i] - p.d[a]))); if (o > md) { md = o; m = i; } }
      if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); } }
    const d = [], e = []; for (let i = 0; i < n; i++) if (keep[i]) { d.push(p.d[i]); e.push(p.e[i]); } return { d, e }; };
  let eps = tol, out = run(eps); while (out.d.length > max) { eps *= 1.35; out = run(eps); } return out;
}
/** rises and falls of a line added up, highest and lowest point */
export function totals(p) {
  let up = 0, down = 0, hi = -Infinity, lo = Infinity;
  for (let i = 0; i < p.e.length; i++) { if (i) { const x = p.e[i] - p.e[i - 1]; if (x > 0) up += x; else down -= x; } if (p.e[i] > hi) hi = p.e[i]; if (p.e[i] < lo) lo = p.e[i]; }
  return { up: Math.round(up), down: Math.round(down), hi: Math.round(hi), lo: Math.round(lo) };
}
/** the profile of a route from all its points; null when the source has no heights */
export function buildProfile(pts, { max = MAX_PTS, win = SMOOTH_M, tol = TOL_M, grade = MAX_GRADE } = {}) {
  const raw = rawProfile(pts); if (!raw) return null;
  const len = raw.d[raw.d.length - 1]; if (!(len > 0)) return null;
  const step = Math.max(10, len / 12000), red = reduce(limitGrade(smooth(resample(raw, step), win), grade), tol, max);
  const p = { d: red.d.map(x => Math.round(x)), e: red.e.map(r1) };
  for (let i = 1; i < p.d.length; i++) if (p.d[i] <= p.d[i - 1]) p.d[i] = p.d[i - 1] + 1; // rounding never folds two points onto one metre
  return { ...p, len: p.d[p.d.length - 1], ...totals(p) };
}
/** is this a usable profile? */
export const okProfile = p => !!p && Array.isArray(p.d) && Array.isArray(p.e) && p.d.length >= 2 && p.d.length === p.e.length && p.d[0] === 0 && p.d[p.d.length - 1] > 0;

/** the segment that holds metre x (start index), searching from `from` on (a ride only moves forward) */
export function segAt(p, x, from = 0) { let i = Math.max(0, Math.min(from, p.d.length - 2)); if (p.d[i] > x) i = 0; while (i < p.d.length - 2 && p.d[i + 1] <= x) i++; return i; }
export function eleAt(p, x, from = 0) { const i = segAt(p, x, from), s = p.d[i + 1] - p.d[i], u = s > 0 ? Math.min(1, Math.max(0, (x - p.d[i]) / s)) : 0; return p.e[i] + (p.e[i + 1] - p.e[i]) * u; }
/** the gradient at metre x in percent */
export function gradeAt(p, x, from = 0) { const i = segAt(p, x, from), s = p.d[i + 1] - p.d[i]; return s > 0 ? (p.e[i + 1] - p.e[i]) / s * 100 : 0; }
/** climb and descent between two metres along */
export function between(p, a, b) {
  a = Math.max(0, Math.min(p.len ?? p.d[p.d.length - 1], a)); b = Math.max(a, Math.min(p.len ?? p.d[p.d.length - 1], b));
  let up = 0, down = 0, i = segAt(p, a), x = a, h = eleAt(p, a, i);
  while (x < b) { const nx = Math.min(b, p.d[i + 1]), nh = nx === p.d[i + 1] ? p.e[i + 1] : eleAt(p, nx, i), dh = nh - h; if (dh > 0) up += dh; else down -= dh; x = nx; h = nh; if (i < p.d.length - 2) i++; else break; }
  return { up: Math.round(up), down: Math.round(down), len: Math.round(b - a) };
}
/** climb left from metre x on */
export const climbLeft = (p, x) => between(p, x, p.d[p.d.length - 1]).up;
/** the stages of a route: stops = metres along where a stage ends (the finish may be left out) -> [{ from, to, len, up, down }] */
export function stages(p, stops = []) {
  const end = p.d[p.d.length - 1], cut = [...new Set([...stops.map(Number).filter(x => x > 0 && x < end).map(Math.round), end])].sort((a, b) => a - b), out = []; let a = 0;
  for (const b of cut) { if (b - a < 1) continue; out.push({ from: a, to: b, ...between(p, a, b) }); a = b; }
  return out;
}
/** an SVG area + line of the profile, w x h, with a little head room: { d, line, hi, lo, x(m), y(ele) } */
export function profileSvg(p, w, h, pad = 3) {
  if (!okProfile(p)) return null;
  const end = p.d[p.d.length - 1], t = totals(p), span = Math.max(20, t.hi - t.lo), X = m => m / end * w, Y = e => pad + (1 - (e - t.lo) / span) * (h - 2 * pad);
  const line = p.d.map((m, i) => `${i ? 'L' : 'M'}${X(m).toFixed(1)} ${Y(p.e[i]).toFixed(1)}`).join('');
  return { d: `${line}L${w} ${h}L0 ${h}Z`, line, hi: t.hi, lo: t.lo, x: X, y: Y };
}
