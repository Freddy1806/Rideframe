// 1.13.1 (the owner's first ride with 1.13.0 on his fenix 8: "everything is extremely jerky, in the workout chooser the touchscreen does
// not work at all, not even the buttons scroll"): the cost of a frame and of an input, measured on the JS twin. js/watchscreens.js draws
// what garmin/source/Draw.mc draws, call for call, and js/watchflow.js handles what Flow.mc handles, so the number of text measurements
// (dc.getTextWidthInPixels) and texts drawn per frame here is the number the watch makes; the milliseconds are this machine's (Node), only
// good for before / after. garmin/tests/ZzPerfTest.mc measures the same cases on the watch (System.getTimer()).
// Data as the server sends it: 24 ride workouts like GET /api/watch/rides (tools/watch-api.mjs rideWorkouts: the built-ins through
// js/watchtrainer.js wkFromRide, folded repeats, plus the account's own ones), a strength setup with 21 exercises with last time's sets.
// Usage: node tools/watch-perf.mjs [--json]
import { Dc } from '../js/watchdc.js';
import { screen, palette } from '../js/watchscreens.js';
import { newFlow, handle, SCR, setRides, newRec, listItems, homeItems, tPages } from '../js/watchflow.js';
import { newLink, newRide, newWk, wkAt, wkFromRide } from '../js/watchtrainer.js';
import { TOP } from '../js/watchfields.js';
import * as WO from '../js/workouts.js';

export const NOW = 1700000000, RUNS = 30, DEV = 'fenix8solar47mm';

/** what GET /api/watch/rides sends (tools/watch-api.mjs rideWorkouts, without the account's settings): the built-ins in watts at FTP 250,
 *  then own workouts (copies with other names / ids) up to 24 */
export function perfRides() {
  WO.setFtp(250);
  const out = [], seen = new Set();
  for (const w of WO.WORKOUTS.filter(x => x.coach).concat(WO.WORKOUTS.filter(x => !x.coach))) {
    if (out.length >= 24 || seen.has(String(w.id))) continue;
    const c = wkFromRide({ ...w, cat: WO.rideCat(w) }, 250, WO.isHard); if (!c) continue;
    seen.add(c.id); out.push(c);
  }
  for (let k = 0; out.length < 24; k++) { const b = out[k % out.length]; out.push({ ...structuredClone(b), id: 'my' + k, n: ('My ' + b.n + ' variant ' + k).slice(0, 24) }); }
  return out;
}
/** a strength setup like GET /api/watch/strength/setup: the 21 standard exercises with last time's sets, a workout */
export function perfSetup() {
  const ex = TOP.map((e, i) => ({ ...e, s: e.t === 'time' ? [[0, 90], [0, 60]] : [[40 + i * 2.5, 10], [40 + i * 2.5, 8], [37.5 + i * 2.5, 8], [35, 12]], b: 60 + i }));
  return { v: 1, unit: 'kg', rest: 90, ex, top: TOP.map(e => e.id), recent: ['bench', 'squat', 'dead'],
    workouts: [{ id: 'w1', n: 'Push day', it: [['bench', 4, 8, 80, 120], ['ohp', 3, 8, 50, 90], ['dip', 3, 12, 0, 90]] }] };
}
/** a Dc that counts what the watch pays for: text measurements (nW), font metric calls (nM: getFontHeight / getFontAscent / getFontDescent),
 *  texts drawn (nT), shapes drawn (nS: fills, arcs, lines, circles) and every dc call (n, with setColor / setPenWidth) */
