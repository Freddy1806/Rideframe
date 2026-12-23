// E-bike simulation (23.12., Freddy: "I want to simulate an e-bike: a model with its battery, and it works out whether the
// battery lasts for the route, or sets the difficulty so that it does"). One model for the phone's forecast and for the
// watch's ride on the trainer (garmin/source/RouteRide.mc is a port of the functions marked "watch"):
//   the rider pedals P watts; the motor adds factor x P, never more than its peak power or its torque at this cadence, and
//   fades out towards 25 km/h (EU pedelec); the battery pays motor power / efficiency plus a little for the electronics.
//   Speed comes from the app's road physics (js/physics.js: gravity, rolling, air) with the weight of rider and e-bike.
// What it cannot know: wind, cold (a battery at 0 degrees holds clearly less), tyre pressure, stops, how evenly one pedals.
// So the forecast is an estimate; the ride itself counts the battery down from what the motor really gave.
// Pure, no DOM (tests: tools/ebike-test.mjs). Sources of the figures: garmin/README.md, "Route ride and e-bike".
import { step as physStep } from './physics.js';
import { gradeAt, segAt } from './elevation.js';

const G = 9.81, RHO = 1.2, DRIVE = 0.975;
export const CUT_KMH = 25, FADE_KMH = 1.5; // full support up to 24 km/h, none from 25.5 km/h
export const USABLE = 0.95;                // of the printed capacity (a healthy battery at about 20 degrees)
export const RESERVE = 0.05;               // Auto arrives with this share of the battery left
export const PLAN_RESERVE = 0.10;          // the forecast recommends a mode only when this much is left
export const BASE_W = 3;                   // display and electronics while riding
export const CAD_PLAN = 75;                // the forecast's cadence (the motor's torque limit)
export const WALK = 1.0;                   // m/s: slower than this the forecast pushes the bike
export const CURVE_N = 32;                 // the watch's table: energy still needed at 33 places along the route

/** motor systems: peak power (W), torque at the crank (Nm), efficiency battery -> crank, modes [name, support in % of the
 *  rider's power]. Bosch: bosch-ebike.com (SX 60 Nm / 600 W; modes Eco 60, Tour 140, Sport 240, Sprint 280, Turbo 340 %). */
export const SYSTEMS = {
  'bosch-sx': { n: 'Bosch Performance Line SX', maxW: 600, nm: 60, eff: 0.78, modes: [['Eco', 60], ['Tour', 140], ['Sprint', 280], ['Turbo', 340]] },
  'bosch-cx': { n: 'Bosch Performance Line CX', maxW: 600, nm: 85, eff: 0.78, modes: [['Eco', 60], ['Tour', 140], ['Sport', 240], ['Turbo', 340]] },
  light: { n: 'Light motor (50 Nm, 300 W)', maxW: 300, nm: 50, eff: 0.78, modes: [['Eco', 50], ['Mid', 100], ['High', 200]] },
  strong: { n: 'Strong motor (85 Nm, 600 W)', maxW: 600, nm: 85, eff: 0.78, modes: [['Eco', 60], ['Tour', 140], ['Sport', 240], ['Turbo', 340]] },
};
/** what kind of bike: rolling resistance and drag area (rider on it) */
export const KINDS = { road: { n: 'Road', crr: 0.0045, cda: 0.34 }, gravel: { n: 'Gravel', crr: 0.0065, cda: 0.37 }, trekking: { n: 'Trekking', crr: 0.008, cda: 0.55 }, mtb: { n: 'MTB', crr: 0.012, cda: 0.6 } };
/** the bikes to pick from: weight (kg, maker's figure), battery (Wh), ext = range extender (Wh, kg), motor system, kind.
 *  Cube Nuroad Hybrid C:62 SLT 400X 12.9 kg / Race 400X 14 kg, Bosch SX, CompactTube 400, PowerMore 250 (+1.5 kg):
 *  bike-magazin.de and tour-magazin.de, read 23.12.2026. The three without a maker are typical values to start from. */
