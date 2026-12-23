// RIDEFRAME on a Garmin watch, 1.15.0 (23.12., the owner: "plan a route in the app, send it to the watch, with the original climbing, and
// simulate an e-bike"): the route ride on the indoor trainer as pure code, no Bluetooth, no DOM. garmin/source/RouteRide.mc is the same code
// in Monkey C, one function per function; js/watchflow.js drives it (screens TPICK's route list, TREC's route pages, SUPP), js/watchtrainer.js
// setGrade gives the trainer its gradient; tools/watchroute-test.mjs tests it. The e-bike model is js/ebike.js, the heights js/elevation.js.
// The server's data (GET /api/watch/profile?id=): { id, name, dist, climb, e0 (dm), dd: [m], de: [dm], st: [m], ph: [kg x10, crr x10000,
// cda x100], eb? (js/ebike.js watchPlan) }: point 0 is (0 m, e0), point k the sums of the first k deltas.
import { motorW, drainWh, rideStep, feelGrade, needFrom, autoFactor, CAD_PLAN } from './ebike.js';

/** the support: a mode of the bike 0 .. n - 1, else off or automatic */
export const RM_OFF = -2, RM_AUTO = -1;
/** Auto looks at the battery every AUTO_S seconds and moves by at most AUTO_STEP points of support */
export const AUTO_S = 10, AUTO_STEP = 15;
/** what a second brought (rrSec, bits): a stage ended, the route ended, the battery ran empty */
export const RE_STAGE = 1, RE_FINISH = 2, RE_EMPTY = 4;
export const PROF_MAX = 600; // points of a profile at most (the server sends up to 300)
const nOf = (v, d) => typeof v === 'number' && Number.isFinite(v) ? v : d;

/** the server's answer as the ride uses it: two flat lists (d: metres along, e: decimetres), the stage ends, the bike's numbers; null when it
 *  is not a profile. up = the sum of its rises (m), hi / lo in dm, eb = the e-bike (null: a plain bike) */
export function newProf(j) {
  if (!j || typeof j !== 'object' || typeof j.id !== 'string' || !Array.isArray(j.dd) || !Array.isArray(j.de)) return null;
  const n = j.dd.length; if (n < 1 || n > PROF_MAX || j.de.length !== n) return null;
  const P = { id: j.id, name: typeof j.name === 'string' ? j.name : 'Route', n, d: [0], e: [Math.round(nOf(j.e0, 0))], len: 0, up: 0, hi: 0, lo: 0, st: [], kg: 85, crr: .004, cda: .34, eb: null, cl: [] };
  P.hi = P.lo = P.e[0]; let up = 0;
  for (let k = 0; k < n; k++) {
    const dd = Math.round(nOf(j.dd[k], 0)), de = Math.round(nOf(j.de[k], 0)), h = P.e[k] + de; if (dd < 1) return null;
    P.d.push(P.d[k] + dd); P.e.push(h); if (de > 0) up += de; if (h > P.hi) P.hi = h; if (h < P.lo) P.lo = h;
  }
  P.len = P.d[n]; P.up = up / 10;
  for (const x of Array.isArray(j.st) ? j.st : []) { const m = Math.round(nOf(x, 0)); if (m > (P.st.length ? P.st[P.st.length - 1] : 0) && m < P.len) P.st.push(m); }
  P.st.push(P.len);
  P.eb = newEb(j.eb);
  const b = P.eb ? [j.eb.kg, j.eb.crr, j.eb.cda] : Array.isArray(j.ph) ? j.ph : [];
  P.kg = clampF(nOf(b[0], 850) / 10, 30, 300); P.crr = clampF(nOf(b[1], 40) / 10000, .001, .04); P.cda = clampF(nOf(b[2], 34) / 100, .1, 1.5);
  return P;
}
const clampF = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
/** the e-bike of a profile: its motor (sys), its battery (wh usable, cap printed), its modes md [[name, %]], the table nd; null none / not usable */
export function newEb(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.md) || !Array.isArray(p.nd) || p.md.length < 1 || p.md.length > 5 || p.nd.length !== p.md.length) return null;
  const md = [], nd = [];
  for (let r = 0; r < p.md.length; r++) {
    const m = p.md[r], q = p.nd[r]; if (!Array.isArray(m) || !(nOf(m[1], 0) > 0) || !Array.isArray(q) || q.length < 2) return null;
    md.push([typeof m[0] === 'string' ? m[0] : 'Mode', nOf(m[1], 0)]); nd.push(q.map(v => nOf(v, 0)));
  }
  const wh = nOf(p.wh, 0), eff = nOf(p.eff, 78); if (!(wh > 0) || !(eff > 0)) return null;
  const m = Math.round(nOf(p.m, RM_AUTO));
  return { n: typeof p.n === 'string' ? p.n : 'E-bike', sys: { maxW: nOf(p.mw, 250), nm: nOf(p.nm, 50), eff: eff / 100 }, wh, cap: nOf(p.cap, wh), m: m >= 0 && m < md.length ? m : RM_AUTO, md, nd };
}
/** the segment that holds metre x, searched from i on (the ride only moves forward) */
export function profSeg(P, x, i) { while (i < P.n - 1 && P.d[i + 1] <= x) i++; return i; }
/** the height at metre x of segment i, dm */
export function profEle(P, x, i) { const a = P.d[i], s = P.d[i + 1] - a, u = x >= P.d[i + 1] ? 1 : x <= a ? 0 : (x - a) / s; return P.e[i] + (P.e[i + 1] - P.e[i]) * u; }
/** the gradient of segment i, percent */
export const profGrade = (P, i) => (P.e[i + 1] - P.e[i]) * 10 / (P.d[i + 1] - P.d[i]);