class CountDc extends Dc {
  constructor(o) { super(o); this.nW = 0; this.nT = 0; this.nM = 0; this.nS = 0; this.n = 0; }
  getTextWidthInPixels(t, f) { this.nW++; this.n++; return super.getTextWidthInPixels(t, f); }
  getFontHeight(f) { this.nM++; this.n++; return super.getFontHeight(f); }
  getFontAscent(f) { this.nM++; this.n++; return super.getFontAscent(f); }
  getFontDescent(f) { this.nM++; this.n++; return super.getFontDescent(f); }
  drawText(...a) { this.nT++; this.n++; return super.drawText(...a); }
  setColor(c) { this.n++; return super.setColor(c); }
  setPenWidth(w) { this.n++; return super.setPenWidth(w); }
}
for (const k of ['fillCircle', 'drawCircle', 'drawArc', 'drawLine', 'fillRectangle', 'fillRoundedRectangle', 'drawRoundedRectangle', 'fillPolygon'])
  CountDc.prototype[k] = function (...a) { this.nS++; this.n++; return Dc.prototype[k].apply(this, a); };
const mk = o => { const F = newFlow(perfSetup(), { id: () => 'x', last: 'trainer', ...o }); setRides(F, perfRides(), 250); return F; };
/** the trainer connected (KICKR), its chooser at step lev (2: the category with the most workouts, VO2max) */
export function tpick(lev, o) {
  const F = mk(o); F.link = newLink(''); Object.assign(F.link, { st: 'ready', name: 'KICKR CORE 2', ctl: true, ever: true, pw: 250, cad: 90, at: NOW, cadAt: NOW });
  F.scr = SCR.TPICK; F.tlev = lev; F.tcat = 'v'; F.sel = lev === 1 ? 2 : (lev === 2 ? 3 : 1);
  return F;
}
/** 1.13.3: the trainer's ride 30 minutes into a VO2max workout (free: none) on its page pg (tPages: target, wk, skip, body, stats) */
function trec(pg, free) {
  const F = tpick(0); const R = F.tr = newRide(NOW - 1800, 300); Object.assign(R, { t: 1800, pwSum: 250 * 1800, kj: 450, hrSum: 150 * 1800, hrN: 1800, hrMax: 172, bN: 600, bSum: 250 * 600, cadSum: 90 * 1800, cadN: 1800 });
  if (!free) { const W = F.wk = newWk(F.rides.find(w => w.c === 'v')); wkAt(W, 1800); }
  R.pg = tPages(F).indexOf(pg); F.hr = 150; F.hrAt = NOW; F.scr = SCR.TREC;
  return F;
}
/** an outdoor recording (sport sp, the default pages) an hour in, on page pg */
function rec(sp, pg) {
  const F = mk({ last: sp }); F.sp = sp; F.hr = 150;
  const R = newRec(NOW - 3600); Object.assign(R, { t: 3600, d: 30000, v: 8.5, hr: 150, cad: 88, pw: 240, p3: [240, 240, 240], pwSum: 240 * 3600, gain: 420, kcal: 900, pg, lapT0: 3000, lapD0: 25000 });
  F.rec = R; F.scr = SCR.REC; return F;
}
/** a recording on its own pages ids (the phone's editor: 1 to 6 fields) */
function recPage(sp, ids) { const F = rec(sp, 0); F.cfg = { ...F.cfg, [sp]: { ...F.cfg[sp], p: [ids] } }; return F; }
const dataPage = () => rec('ride', 0);
/** strength: the exercise list (21 exercises), then the set screen of its row 5 with 2 sets logged, then the rest after it */
function kraft() { const F = mk(); handle(F, 'item', NOW, homeItems(F).indexOf('kraft')); for (let k = 0; k < 3 && F.scr !== SCR.PICK; k++) handle(F, 'start', NOW); return F; }
function logSet(F, t) { const n = F.sets.length; for (let k = 0; k < 3 && F.sets.length === n; k++) handle(F, 'start', t); }
function kSet() { const F = kraft(); F.sel = 5; handle(F, 'start', NOW); F.hr = 150; for (let i = 0; i < 2; i++) { logSet(F, NOW + i * 120); handle(F, 'tap', NOW + i * 120 + 30); } return F; }
function kRest() { const F = kSet(); logSet(F, NOW + 400); return F; }
function kSum() { const F = kRest(); handle(F, 'start', NOW + 401); handle(F, 'down', NOW + 401); handle(F, 'start', NOW + 401); return F; }
/** a run paused (START: the pause list), conf: Discard chosen (Keep / Discard) */
function paused(conf) { const F = rec('run', 0); handle(F, 'start', NOW); if (conf) { handle(F, 'down', NOW); handle(F, 'down', NOW); F.ms = 1e9; handle(F, 'start', NOW); } return F; }
function rsum() { const F = rec('ride', 0); handle(F, 'start', NOW); handle(F, 'down', NOW); handle(F, 'start', NOW); return F; }
function tsum() { const F = trec('target'); handle(F, 'start', NOW); handle(F, 'down', NOW); handle(F, 'start', NOW); return F; }
/** the screens measured: [name, () => F]; 1.13.3: every screen type */
export const CASES = [
  ['home', () => { const F = mk(); F.scr = SCR.HOME; return F; }],
  ['pick', () => { const F = kraft(); F.sel = 5; return F; }], // Strength: the 21 exercises
  ['menu', () => { const F = mk(); handle(F, 'menu', NOW); return F; }],
  ['tpick0', () => tpick(0)],
  ['tpick1', () => tpick(1)],
  ['tpick2', () => tpick(2)],
  ['trec-target', () => trec('target')],
  ['trec-free', () => trec('target', true)],
  ['trec-wk', () => trec('wk')],
  ['trec-skip', () => trec('skip')],
  ['trec-body', () => trec('body')],
  ['trec-stats', () => trec('stats')],
  ['data-page', () => dataPage()],
  ['data-4', () => rec('run', 0)],
  ['data-2', () => recPage('run', ['time', 'dist'])],
  ['data-grid', () => recPage('ride', ['time', 'dist', 'speed', 'hr', 'power', 'cadence'])],
  ['data-hrbar', () => rec('ride', 1)],
  ['ready', () => { const F = mk({ last: 'run' }); handle(F, 'item', NOW, homeItems(F).indexOf('run')); return F; }],
  ['pause', () => paused(false)],
  ['pause-conf', () => paused(true)],
  ['rsum', () => rsum()],
  ['tsum', () => tsum()],
  ['set', () => kSet()],
  ['rest', () => kRest()],
  ['sum', () => kSum()],
];
const ms = () => performance.now();
/** one frame of a case RUNS times, a second later each time (the recording's clock and distance go on: the values change every frame, as on
 *  the watch): { avg, max (ms), nW, nM, nT, nS, n (per frame, the last), cold: the first frame's { nW, nM, n } } */
