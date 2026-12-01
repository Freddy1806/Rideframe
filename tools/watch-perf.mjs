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
import { newFlow, handle, SCR, setRides, newRec, listItems, homeItems } from '../js/watchflow.js';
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
/** a Dc that counts what the watch would pay for: text measurements and texts drawn */
class CountDc extends Dc {
  constructor(o) { super(o); this.nW = 0; this.nT = 0; }
  getTextWidthInPixels(t, f) { this.nW++; return super.getTextWidthInPixels(t, f); }
  drawText(...a) { this.nT++; return super.drawText(...a); }
}
const mk = o => { const F = newFlow(perfSetup(), { id: () => 'x', last: 'trainer', ...o }); setRides(F, perfRides(), 250); return F; };
/** the trainer connected (KICKR), its chooser at step lev (2: the category with the most workouts, VO2max) */
export function tpick(lev, o) {
  const F = mk(o); F.link = newLink(''); Object.assign(F.link, { st: 'ready', name: 'KICKR CORE 2', ctl: true, ever: true, pw: 250, cad: 90, at: NOW, cadAt: NOW });
  F.scr = SCR.TPICK; F.tlev = lev; F.tcat = 'v'; F.sel = lev === 1 ? 2 : (lev === 2 ? 3 : 1);
  return F;
}
function trec(pg) {
  const F = tpick(0); const R = F.tr = newRide(NOW - 1800, 300); Object.assign(R, { t: 1800, pg, pwSum: 250 * 1800, kj: 450, hrSum: 150 * 1800, hrN: 1800, hrMax: 172 });
  const W = F.wk = newWk(F.rides.find(w => w.c === 'v')); wkAt(W, 1800); F.hr = 150; F.hrAt = NOW; F.scr = SCR.TREC;
  return F;
}
function dataPage() {
  const F = mk({ last: 'ride' }); F.sp = 'ride'; F.hr = 150;
  const R = newRec(NOW - 3600); Object.assign(R, { t: 3600, d: 30000, v: 8.5, hr: 150, cad: 88, pw: 240, p3: [240, 240, 240], pwSum: 240 * 3600, gain: 420, kcal: 900 });
  F.rec = R; F.scr = SCR.REC; return F;
}
/** the screens measured: [name, () => F] */
export const CASES = [
  ['home', () => { const F = mk(); F.scr = SCR.HOME; return F; }],
  ['pick', () => { const F = mk(); handle(F, 'item', NOW, homeItems(F).indexOf('kraft')); for (let k = 0; k < 3 && F.scr !== SCR.PICK; k++) handle(F, 'start', NOW); F.sel = 5; return F; }], // Strength: the 21 exercises
  ['menu', () => { const F = mk(); handle(F, 'menu', NOW); return F; }],
  ['tpick0', () => tpick(0)],
  ['tpick1', () => tpick(1)],
  ['tpick2', () => tpick(2)],
  ['trec-target', () => trec(0)],
  ['data-page', () => dataPage()],
];
const ms = () => performance.now();
/** one frame of each case RUNS times: { avg, max (ms), nW, nT (per frame) } */
export function frames(make, runs = RUNS) {
  const F = make(), P = palette(false); let sum = 0, mx = 0, nW = 0, nT = 0;
  for (let i = 0; i < runs; i++) {
    const dc = new CountDc({ dev: DEV }), t0 = ms();
    screen(dc, F, P, NOW, { pts: 245, delta: 12 }, { hasTouch: true });
    const d = ms() - t0; sum += d; if (d > mx) mx = d; nW = dc.nW; nT = dc.nT;
  }
  return { avg: sum / runs, max: mx, nW, nT, scr: F.scr };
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

if (typeof process !== 'undefined' && import.meta.url === `file://${process.argv[1]}`) {
  for (const [, mkF] of CASES) frames(mkF, 5); // warm up the JIT
  const res = { frames: {}, events: {} };
  for (const [name, mkF] of CASES) res.frames[name] = frames(mkF);
  res.events = events();
  if (process.argv.includes('--json')) { console.log(JSON.stringify(res, null, 1)); process.exit(0); }
  const f3 = x => x.toFixed(3).padStart(7);
  console.log(`frames on ${DEV} (${RUNS} runs each): avg ms, max ms, getTextWidthInPixels, drawText per frame`);
  for (const [n, r] of Object.entries(res.frames)) console.log(`PERF frame ${n.padEnd(12)} ${f3(r.avg)} ${f3(r.max)} ${String(r.nW).padStart(5)} ${String(r.nT).padStart(4)}`);
  console.log(`inputs on the trainer's workout list (tlev 2, ${res.events.down.items} rows): avg ms, max ms per handle()`);
  for (const [n, r] of Object.entries(res.events)) console.log(`PERF event ${n.padEnd(12)} ${f3(r.avg)} ${f3(r.max)}`);
}