/** the profile as n columns for the screen: the height (dm) in the middle of each, made once per width (P.cl) */
export function profCols(P, n) {
  if (P.cl.length === n) return P.cl;
  const r = []; let i = 0; for (let k = 0; k < n; k++) { const x = P.len * (k + .5) / n; i = profSeg(P, x, i); r.push(Math.round(profEle(P, x, i))); }
  P.cl = r; return r;
}
/** the ride: x (m), v (m/s), up (m climbed), bat (Wh left), md (RM_OFF, RM_AUTO or the mode), f (support, %), i (the segment), s (the stage
 *  under way), done; g (the road's gradient, %), m (motor W), fg (the trainer's gradient in 0.1 %), t (seconds ridden); of the stage that ended
 *  last sd (m) / su (m climbed), sx / sup where the one under way began */
export function newRr(P) {
  const R = { P, x: 0, v: 0, up: 0, bat: P.eb ? P.eb.wh : 0, md: RM_OFF, f: 0, i: 0, s: 0, done: false, g: profGrade(P, 0), m: 0, fg: 0, t: 0, sd: 0, su: 0, sx: 0, sup: 0 };
  if (P.eb) rrMode(R, P.eb.m);
  R.fg = Math.round(feelGrade(R.g, 0, 0, P.kg) * 10);
  return R;
}
/** the rider's choice of support: it counts at once (Auto starts at the support that just lasts from here and then moves in small steps) */
export function rrMode(R, md) {
  const E = R.P.eb; if (!E) return; R.md = md;
  R.f = md === RM_OFF ? 0 : md === RM_AUTO ? autoFactor(E, R.x, R.P.len, R.bat) : E.md[md][1];
}
/** the mode one up (d > 0) or down in the order Off, the bike's modes, Auto; it stops at both ends */
export function rrNext(R, d) { return rrAt(R.P, clampF(rrIx(R) + (d > 0 ? 1 : -1), 0, R.P.eb.md.length + 1)); }
/** the mode's place in that order, and back */
export const rrIx = R => R.md === RM_OFF ? 0 : R.md === RM_AUTO ? R.P.eb.md.length + 1 : R.md + 1;
export const rrAt = (P, k) => k <= 0 ? RM_OFF : k > P.eb.md.length ? RM_AUTO : k - 1;
/** the mode's name: "Off", "Tour", "Auto" (the ride's pages: in capitals) */
export const rrName = (P, md) => md === RM_OFF ? 'Off' : md === RM_AUTO ? 'Auto' : P.eb.md[md][0];

/** one second of riding with the trainer's power and cadence (none: CAD_PLAN) -> the bits RE_*. After the finish the road is flat, the motor
 *  off and the battery left alone: a free ride until the rider stops */