export function frames(make, runs = RUNS) {
  const F = make(), P = palette(false); let sum = 0, mx = 0, last = null, cold = null;
  const R = F.rec || F.tr, t0 = R ? R.t : 0, d0 = F.rec ? F.rec.d : 0;
  for (let i = 0; i < runs; i++) {
    if (R && F.scr !== SCR.PAUSE) { R.t = t0 + i; if (F.rec) F.rec.d = d0 + 8 * i; }
    const dc = new CountDc({ dev: DEV }), t1 = ms();
    screen(dc, F, P, NOW + i, { pts: 245, delta: 12 }, { hasTouch: true });
    const d = ms() - t1; sum += d; if (d > mx) mx = d; last = dc; if (!cold) cold = { nW: dc.nW, nM: dc.nM, n: dc.n };
  }
  return { avg: sum / runs, max: mx, nW: last.nW, nM: last.nM, nT: last.nT, nS: last.nS, n: last.n, cold, scr: F.scr };
}
/** one input on the trainer's workout list (tlev 2) RUNS x 50 times: ms per handle() */
export function events(o) {
  const out = {}, K = 50;
  const evs = [['drag', (F, i) => handle(F, 'drag', NOW, [(i % 2 ? -1 : 1) * .02, 1000 + i * 40])],
    ['anim', (F, i) => { F.lmode = 3; F.lscr = F.scr; F.ltgt = F.sel; F.lpos = F.sel - .5; F.lt = 1000 + i * 50; handle(F, 'anim', NOW, 1000 + i * 50 + 50); }],
    ['down', F => handle(F, 'down', NOW)],
    ['scroll', (F, i) => handle(F, 'scroll', NOW, i % 2 ? -1 : 1)]];
  for (const [name, fn] of evs) {
    const F = tpick(2, o); let sum = 0, mx = 0;
    for (let r = 0; r < RUNS; r++) { const t0 = ms(); for (let i = 0; i < K; i++) fn(F, r * K + i); const d = (ms() - t0) / K; sum += d; if (d > mx) mx = d; }
    out[name] = { avg: sum / RUNS, max: mx, scr: F.scr, items: listItems(F).length };
  }
  return out;
}

