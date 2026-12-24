// The rider's own numbers (24.12., owner: "nochmal alles neu denken, so dass es Sinn macht"): FTP, max heart rate, resting heart rate and
// weight are ONE set, the same on the phone and the laptop. They are edited in one sheet (js/numbers-ui.js: Profile and Indoor), the
// laptop's Rider settings show the same values, and every change goes through saveNumbers() (js/account.js).
// Each number carries the time it was changed (settings.numAt), so the newest value wins wherever it was typed, tested or weighed, and a
// device with older settings never takes it back. Pure functions, no DOM and no storage: the host uses them too (tools/accounts-api.mjs).
import { best, perSecond, testResult } from './stats.js';
import { HR_ZONES } from './workouts.js';

/** the numbers and what travels with them; the time of a group is settings.numAt[group] */
export const GROUPS = {
  ftp: ['ftp', 'ftpAuto', 'ftpAutoAt', 'ftpNews', 'ftpSrc', 'ftpSrcAt'], // ftpSrc: 'test' | 'easy' | 'entered' | 'rides'
  hrMax: ['hrMax'], hrRest: ['hrRest'], born: ['birthYear'],
  kg: ['riderKg', 'riderKgAt'], // riderKgAt: the weigh-in this weight comes from (js/bodycard.js, tools/body-api.mjs)
};
export const RANGE = { ftp: [60, 700], hrMax: [120, 230], hrRest: [30, 110], riderKg: [30, 200], birthYear: [1900, new Date().getFullYear()] };
const T = v => Number.isFinite(+v) && +v > 0 ? +v : 0;
/** when this group was last changed (0 = never since the numbers have times) */
export const stampOf = (s, g) => Math.max(T(s?.numAt?.[g]), g === 'kg' ? T(s?.riderKgAt) : 0);
const same = (a, b) => (a ?? null) === (b ?? null) || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** the numbers of `next` that differ from `prev` get the time `now` (writes into next); returns the changed groups */
export function stampNumbers(next, prev, now = Date.now()) {
  const out = [];
  for (const [g, keys] of Object.entries(GROUPS)) if (keys.some(k => !same(next[k], prev?.[k]))) {
    out.push(g); next.numAt = { ...(next.numAt || {}), [g]: now };
    if (g === 'ftp' && !same(next.ftp, prev?.ftp) && same(next.ftpSrcAt, prev?.ftpSrcAt)) { next.ftpSrc = 'entered'; next.ftpSrcAt = now; } // typed in a place that does not say where it comes from
  }
  return out;
}
/** the newer numbers of `other` go into `into` (changed in place). Without times on both sides `into` keeps its value, or takes the
 *  other one with tie = true (the other settings are the newer ones). Returns true when something changed. */
export function mergeNumbers(into, other, tie = false) {
  if (!other || typeof other !== 'object') return false; let moved = false;
  for (const [g, keys] of Object.entries(GROUPS)) {
    const a = stampOf(into, g), b = stampOf(other, g), main = keys[0], has = other[main] != null;
    if (!(b > a || (a === b && !b && has && (tie || into[main] == null)))) continue;
    for (const k of keys) { if (same(into[k], other[k])) continue; moved = true; if (other[k] == null) delete into[k]; else into[k] = other[k]; }
    if (b && T(into.numAt?.[g]) !== T(other.numAt?.[g])) { into.numAt = { ...(into.numAt || {}) }; if (T(other.numAt?.[g])) into.numAt[g] = +other.numAt[g]; else delete into.numAt[g]; }
  }
  return moved;
}
/** only the numbers of a settings object, checked (what goes over the line; a time from the future counts as now) */
export function pickNumbers(s, now = Date.now()) {
  const out = {}, at = {}; if (!s || typeof s !== 'object') return out;
  for (const [g, keys] of Object.entries(GROUPS)) { const t = T(s.numAt?.[g]); if (t) at[g] = Math.min(t, now + 60e3);
    for (const k of keys) { const v = s[k]; if (v == null) continue;
      if (RANGE[k]) { if (+v >= RANGE[k][0] && +v <= RANGE[k][1]) out[k] = +v; }
      else if (k === 'ftpAuto') out[k] = v !== false;
      else if (k === 'ftpSrc') { if (['test', 'easy', 'entered', 'rides'].includes(v)) out[k] = v; }
      else if (k === 'ftpNews') { if (typeof v === 'object' && JSON.stringify(v).length < 1000) out[k] = v; }
      else if (T(v)) out[k] = +v; } }
  if (Object.keys(at).length) out.numAt = at; return out;
}
/** the automatic FTP step leaves a tested or typed FTP alone for two weeks (js/handy.js) */
export const ftpFresh = (s, now = Date.now()) => ['test', 'entered'].includes(s?.ftpSrc) && now - T(s.ftpSrcAt) < 14 * 864e5;