export const BIKES = [
  { id: 'cube-nuroad-hybrid-slt', n: 'Cube Nuroad Hybrid C:62 SLT 400X', kg: 12.9, wh: 400, ext: [250, 1.5], sys: 'bosch-sx', kind: 'gravel' },
  { id: 'cube-nuroad-hybrid-race', n: 'Cube Nuroad Hybrid C:62 Race 400X', kg: 14, wh: 400, ext: [250, 1.5], sys: 'bosch-sx', kind: 'gravel' },
  { id: 'e-gravel', n: 'E-gravel / e-road (light motor)', kg: 14, wh: 360, sys: 'light', kind: 'gravel' },
  { id: 'e-trekking', n: 'E-trekking', kg: 25, wh: 625, sys: 'bosch-cx', kind: 'trekking' },
  { id: 'e-mtb', n: 'E-MTB', kg: 24, wh: 750, sys: 'strong', kind: 'mtb' },
];
const num = (v, lo, hi, d) => { const x = v == null || v === '' ? NaN : +v; return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().replace(/\s+/g, ' ').slice(0, n);

/** a stored choice ({ id, n?, kg?, wh?, ext?: bool, sys?, kind?, mode?: 'auto' | index, riderW? }) -> the complete, valid setup.
 *  Own figures win over the list's (the battery of the same model differs by year; a rack and bags weigh). */
export function setupOf(s = {}) {
  const b = BIKES.find(x => x.id === s.id) || null, sysK = SYSTEMS[s.sys] ? s.sys : b?.sys || 'bosch-sx', kindK = KINDS[s.kind] ? s.kind : b?.kind || 'gravel', sys = SYSTEMS[sysK];
  const ext = !!(s.ext && b?.ext), kg = num(s.kg, 6, 60, b?.kg ?? 16), wh = num(s.wh, 50, 3000, b?.wh ?? 400);
  const mode = s.mode === 'auto' || s.mode == null ? 'auto' : Math.round(num(s.mode, 0, sys.modes.length - 1, 0));
  return { id: b?.id || 'custom', n: clean(s.n, 40) || b?.n || 'My e-bike', kg, wh, ext, extWh: ext ? b.ext[0] : 0, extKg: ext ? b.ext[1] : 0, canExt: !!b?.ext, sys: sysK, kind: kindK, mode,
    riderW: s.riderW == null ? null : Math.round(num(s.riderW, 40, 500, 150)) };
}
/** the numbers the model rides with: setup + rider -> { kg (all of it), crr, cda, sys, wh (printed), usable (Wh), modes, riderW } */
export function modelOf(setup, { riderKg = 75, ftp = 200, extraKg = 0 } = {}) {
  const s = setupOf(setup), sys = SYSTEMS[s.sys], kind = KINDS[s.kind], wh = s.wh + s.extWh;
  return { name: s.n, kg: num(riderKg, 30, 200, 75) + s.kg + s.extKg + num(extraKg, 0, 60, 0), crr: kind.crr, cda: kind.cda, sys, wh, usable: wh * USABLE, modes: sys.modes,
    riderW: s.riderW ?? defaultRiderW(ftp), mode: s.mode };
}
/** the rider's own power for a long day out when none is given: 60 % of the FTP */
export const defaultRiderW = ftp => Math.round(num(ftp, 60, 600, 200) * 0.6 / 5) * 5;

// ---------------- the model (watch: RouteRide.mc) ----------------
/** watch: how much of the support is left at speed v (m/s): 1 up to 24 km/h, 0 from 25.5 km/h */
export function fade(v, cut = CUT_KMH) { const k = v * 3.6, a = cut - 1; return k <= a ? 1 : k >= a + FADE_KMH ? 0 : 1 - (k - a) / FADE_KMH; }
/** watch: the motor's power at the crank (W): factor in % of the rider's power, limited by peak power and by torque x cadence */
export function motorW(sys, factorPct, riderW, v, cad = CAD_PLAN) {
  if (!(riderW >= 5) || !(factorPct > 0)) return 0;
  const tq = sys.nm * 2 * Math.PI * Math.max(0, cad) / 60;
  return Math.max(0, Math.min(riderW * factorPct / 100, sys.maxW, tq)) * fade(v);
}
/** watch: what the battery pays for one second (Wh) */
export const drainWh = (sys, mW, dt = 1) => (mW / sys.eff + BASE_W) * dt / 3600;
/** watch: one step of the ride: speed after dt seconds with rider + motor on this gradient (js/physics.js, the e-bike's numbers) */
export function rideStep(v, riderW, mW, gradePct, dt, M) { return physStep(v, riderW + mW, gradePct, dt, { mass: M.kg, crr: M.crr, cda: M.cda, rho: RHO, drivetrain: DRIVE }); }
/** watch: the gradient the trainer is given so the legs feel the motor: the road's gradient minus what the motor's push is
 *  worth at this speed (below 9 km/h the speed counts as 9, or a slow start would flatten a wall). -15 … +20 %. */
export function feelGrade(gradePct, mW, v, kg) { const g = gradePct - 100 * (mW * DRIVE) / (kg * G * Math.max(v, 2.5)); return Math.max(-15, Math.min(20, g)); }
/** the rider's power on a gradient: all of it up to -2 %, less and less down to none at -6 % (nobody pedals down a pass) */
export function pedalW(riderW, gradePct) { return gradePct >= -2 ? riderW : gradePct <= -6 ? 0 : riderW * (gradePct + 6) / 4; }
/** the fastest the forecast lets a descent run (m/s): brakes before the bends */
const V_MAX = 45 / 3.6;

/** rides the profile from metre `from` to the end, second by second. o: { M (modelOf), factor (%), battery (Wh at the start;
 *  Infinity = only count), riderW?, curve? (n: energy used at n + 1 places) } ->
 *  { sec, wh (used), left, emptyAt (metre along where the battery ran out, or null), pushM (metres pushed), motorSec, curve? } */
export function simulate(profile, o) {
  const M = o.M, sys = M.sys, end = profile.d[profile.d.length - 1], from = Math.max(0, Math.min(end, o.from || 0)), pw = o.riderW ?? M.riderW, n = o.curve || 0;
  let x = from, v = o.v0 ?? 4, t = 0, used = 0, bat = o.battery ?? Infinity, emptyAt = null, push = 0, mSec = 0, i = segAt(profile, x), k = 0;
  const curve = n ? new Array(n + 1).fill(0) : null, mark = () => { while (curve && k <= n && x >= from + (end - from) * k / n - 1e-6) curve[k++] = used; };
  mark();
  const tMax = 48 * 3600;
  while (x < end && t < tMax) {
    i = segAt(profile, x, i); const g = gradeAt(profile, x, i), p = pedalW(pw, g);
    const m = bat > 0 ? motorW(sys, o.factor, p, v) : 0, e = bat > 0 ? drainWh(sys, m, 1) : 0;
    v = rideStep(v, p, m, g, 1, M); if (v > V_MAX) v = V_MAX; if (v < WALK) { v = WALK; push += WALK; }
    x += v; t++; used += e; if (m > 0) mSec++;
    if (bat !== Infinity) { bat -= e; if (bat <= 0 && emptyAt == null) { emptyAt = Math.min(end, Math.round(x)); bat = 0; } }
    mark();
  }
  if (curve) while (k <= n) curve[k++] = used;
  return { sec: t, wh: used, left: bat === Infinity ? Infinity : Math.max(0, bat), emptyAt, pushM: Math.round(push), motorSec: mSec, ...(curve ? { curve } : {}) };
}

/** the forecast for a route: every mode of the bike and Auto.
 *  -> { M, usable, modes: [{ name, factor, wh (needed for the whole route), sec, left (Wh), leftPct, emptyAt, ok }],
 *       best (index of the strongest mode that leaves PLAN_RESERVE, -1 = none), off: { sec } (the same ride without a motor),
 *       auto: { factor (the support that just lasts, %), sec, leftPct, capped (true = even Turbo leaves more) } } */
export function forecast(profile, setup, rider = {}) {
  const M = modelOf(setup, rider), cap = M.wh;
  const modes = M.modes.map(([name, factor]) => { const need = simulate(profile, { M, factor }), real = simulate(profile, { M, factor, battery: M.usable });
    return { name, factor, wh: Math.round(need.wh), sec: real.sec, left: Math.round(real.left), leftPct: Math.round(real.left / cap * 100), emptyAt: real.emptyAt, pushM: real.pushM, ok: real.emptyAt == null && real.left >= cap * PLAN_RESERVE }; });
  let best = -1; modes.forEach((m, i) => { if (m.ok) best = i; });
  const off = simulate(profile, { M, factor: 0, battery: 0 });
  // Auto: the support that uses the battery down to the reserve, found by halving (the need grows with the support)
  const budget = M.usable - cap * RESERVE, top = M.modes[M.modes.length - 1][1], needAt = f => simulate(profile, { M, factor: f }).wh;
  let f = top, capped = true;
  if (needAt(top) > budget) { capped = false; let lo = 0, hi = top; for (let n = 0; n < 12; n++) { const mid = (lo + hi) / 2; if (needAt(mid) > budget) hi = mid; else lo = mid; } f = lo; }
  const a = simulate(profile, { M, factor: f, battery: M.usable });
  return { M, usable: Math.round(M.usable), modes, best, off: { sec: off.sec, pushM: off.pushM }, auto: { factor: Math.round(f), sec: a.sec, leftPct: Math.round(a.left / cap * 100), capped, emptyAt: a.emptyAt } };
}

// ---------------- the watch's table ----------------
/** what the watch needs to ride this route as this e-bike (small, whole numbers):
 *  { n (name, <= 20), kg (all of it, x10), crr (x10000), cda (x100), mw (peak W), nm, eff (%), wh (usable Wh), m (start mode:
 *    -1 Auto, else index), md: [[name, %], …], pw (the forecast's rider watts),
 *    nd: [[Wh still needed at 0/32, 1/32 … 32/32 of the route], one row per mode] } */
export function watchPlan(profile, setup, rider = {}) {
  const M = modelOf(setup, rider);
  const nd = M.modes.map(([, factor]) => { const c = simulate(profile, { M, factor, curve: CURVE_N }).curve, tot = c[c.length - 1]; return c.map(u => Math.max(0, Math.round(tot - u))); });
  return { n: M.name.slice(0, 20).trim(), kg: Math.round(M.kg * 10), crr: Math.round(M.crr * 10000), cda: Math.round(M.cda * 100), mw: M.sys.maxW, nm: M.sys.nm, eff: Math.round(M.sys.eff * 100),
    wh: Math.round(M.usable), cap: Math.round(M.wh), m: M.mode === 'auto' ? -1 : M.mode, md: M.modes.map(([n, f]) => [n, f]), pw: M.riderW, nd };
}
/** watch: Wh still needed from metre x on in mode row `r` of a table (linear between the table's places) */
export function needFrom(nd, r, x, len) { const row = nd[r], n = row.length - 1, u = Math.max(0, Math.min(1, len > 0 ? x / len : 1)) * n, k = Math.min(n - 1, Math.floor(u)); return row[k] + (row[k + 1] - row[k]) * (u - k); }
/** watch: Auto's support (%) at metre x with `left` Wh in the battery: the strongest support whose need for the rest fits
 *  into the battery minus the reserve; between two modes in proportion; below the weakest mode in proportion down to none. */
export function autoFactor(plan, x, len, left) {
  const budget = left - plan.cap * RESERVE, md = plan.md; if (!(budget > 0)) return 0;
  let pf = 0, pn = 0; // the row below: no support needs nothing
  for (let r = 0; r < md.length; r++) { const need = needFrom(plan.nd, r, x, len), f = md[r][1];
    if (need > budget) return need > pn ? pf + (f - pf) * (budget - pn) / (need - pn) : pf;
    pf = f; pn = need; }
  return pf;
}
/** the plan a watch may be given (server: tools/watch-feed.mjs): null when anything is off */
export function validPlan(p) {
  if (!p || typeof p !== 'object') return null;
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!int(p.kg, 300, 3000) || !int(p.crr, 10, 400) || !int(p.cda, 10, 150) || !int(p.mw, 50, 1500) || !int(p.nm, 10, 200) || !int(p.eff, 40, 100) || !int(p.wh, 20, 4000) || !int(p.cap, 20, 4000) || !int(p.pw, 20, 600)) return null;
  if (!Array.isArray(p.md) || p.md.length < 1 || p.md.length > 5 || !int(p.m, -1, p.md.length - 1)) return null;
  const md = []; for (const m of p.md) { if (!Array.isArray(m) || !int(m[1], 1, 600)) return null; const n = clean(m[0], 8); if (!n) return null; md.push([n, m[1]]); }
  if (!Array.isArray(p.nd) || p.nd.length !== md.length) return null;
  const nd = []; for (const r of p.nd) { if (!Array.isArray(r) || r.length !== CURVE_N + 1 || !r.every(v => int(v, 0, 20000))) return null; nd.push([...r]); }
  return { n: clean(p.n, 20) || 'E-bike', kg: p.kg, crr: p.crr, cda: p.cda, mw: p.mw, nm: p.nm, eff: p.eff, wh: p.wh, cap: p.cap, m: p.m, md, pw: p.pw, nd };
}