/** 1.13.6: the cost of one frame while a finger drags a list (smooth mode): per frame one merged 'drag' sample, then the frame; the list
 *  model must stay the same object (no rebuild), no font metric once warm, few text measurements. [name, () => F] of the lists */
export const DRAG_CASES = [['home', CASES[0][1]], ['pick', CASES[1][1]], ['menu', CASES[2][1]], ['tpick2', CASES[5][1]]];
export function dragFrames(make, runs = RUNS) {
  const F = make(), P = palette(false), model = listItems(F); let sum = 0, mx = 0, last = null, nW = 0, nM = 0, rebuilt = 0;
  screen(new CountDc({ dev: DEV }), F, P, NOW, { pts: 245, delta: 12 }, { hasTouch: true }); // warm
  for (let i = 0; i < runs; i++) {
    const t1 = ms(); handle(F, 'drag', NOW, [(i % 10 < 5 ? 1 : -1) * .013, 1000 + i * 33]);
    const dc = new CountDc({ dev: DEV }); screen(dc, F, P, NOW, { pts: 245, delta: 12 }, { hasTouch: true });
    const d = ms() - t1; sum += d; if (d > mx) mx = d; last = dc; nW = Math.max(nW, dc.nW); nM = Math.max(nM, dc.nM); if (listItems(F) !== model) rebuilt++;
  }
  return { avg: sum / runs, max: mx, nW, nM, n: last.n, rebuilt, scr: F.scr, lmode: F.lmode };
}

if (typeof process !== 'undefined' && import.meta.url === `file://${process.argv[1]}`) {
  for (const [, mkF] of CASES) frames(mkF, 5); // warm up the JIT
  const res = { frames: {}, events: {} };
  for (const [name, mkF] of CASES) res.frames[name] = frames(mkF);
  res.events = events();
  res.drag = Object.fromEntries(DRAG_CASES.map(([n, m]) => [n, dragFrames(m)]));
  if (process.argv.includes('--json')) { console.log(JSON.stringify(res, null, 1)); process.exit(0); }
  const f3 = x => x.toFixed(3).padStart(7), p = (x, k = 5) => String(x).padStart(k);
  console.log(`frames on ${DEV} (${RUNS} runs, a second apart): avg ms, max ms; per frame: getTextWidthInPixels, font metric calls, drawText, shapes, all dc calls; the first frame's dc calls`);
  for (const [n, r] of Object.entries(res.frames)) console.log(`PERF frame ${n.padEnd(12)} ${f3(r.avg)} ${f3(r.max)} ${p(r.nW)} ${p(r.nM)} ${p(r.nT, 4)} ${p(r.nS, 4)} ${p(r.n)} ${p(r.cold.n)}`);
  console.log(`inputs on the trainer's workout list (tlev 2, ${res.events.down.items} rows): avg ms, max ms per handle()`);
  for (const [n, r] of Object.entries(res.events)) console.log(`PERF event ${n.padEnd(12)} ${f3(r.avg)} ${f3(r.max)}`);
  console.log('1.13.6: a finger dragging a list, one sample + one frame each: avg ms, max ms; per frame at most: getTextWidthInPixels, font metric calls; dc calls; list model rebuilds');
  for (const [n, r] of Object.entries(res.drag)) console.log(`PERF drag ${n.padEnd(13)} ${f3(r.avg)} ${f3(r.max)} ${p(r.nW)} ${p(r.nM)} ${p(r.n)} ${p(r.rebuilt)}`);
}