// ---- zones ----
export const POWER_ZONES = [[55, 'Z1', '#6b7480', 'Recovery'], [75, 'Z2', '#2f8fe0', 'Endurance'], [90, 'Z3', '#2fb36b', 'Tempo'], [105, 'Z4', '#f2b630', 'Threshold'], [120, 'Z5', '#ff8a1f', 'VO2max'], [150, 'Z6', '#ff4f3c', 'Anaerobic'], [1e9, 'Z7', '#c43cff', 'Sprint']];
const HR_COL = ['#6b7480', '#2f8fe0', '#2fb36b', '#ff8a1f', '#ff4f3c'], HR_NAME = ['Easy', 'Endurance', 'Tempo', 'Threshold', 'Maximum'];
/** [{ z, name, col, lo, hi }] in W; hi null = open */
export const powerZones = ftp => ftp > 0 ? POWER_ZONES.map(([p, z, col, name], i) => ({ z, name, col, lo: i ? Math.round(POWER_ZONES[i - 1][0] / 100 * ftp) : 0, hi: p > 1e6 ? null : Math.round(p / 100 * ftp) - 1 })) : [];
/** the five heart-rate zones of the workouts (js/workouts.js HR_ZONES, % of max HR) in bpm */
export const hrZones = max => max > 0 ? HR_ZONES.map(([lo, hi], i) => ({ z: 'Z' + (i + 1), name: HR_NAME[i], col: HR_COL[i], lo: Math.round(lo / 100 * max), hi: Math.round(hi / 100 * max) - (i < 4 ? 1 : 0) })) : [];
export const hrZoneOf = (hr, max) => { if (!(hr > 0) || !(max > 0)) return null; const p = hr / max * 100; let i = HR_ZONES.length - 1; while (i > 0 && p < HR_ZONES[i][0]) i--; return p < HR_ZONES[0][0] ? null : 'Z' + (i + 1); };

// ---- heart rate: the highest value really held ----
/** max heart rate from the age (Tanaka 2001: 208 − 0.7 × age), only until a real one is known: single people are up to 20 bpm off */
export const hrFromAge = (birthYear, now = Date.now()) => birthYear > 1900 ? Math.round(208 - 0.7 * (new Date(now).getFullYear() - birthYear)) : 0;
/** the max heart rate to work with: { v, est } or null; est = only from the age */
export const maxHrOf = s => s?.hrMax > 0 ? { v: +s.hrMax, est: false } : hrFromAge(s?.birthYear) ? { v: hrFromAge(s.birthYear), est: true } : null;
/** the highest heart rate held for `sec` seconds (a strap's single spike does not count); 0 without heart rate */
export function heldHr(samples, sec = 5) {
  const hr = perSecond(samples || []).hr; let top = 0;
  for (let i = sec - 1; i < hr.length; i++) { if (!(hr[i] > top)) continue; let lo = hr[i]; for (let j = i - sec + 1; j < i && lo > top; j++) lo = Math.min(lo, hr[j]); if (lo > top && lo <= 230) top = lo; }
  return Math.round(top);
}
/** the highest held heart rate over the activities: { v, date } or null */
export function peakHr(acts, days = 365, now = Date.now()) {
  let r = null; for (const a of acts || []) { if (a.kraft || !a.samples?.length || !(a.date > now - days * 864e5)) continue; const v = heldHr(a.samples); if (v >= 120 && v > (r?.v || 0)) r = { v, date: a.date }; }
  return r;
}