export function rrSec(R, pw, cad) {
  const P = R.P, E = P.eb; let r = 0;
  R.g = R.done ? 0 : profGrade(P, R.i); R.m = 0;
  if (E && !R.done) {
    if (R.md === RM_AUTO && R.t % AUTO_S === 0) R.f += clampF(autoFactor(E, R.x, P.len, R.bat) - R.f, -AUTO_STEP, AUTO_STEP);
    if (R.bat > 0) {
      R.m = motorW(E.sys, R.f, pw, R.v, cad > 0 ? cad : CAD_PLAN); R.bat -= drainWh(E.sys, R.m);
      if (R.bat <= 0) { R.bat = 0; r |= RE_EMPTY; }
    }
  }
  R.t++;
  R.v = rideStep(R.v, pw, R.m, R.g, 1, P);
  rrGo(R, R.x + R.v);
  if (!R.done && R.x >= P.st[R.s]) {
    R.sd = P.st[R.s] - R.sx; R.su = R.up - R.sup; R.sx = P.st[R.s]; R.sup = R.up; R.s++;
    if (R.s >= P.st.length) { R.done = true; R.g = 0; R.m = 0; r |= RE_FINISH; } else r |= RE_STAGE;
  }
  R.fg = R.done ? 0 : Math.round(feelGrade(R.g, R.m, R.v, P.kg) * 10);
  return r;
}
/** on to metre x: the rises on the way are the climb */
function rrGo(R, x) {
  const P = R.P;
  if (!R.done) {
    let h = profEle(P, R.x, R.i); const j = profSeg(P, x, R.i);
    while (R.i < j) { const q = P.e[R.i + 1]; if (q > h) R.up += (q - h) / 10; h = q; R.i++; }
    const q = profEle(P, x, R.i); if (q > h) R.up += (q - h) / 10;
  }
  R.x = x;
}
/** metres and climb left on the route */
export const rrLeft = R => R.done ? 0 : Math.max(0, R.P.len - R.x);
export const rrUpLeft = R => R.done ? 0 : Math.max(0, R.P.up - R.up);
/** the battery in percent of a full one (100 at the start; 0 only when it is empty) */
export function rrPct(R) { const E = R.P.eb; if (!E || R.bat <= 0) return 0; const p = Math.round(clampF(R.bat / E.wh, 0, 1) * 100); return p < 1 ? 1 : p; }
/** Wh needed from metre x to the finish with f % support: the table between two modes in proportion (Auto) */
export function rrNeed(P, f, x) {
  const E = P.eb; let pf = 0, pn = 0;
  for (let k = 0; k < E.md.length; k++) { const n = needFrom(E.nd, k, x, P.len), q = E.md[k][1]; if (f <= q) return pn + (n - pn) * (f - pf) / (q - pf); pf = q; pn = n; }
  return pn;
}
/** metres until the battery is empty with the support now (0: it is), -1 = it lasts to the finish */
export function rrEmpty(R) {
  const P = R.P; if (R.done) return -1; if (R.bat <= 0) return 0; if (R.f <= 0) return -1;
  const n0 = rrNeed(P, R.f, R.x); if (n0 <= R.bat) return -1;
  let lo = R.x, hi = P.len; // the need falls along the route: where has it fallen by what the battery holds?
  for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (n0 - rrNeed(P, R.f, m) > R.bat) hi = m; else lo = m; }
  return lo - R.x;
}
/** the summary's numbers: metres, climb (m), average speed (m/s) over t seconds, stages done / in the route; with the e-bike Wh used, % left */
export function rrSum(R, t) {
  const P = R.P, E = P.eb, o = { rt: P.id, rn: P.name, d: Math.round(R.x), up: Math.round(R.up), v: t > 0 ? R.x / t : 0, sn: R.s, sN: P.st.length, ebn: null, used: 0, left: 0 };
  if (E) { o.ebn = E.n; o.used = Math.round(E.wh - R.bat); o.left = rrPct(R); }
  return o;
}
/** the route's numbers into the upload body b (POST /api/watch/activity: tools/watch-feed.mjs validateAct) */
export function rrBody(b, o) {
  b.rt = o.rt; b.dist = o.d; b.climb = o.up; if (o.ebn != null) b.eb = { n: o.ebn, used: o.used, left: o.left };
  return b;
}