// ---- the easy test: heart rate rises in a straight line with the watts, so a few easy stages show where the maximum would be (the YMCA
// submaximal bike test: stop at 85 % of the max heart rate, extend the line to 100 %). FTP = 75 % of the watts there, as in the ramp test. ----
export const EASY_STOP = 0.85;
/** stages [{ w, hr }] (average of the last 45 s of each finished stage), max = max heart rate, est: only from the age
 *  -> { w, lo, hi, top (W at the max heart rate) } ; w 0 = not enough for a line. The range is what a max heart rate off by 5 bpm (own) or 10 bpm (age) makes. */
export function easyResult(stages, max, est = false) {
  const p = (stages || []).filter(s => s.w > 0 && s.hr >= 0.55 * max), none = { w: 0, lo: 0, hi: 0, top: 0 }; if (!(max > 0) || p.length < 3) return none;
  const n = p.length, mw = p.reduce((a, s) => a + s.w, 0) / n, mh = p.reduce((a, s) => a + s.hr, 0) / n, k = p.reduce((a, s) => a + (s.w - mw) * (s.hr - mh), 0) / (p.reduce((a, s) => a + (s.w - mw) ** 2, 0) || 1);
  const last = p[n - 1]; if (!(k > 0.05) || last.hr < 0.7 * max || last.hr - p[0].hr < 8) return none; // too easy so far, or a strap that does not follow the watts
  const at = h => (mw + (h - mh) / k) * 0.75, d = est ? 10 : 5; return { w: Math.round(at(max)), lo: Math.round(at(max - d)), hi: Math.round(at(max + d)), top: Math.round(at(max) / 0.75) };
}

// ---- fitness tests ----
/** min: about how long it takes; easy and ramp end before their last step */
export const TESTS = { easy: { name: 'Easy test', min: 25 }, ramp: { name: 'Ramp test', min: 35, best: 'Best minute', sec: 60, k: 0.75 }, ftp20: { name: '20-min test', best: 'Best 20 min', sec: 1200, k: 0.95 } };
/** the FTP a test is built on (its watts are % of it): the rider's own value when it is known where it comes from or is not just the preset
 *  250 W, else a careful guess: 2 W/kg or what the rides already show. Too low only makes a test a little longer, too high spoils it. */
export function testBase(s, ev = null) {
  if (s?.ftp > 0 && (s.ftpSrc || s.numAt?.ftp || +s.ftp !== 250)) return Math.round(+s.ftp);
  return Math.round(Math.max(2 * (+s?.riderKg || 75), ev?.w || 0, ev?.floor || 0) / 5) * 5;
}
/** what a test ride gave: { id, w (new FTP, 0 = too short), best (W), hr (highest held) } */
export function testOutcome(id, samples) {
  const t = TESTS[id]; if (!t?.sec) return null; const s = samples || [];
  return { id, w: testResult(id, s), best: Math.round(best(s.map(x => x[2] || 0), t.sec)), hr: heldHr(s) };
}
/** the tests ridden so far, newest first: [{ id, name, date, w, applied }] */
export function testHistory(rides) {
  return (rides || []).filter(r => r.date && !r.unsaved && (TESTS[r.workoutId] || r.ftpTest > 0 || r.ftpEasy > 0)).sort((a, b) => b.date - a.date)
    .map(r => ({ id: r.workoutId, name: TESTS[r.workoutId]?.name || 'Fitness test', date: r.date, w: r.ftpTest || r.ftpEasy || (TESTS[r.workoutId]?.sec ? testResult(r.workoutId, r.samples) : 0), applied: !!r.ftpTest || !!r.ftpEasyOn, est: !!r.ftpEasy })).filter(t => t.w > 0);
}
