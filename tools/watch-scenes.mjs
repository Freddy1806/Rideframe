// 23.11.8: every screen and state of the watch app with worst-case content (kg 102.5 and BW, 100 reps, "Incline bench press", a long
// workout name, heart rate 188, 1:23:45, 4-digit power, pace 12:34 ...), as js/watchflow.js states for js/watchscreens.js.
// Used by tools/watch-layout.mjs (the layout check on all five watches) and tools/watch-sheets.cjs (the contact sheets).
import { newFlow, handle, SCR, homeItems, setHist, setRoutes, setRoute, startPlan, newRec, saveOffer, END_ROWS, tsPages as tsPagesOf, setToday, recPages, lapPage, lap, FUEL_S, tPages } from '../js/watchflow.js';
import { newLink, newRide, newWk, wkAt, wkFallback, rideSec, rideRoll, rideSum, wkRec, wkClose, wkTarget, rideReport, hrZones, REC_NONE } from '../js/watchtrainer.js';

import { newProf, newRr, rrSec, rrMode, rrSum, RM_OFF } from '../js/watchroute.js';
import { DEMO_PROFILES, DEMO_PROF_ROUTES } from '../js/watchroutedemo.js';

export const NOW = 1700000000;
/** the page that shows the route: the map screen (1.12.2), an older config's route page */
const routeIx = F => { const p = recPages(F); return p.includes('map') ? p.indexOf('map') : p.indexOf('route'); };
const LONG_W = 'Push day with a very long name';
const SETUP = () => ({ v: 1, unit: 'kg', rest: 90, ex: [
  { id: 'incline', n: 'Incline bench press', t: 'w', s: [[102.5, 100], [102.5, 100], [100, 12], [97.5, 10], [95, 8], [92.5, 6]], b: 140 },
  { id: 'bench', n: 'Bench press', t: 'w', s: [[80, 8], [80, 8], [75, 10]], b: 104.5 },
  { id: 'pull', n: 'Pull-ups', t: 'bw', s: [[22.5, 100], [0, 12]], b: 12 },
  { id: 'dip', n: 'Dips', t: 'bw', s: [[0, 15], [0, 12]], b: 15 },
  { id: 'plank', n: 'Plank', t: 'time', s: [[0, 600], [0, 90]], b: 600 },
  { id: 'squat', n: 'Squat', t: 'w', s: [], b: 0 },
  { id: 'rdl', n: 'Romanian deadlift', t: 'w', s: [[140, 10]], b: 160 },
  { id: 'tri', n: 'Triceps pushdown', t: 'w' }],
  top: ['incline', 'bench', 'pull', 'dip', 'plank', 'squat', 'rdl', 'tri'], recent: ['incline'],
  workouts: [{ id: 'w1', n: LONG_W, it: [['incline', 10, 100, 102.5, 120], ['pull', 3, 12, 0, 90], ['plank', 2, 600, 0, 60], ['rdl', 4, 10, 140, 120]] }] });
const SUM = { pts: 12450, prev: 12000, delta: -1234 };
const mk = (o = {}) => newFlow(SETUP(), { id: () => 'id' + Math.random().toString(36).slice(2, 8), last: 'kraft', ...o });
const go = (F, evs, t = NOW) => { for (const e of evs) Array.isArray(e) ? handle(F, e[0], t, e[1]) : handle(F, e, t); return F; };
const exI = (F, id) => F.setup.ex.findIndex(e => e.id === id);
/** a strength session on exercise id: n sets logged before, the set screen with kg / reps */
function onSet(id, { kg, reps, logged = 0, plan = false, focus } = {}) {
  const F = mk(); F.start = NOW - 5025; F.hr = 188;
  if (plan) startPlan(F, 0, NOW - 5025); else { F.cur = exI(F, id); F.scr = SCR.SET; }
  if (plan && id !== 'incline') { const j = F.setup.workouts[0].it.findIndex(x => x[0] === id); F.plan.i = j; F.cur = exI(F, id); }
  for (let i = 0; i < logged; i++) F.sets.push({ ex: id, kg: kg ?? 0, reps: reps ?? 0, t: 60 * i, ...(plan ? { pi: F.plan.i } : {}) });
  F.scr = SCR.SET; F.kg = kg ?? 0; F.reps = reps ?? 0; F.focus = focus ?? (F.setup.ex[F.cur].t === 'w' ? 0 : 1);
  return F;
}
function rec(sp, o = {}) {
  const F = mk({ last: sp === 'other' ? 'more' : sp }); F.sp = sp; F.type = o.type || ''; F.hr = 188;
  const R = newRec(NOW - 5025); Object.assign(R, { t: 5025, d: 123456, v: 1000 / 754, hr: 188, cad: 188, pw: 1250, p3: [1250, 1250, 1250], pwSum: 1250 * 5025, np4: 1250 ** 4 * 10, npN: 10, gain: 2345, kcal: 12345, lapT0: 0, lapD0: 0, pg: o.pg || 0, auto: !!o.auto });
  if (sp === 'run') Object.assign(R, { d: 23960, v: 1000 / 754, lapT0: 4271, lapD0: 23000 }); // pace 12:34, lap pace 12:34
  F.rec = R; F.scr = SCR.REC;
  return F;
}
const ROUTES = [{ id: 'r1', name: 'Riverside loop around the old harbour', dist: 123456, climb: 2345 }, { id: 'r2', name: 'Lake', dist: 8000, climb: 0 }];
const routeOf = () => { const pts = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 1.7 - 2.2; pts.push([.5 + .45 * Math.cos(a), .5 + .45 * Math.sin(a)]); } return { name: ROUTES[0].name, len: 123456, pts, turns: [{ at: 24500, dir: 'L', txt: 'Harbour Road North' }] }; };
function trainer(st, o = {}) {
  const F = mk({ last: 'trainer' }); F.hr = 188; F.hrAt = NOW; const L = F.link = newLink('');
  L.list = [{ name: 'KICKR CORE 2 5A1F', ftms: true }, { name: 'Assioma DUO power meter', ftms: false }, { name: 'Tacx Neo 2T', ftms: true }];
  L.st = st; L.name = 'KICKR CORE 2 5A1F'; L.ctl = o.ctl !== false; L.ever = !!o.ever; L.pw = 1250; L.cad = 120; L.at = NOW; L.cadAt = o.noCad ? -1e9 : NOW;
  if (o.empty) L.list = [];
  F.scr = SCR.TSCAN; F.sel = 0;
  return F;
}
/** 1.15.1: two trainers and a third with names of the account's (16 characters, wide letters), a long Bluetooth name (23), the first used last */
const LONG_BT = 'Wahoo KICKR CORE 2 5A1F';
function nicked(st) {
  const F = trainer(st), L = F.link; F.cfg = { ...F.cfg, tn: { [LONG_BT]: 'WWWWWWWWWWWWWWWW', 'KICKR CORE 2 9C3E': "Papa's trainer" } };
  L.list = [{ name: LONG_BT, ftms: true }, { name: 'KICKR CORE 2 9C3E', ftms: true }, { name: 'Tacx Neo 2T', ftms: true }]; L.want = L.name = LONG_BT; return F;
}
function ride(o = {}) {
  const F = trainer('ready', o); const R = F.tr = newRide(NOW - 5025, 1000);
  Object.assign(R, { t: 5025, tgt: o.tgt || 1000, step: 25, pg: o.pg ? o.pg + 1 : 0, st: 'run', pwSum: 1250 * 5025, pwMax: 1888, kj: 6281, np4: 1250 ** 4 * 10, npN: 10, cadSum: 120 * 5025, cadN: 5025, hrSum: 188 * 5025, hrN: 5025, hrMax: 199, bT0: 25, bSum: 1250 * 5000, bN: 5000, spd: 22.3, dst: 99990 });
  F.scr = SCR.TREC; return F;
}
/** 1.15.0: the route ride (js/watchroute.js), really ridden up to metre x at 185 W: id = a demo route, md = the support, pg = the page's id */
const RT_LIST = [...DEMO_PROF_ROUTES, { id: 'r3', name: 'Riverside loop, long name', dist: 123456, climb: 2345, h: 1, eb: 1 }, { id: 'r4', name: 'Old GPX without heights', dist: 42000, climb: 0 }];
export function routeRide({ id = 'demo-oisans', x = 4200, md = null, pg = 'route', long = false } = {}) {
  const F = trainer('ready'), j = structuredClone(DEMO_PROFILES[id]); if (long) { j.name = 'Riverside loop, long na'; j.e0 += 1000; }
  const P = newProf(j), Q = F.rr = newRr(P), R = F.tr = newRide(NOW - 5025, 100); R.tgt = 0; F.link.pw = 185; F.link.cad = 82; F.hr = 158; F.routes = RT_LIST; F.prof = P;
  if (md != null) rrMode(Q, md);
  while (Q.x < x && Q.t < 40000) { rrSec(Q, 185, 82); rideSec(R, 185, 82, 158); }
  if (long) { F.link.pw = 1250; R.t = 5025; }
  F.scr = SCR.TREC; R.pg = Math.max(0, tPages(F).indexOf(pg)); return F;
}
function rtPick(lev, sel, o = {}) { const F = trainer('ready'); F.routes = o.routes === undefined ? RT_LIST : o.routes; F.scr = SCR.TPICK; F.tlev = lev; F.sel = sel; Object.assign(F, o.f || {}); return { F }; }
function rtSum(o = {}) { const F = routeRide(o), R = F.tr; F.tsum = rideReport({ ...rideSum(R), name: 'KICKR CORE 2 5A1F' }, R, null); F.tsum.rr = rrSum(F.rr, R.t); F.rr = null; F.tr = null; F.scr = SCR.TSUM; return tsPage(F, o.page || 'rt'); }
const rtFlash = (f, o) => { const F = routeRide(o); F.flash = { ...f, until: NOW + 5 }; return { F }; };
/** 1.13.2: the trainer's ride paused (START: the pause list) */
const tPaused = F => go(F, ['start']);
/** 1.13.2: a strength session paused from its rest (worst case: the 102.5 kg x 100 incline, 1:23:45) */
function sPaused() { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 3, plan: true }); F.scr = SCR.REST; F.restEnd = NOW + 60; F.restLen = 90; return go(F, ['start']); }
/* ---- 1.12.: today, the power meter, the outdoor ride's pages ---- */
const W_TODAY_RIDE = { id: 'th48', n: '4 x 8 min Threshold over-unders long', c: 't', s: [[600, 120, 200, 0, 'Warm-up'], [4, [[480, 260, null, 1, 'Threshold'], [240, 130]], 1], [600, 150, 110, 0, 'Cool-down']] };
const W_TODAY = { id: 'th48', n: W_TODAY_RIDE.n, sp: 'trainer', min: 188 };
const PMS = [{ name: 'Assioma DUO 1A2B power', ftms: false }, { name: 'Favero 4C', ftms: false }];
/** the power meter step: link state st, the meters found, the battery (-1 unknown), worst-case 1250 W */
function pmFlow(st, list, batt) {
  const F = mk({ last: 'ride' }); F.sp = 'ride'; F.scr = SCR.PSCAN; F.sel = 0; const L = F.pm = newLink('', true);
  L.list = list.slice(); L.st = st; L.name = list.length ? list[0].name : ''; L.pw = 1250; L.at = NOW; L.batt = batt; L.ever = st === 'ready';
  return F;
}
/** 1.13.5: the power meter connected with a control point, the calibration's step pcal ('', 'ask', 'cal') and state cal, the pill pcs */
function pmCal(pcal, cal, pcs = 0) { const F = pmFlow('ready', PMS, 64); F.pm.cpc = true; F.pm.cal = cal; F.pm.calOff = 812; F.pcal = pcal; F.pcs = pcs; return F; }
/** an outdoor ride on the default pages, page pg, worst case (1250 W, 188 bpm, 1:23:45, lap 188), the elevation so far */
function oRide(pg) {
  const F = rec('ride', { pg }), R = F.rec;
  Object.assign(R, { hrS: 199 * 4000, hrN: 4000, lapT0: 4800, lapD0: 120000, lapP0: 1250 * 4800, lapH0: 199 * 3800, lapN0: 3800, lhMax: 199, laps: new Array(187).fill({ t: 25, d: 600 }),
    alt: 2345, gr: -12.5, el: Array.from({ length: 64 }, (x, i) => Math.round(1200 + 1100 * Math.sin(i / 9) + 40 * Math.sin(i))), batt: 100, pmBatt: 100, drI: 900, drk: 5400, eaI: 2700, eak: 5400 });
  return F;
}
/** 1.12.2: recording F with its sport's pages p (the new watch's form), page pg; fn(R) sets more state */
function onPages(F, p, pg = 0, fn = null) { F.cfg = { ...F.cfg, [F.sp]: { ...(F.cfg[F.sp] || {}), p } }; F.rec.pg = pg; if (fn) fn(F.rec); return { F }; }
/** a pool swim, worst case: 188 lengths (4.7 km), 1:23:45, 188 strokes a minute, at the wall for 1:23:45 */
function swim() { const F = rec('swim'); Object.assign(F.rec, { lens: 188, d: 4700, strk: 188, restS: 5025 }); return F; }
/** a ridden track of 40 km: a loop with a spur (m east / north of the start) */
const TRACK = () => Array.from({ length: 120 }, (x, i) => { const a = i / 119 * Math.PI * 1.85; return [Math.round(9000 * Math.sin(a) + 1500 * Math.sin(5 * a)), Math.round(6000 - 6000 * Math.cos(a) + 900 * Math.cos(3 * a))]; });
/** the lap page right after a lap (the lap just finished shown, LAP_SECS) */
function oLap() { const F = oRide(0); F.cues = []; lap(F, NOW); return F; }
// 27.11.: a trainer workout with worst-case text: 13 x 3 hard 1250 W (4 digits), the 13th of set 3, +25 W, a long label, 1:23:45 left
const LONG_RIDE = 'Threshold over-unders XL';
const WKDEF0 = { id: 'wx', n: LONG_RIDE, s: [[3000, 100, 250, 0, 'Warm-up'], [3, [[13, [[600, 1250, null, 1, '30/15'], [600, 1125, null, 0, 'Recovery spin']], 1], [600, 130, null, 0, 'Rest']], 1], [600, 1250, 999, 0, 'Cool-down']] };
const WKDEF = { ...WKDEF0, c: 'v' };
/** 27.11.6: a ride list over the categories (the chooser scenes) */
const RSET = [WKDEF, { id: 'w2', n: '30 / 15, 3 x 13', c: 'v', s: [[30, 370, null, 1, '30/15']] }, { id: 'z2', n: 'Endurance 60 min', c: 'e', s: [[3600, 160]] },
  { id: 'ss', n: 'Sweet Spot 3 x 10', c: 't', s: [[3, [[600, 225, null, 1, 'SS'], [240, 120]], 1]] }, { id: 'sp', n: 'Anaerobic 8 x 30 s', c: 'a', s: [[8, [[30, 425, null, 1, 'Go'], [270, 110]], 1]] },
  { id: 'rp', n: 'Ramp test (FTP)', c: 'f', s: [[1200, 100, 400, 1, 'Ramp']] }];
/** 1.14.0: the built-in 30/15 at 250 W FTP at ride second t (the target as the trainer gets it), pw W ridden, 92 rpm, 158 bpm */
function fbNow(t, pw) {
  const F = ride(); const W = F.wk = newWk(wkFallback(250)); wkAt(W, t); Object.assign(F.tr, { t, tgt: wkTarget(W, t), pg: 0 });
  F.link.pw = pw; F.link.cad = 92; F.hr = 158; return F;
}
/** 1.14.5: the round's card on (a step just started; js/watchflow.js cardOn) */
const card = F => { F.rcU = NOW + 3; F.rcI = F.wk.i; return { F }; };
function wkRide(o = {}) {
  const F = ride(o), W = F.wk = newWk(WKDEF); W.ha = o.ha ?? 25; W.ea = o.ea ?? 0;
  const t = o.last ? W.tot - 300 : o.at ?? W.tot - 1200 + 1; wkAt(W, t); F.tr.t = t; F.tr.tgt = o.tgt || 1275; F.tr.pg = o.pg ? o.pg + 1 : 0; // 1.14.0: o.pg counts without the watt page (page 2)
  return F;
}

// 27.11.4: the summary after a trainer ride, from a ride really counted second by second (js/watchtrainer.js rideSec / wkRec, as the flow
// does), worst case: 4-digit watts, heart rate up to 199, the 1:23:45 ride, a long workout name. def = the workout (null: a free ride),
// t = seconds ridden, pw(t, tgt) / hr(t) the rider, zones = the profile's zones (null: none)
const hrOf = () => { let h = 100; return (k, p) => { h += (92 + p * .09 - h) / 25; return h; }; }; // the heart follows the watts, 25 s behind
const FREE_PW = k => k % 1200 < 600 ? 1250 : 350; // a free ride: 10 min hard, 10 min easy
function tsRide({ def = null, t = 5025, pw = def ? (k, g) => g : FREE_PW, hr = hrOf(), zones = [100, 130, 150, 165, 180, 199], name = LONG_RIDE, cad = 120 } = {}) {
  const W = def ? newWk(def) : null, R = newRide(0, W ? wkTarget(W, 0) : 1000); R.zb = hrZones(zones);
  for (let k = 1; k <= t; k++) {
    const p = Math.max(0, Math.round(pw(k, R.tgt))), h = Math.round(hr(k, p)); rideSec(R, p, cad, h); rideRoll(R, p);
    if (W) { wkRec(W, R.t, p, h, R.tgt); wkAt(W, R.t); if (W.i < W.dur.length) R.tgt = Math.max(30, Math.min(1000, wkTarget(W, R.t))); }
  }
  if (W) { W.n = name; wkClose(W); }
  const F = mk({ last: 'trainer' }); F.scr = SCR.TSUM; F.sel = 0; F.tsum = rideReport({ ...rideSum(R), name: 'KICKR CORE 2 5A1F' }, R, W);
  return F;
}
// the built-in 30 / 15 at 4-digit watts (the targets are clamped at 1000 W on a real trainer; here the scale of the sheets)
const TS_DEF = { id: 'tsx', n: LONG_RIDE, s: [[300, 100, 250, 0, 'Warm-up'], [20, 1300, null, 1, 'Opener'], [100, 130, null, 0, 'Spin'],
  [3, [[13, [[30, 1250, null, 1, '30/15'], [15, 125, null, 0, 'Float']], 1], [180, 130, null, 0, 'Rest']], 1], [600, 250, 100, 0, 'Cool-down']] };
const TS_FADE = (k, g) => g >= 1000 ? g - Math.floor(k / 120) : g; // the hard ones fade a little set by set
const tsPage = (F, id) => { F.sel = Math.max(0, tsPagesOf(F).indexOf(id)); return { F }; };

/** 1.13.5: the history, worst case: 1:23:45, 123.5 km, 4-digit watts, heart rate 199, long names; 31 Dec 23:59 */
const HIST_W = () => [['ride', '', NOW, 12312359, 5025, 123456, 199, 199, 1250, 1250, 12345, 188, 0, 1, 'a'], ['trainer', LONG_RIDE, NOW, 12312359, 5025, 0, 199, 199, 1250, 1250, 12345, 0, 0, 0, 'b'],
  ['other', 'High intensity interval training', NOW, 12312359, 5025, 0, 199, 199, 0, 0, 12345, 188, 0, 0, 'c'], ['run', '', NOW, 12312359, 5025, 23960, 199, 199, 0, 0, 12345, 24, 0, 1, 'd'],
  ['kraft', '', NOW, 12312359, 5025, 0, 199, 199, 0, 0, 0, 88, 188, 1, 'e']];
function hist(scr, sel, l = HIST_W()) { const F = mk({ last: 'run' }); setHist(F, l); F.menu = ['History', 'Sync now', 'Pair with phone']; F.back = SCR.HOME; F.scr = scr; F.sel = sel; F.hi = sel; return { F }; }
/** [id, label, () => { F, now?, sum?, ui? }] */
/** 27.11.6 DESIGN ONLY: a trainer chooser list on the wheel (items, selection, its sub line, mid-drag x, title) */
function design(items, sel, sub, x = 0, title = 'INDOOR TRAINER') { const F = trainer('ready'); F.scr = SCR.TPICK; F.sel = sel;
  return { F, ui: { design: { items, title, tshort: title === 'INDOOR TRAINER' ? 'TRAINER' : title, sub } } }; }
export const SCENES = [
  ['home', 'Start menu (Strength on top), week points', () => ({ F: mk(), sum: SUM })],
  ['home-sel2', 'Start menu, Indoor trainer selected', () => { const F = mk({ last: 'run' }); F.sel = 2; return { F, sum: { pts: 245, delta: 12 } }; }],
  ['more', 'More sports', () => { const F = mk(); F.cfg = { ...F.cfg, more: [['HighIntensityIntervalTraining', 'High intensity interval training'], ['Walk', 'Walk'], ['StandUpPaddling', 'Stand up paddling'], ['Yoga', 'Yoga']] }; F.scr = SCR.MORE; F.sel = 0; return { F }; }],
  ['more-empty', 'More sports, none chosen', () => { const F = mk(); F.cfg = { ...F.cfg, more: [] }; F.scr = SCR.MORE; return { F }; }],
  ['smode-free', 'Strength: Free (the choice opens on it)', () => ({ F: go(mk(), ['start']) })],
  ['smode-session', '1.14.0 Strength: Free session (first row)', () => { const F = go(mk(), ['start']); F.sel = 0; return { F }; }],
  ['smode-saved', 'Strength: a saved workout (long name)', () => { const F = go(mk(), ['start']); F.sel = 2; return { F }; }],
  ['smode-std', 'Strength: a standard workout', () => { const F = go(mk(), ['start']); F.sel = 4; return { F }; }],
  /* ---- 1.14.0: the free strength session: running (the time, the heart rate), paused, What did you train?, the summary ---- */
  ['krec', 'Free session: 20:34, heart rate 128', () => { const F = go(mk(), ['start', 'up', 'start'], NOW - 1234); F.hr = 128; F.hrAt = NOW; return { F }; }],
  ['krec-long', 'Free session: 1:23:45, no heart rate', () => { const F = go(mk(), ['start', 'up', 'start'], NOW - 5025); return { F }; }],
  ['krec-pause', 'Free session paused: Resume / Save / Discard', () => { const F = go(mk(), ['start', 'up', 'start'], NOW - 1234); return { F: go(F, ['start']) }; }],
  ['areas-top', 'What did you train? (opens on Push)', () => { const F = go(mk(), ['start', 'up', 'start'], NOW - 1234); go(F, ['start', ['item', 1]]); return { F }; }],
  ['areas', 'What did you train? Legs and Core ticked', () => { const F = go(mk(), ['start', 'up', 'start'], NOW - 1234); go(F, ['start', ['item', 1], ['item', 2], ['item', 3]]); F.sel = 3; return { F }; }],
  ['areas-done', 'What did you train? on Done', () => { const F = go(mk(), ['start', 'up', 'start'], NOW - 1234); go(F, ['start', ['item', 1], ['item', 0]]); F.sel = 6; return { F }; }],
  ['fsum', 'Free session summary: 20:34, Push, Legs, Core, heart rate', () => { const F = mk(); F.scr = SCR.SUM; F.sel = 0; F.sum = { dur: 1234, sets: 0, vol: 0, exs: 0, prs: 0, st: 'saved', hr: { avg: 121, max: 158 }, ex: [], free: true, areas: ['Push', 'Legs', 'Core'] }; return { F }; }],
  ['fsum-all', 'Free session summary: all six areas, 1:23:45, waiting', () => { const F = mk(); F.scr = SCR.SUM; F.sel = 0; F.sum = { dur: 5025, sets: 0, vol: 0, exs: 0, prs: 0, st: 'queued', hr: { avg: 188, max: 199 }, ex: [], free: true, areas: ['Push', 'Pull', 'Legs', 'Core', 'Full body', 'Mobility'] }; return { F }; }],
  ['fsum-none', 'Free session summary: skipped (no areas), no heart rate', () => { const F = mk(); F.scr = SCR.SUM; F.sel = 0; F.sum = { dur: 1234, sets: 0, vol: 0, exs: 0, prs: 0, st: 'sending', hr: null, ex: [], free: true, areas: [] }; return { F }; }],
  ['pick-loading', 'Exercises loading', () => { const F = newFlow({ ex: [] }, { last: 'kraft' }); F.scr = SCR.PICK; return { F }; }],
  ['pick-last', 'Exercise list, Last ... sub line', () => { const F = go(mk(), ['start', 'start']); F.sel = 0; return { F }; }],
  ['pick-done', 'Exercise list, sets done', () => { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 12 }); F.scr = SCR.PICK; F.sel = 0; return { F }; }],
  ['pick-plan', 'Exercise list in a workout', () => { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 3, plan: true }); F.scr = SCR.PICK; F.sel = 1; return { F }; }],
  ['set-kg', 'SET: 102.5 kg x 100, last time, SET 10 OF 10', () => ({ F: onSet('incline', { kg: 102.5, reps: 100, logged: 9, plan: true }), now: NOW })],
  ['set-reps', 'SET: reps focused, free', () => ({ F: onSet('incline', { kg: 102.5, reps: 100, logged: 1, focus: 1 }) })],
  ['set-bw', 'SET: bodyweight BW x 100', () => ({ F: onSet('pull', { kg: 0, reps: 100, logged: 1 }) })],
  ['set-bw-plus', 'SET: bodyweight +22.5 kg', () => ({ F: onSet('pull', { kg: 22.5, reps: 100, logged: 0, focus: 0 }) })],
  ['set-time', 'SET: timed 10:00 (GO)', () => ({ F: onSet('plank', { kg: 0, reps: 595, logged: 0 }) })],
  ['set-time-held', 'SET: timed, hold clock running', () => { const F = onSet('plank', { kg: 0, reps: 600, logged: 1 }); F.holdAt = NOW - 599; return { F }; }],
  ['rest', 'REST: 3 sets, NEXT', () => { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 5 }); F.scr = SCR.REST; F.restLen = 600; F.restEnd = NOW + 595; return { F }; }],
  ['rest-plan', 'REST: next exercise of a workout', () => { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 10, plan: true }); F.plan.i = 3; F.scr = SCR.REST; F.restLen = 120; F.restEnd = NOW + 4; return { F }; }],
  ['sum', 'Summary page 1', () => { const F = mk(); F.scr = SCR.SUM; F.sel = 0; F.sum = { dur: 5025, sets: 188, vol: 123456, exs: 12, prs: 12, st: 'saved', hr: { avg: 188, max: 199 }, ex: [] }; return { F }; }],
  ['sum-queued', 'Summary, waiting for the phone', () => { const F = mk(); F.scr = SCR.SUM; F.sel = 0; F.sum = { dur: 5025, sets: 18, vol: 9999, exs: 4, prs: 0, st: 'queued', hr: null, ex: [] }; return { F }; }],
  ['sum-ex', 'Summary, one exercise (6 sets, PR)', () => { const F = mk(); F.scr = SCR.SUM; F.sel = 1; F.sum = { dur: 5025, sets: 6, vol: 1, exs: 1, prs: 1, st: 'saved', hr: null, ex: [{ n: 'Incline bench press', t: 'w', s: [[102.5, 100, 1], [102.5, 100, 0], [100, 12, 0], [97.5, 10, 0], [95, 8, 0], [92.5, 6, 0]] }] }; return { F }; }],
  ['saveq', 'Save as workout?', () => { const F = mk(); F.scr = SCR.SAVEQ; F.sel = 0; F.saveq = { it: [['incline', 10, 100, 102.5, 120], ['pull', 3, 12, 0, 90]], n: 'Incline bench press + Pull-ups +12', w: { id: 'w1', n: LONG_W }, rows: ['Update ' + LONG_W, 'Save as new', 'No'] }; return { F }; }],
  ['end', 'END WORKOUT?', () => { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 188 }); F.scr = SCR.END; F.sel = 1; return { F }; }],
  ['end-conf', 'DISCARD?', () => { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 188 }); F.scr = SCR.END; F.endConf = true; F.sel = 1; return { F }; }],
  // 1.14.5: after the rest the set screen's changed lines on an orange band (markOn), worst case: the long name, 102.5 x 100, the other exercise
  ['set-mark', 'Set screen after the rest: SET 4 OF 10 marked', () => { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 3, plan: true }); F.sfU = NOW + 3; return { F }; }],
  ['set-mark-ex', 'Set screen after the rest: another exercise, its name and SET marked', () => { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 3, plan: true }); F.sfU = NOW + 3; F.sfN = true; return { F }; }],
  ['set-mark-time', 'Set screen after the rest: a timed hold, SET 1 OF 2 and Plank marked', () => { const F = onSet('plank', { reps: 600, plan: true }); F.sfU = NOW + 3; F.sfN = true; return { F }; }],
  ['menu', 'Menu with version', () => { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 3, plan: true }); go(F, ['menu']); F.sel = 1; return { F }; }],
  ['pair', 'Pair, wrong code', () => { const F = mk({ paired: false }); F.pair = { d: [8, 8, 8, 8, 8, 8], i: 5, st: 'fail' }; return { F }; }],
  ['ready-search', 'Run ready, GPS search, long route', () => { const F = mk({ last: 'run' }); go(F, ['start']); setRoutes(F, ROUTES); F.routeId = 'r1'; setRoute(F, routeOf()); F.gps = 0; F.hr = 188; return { F }; }],
  ['ready-weak', 'Ride ready, GPS weak', () => { const F = mk({ last: 'ride' }); F.sp = 'ride'; F.scr = SCR.READY; setRoutes(F, ROUTES); F.gps = 1; return { F }; }],
  ['ready-other', 'More sport ready (heart rate)', () => { const F = mk(); F.sp = 'other'; F.type = 'HighIntensityIntervalTraining'; F.scr = SCR.READY; F.hr = 188; return { F }; }],
  ['rpick', 'Route pick', () => { const F = mk({ last: 'run' }); go(F, ['start']); setRoutes(F, ROUTES); F.scr = SCR.RPICK; F.sel = 1; return { F }; }],
  ['rpick-empty', 'Route pick, no routes', () => { const F = mk({ last: 'run' }); go(F, ['start']); setRoutes(F, []); F.scr = SCR.RPICK; F.sel = 0; return { F }; }],
  ['run-p1', 'Run page 1 (4 fields)', () => ({ F: rec('run') })],
  ['run-p2', 'Run page 2', () => ({ F: rec('run', { pg: 1 }) })],
  ['ride-p1', 'Ride page 1, auto pause', () => ({ F: rec('ride', { auto: true }) })],
  ['ride-p2', 'Ride page 2', () => ({ F: rec('ride', { pg: 1 }) })],
  ['ride-3', 'Ride, 3 fields', () => { const F = rec('ride'); F.cfg = { ...F.cfg, ride: { ...F.cfg.ride, p: [['power3s', 'speed', 'hr']] } }; return { F }; }],
  ['ride-2', 'Ride, 2 fields', () => { const F = rec('ride'); F.cfg = { ...F.cfg, ride: { ...F.cfg.ride, p: [['time', 'hr']] } }; return { F }; }],
  ['ride-1', 'Ride, 1 field', () => { const F = rec('ride'); F.cfg = { ...F.cfg, ride: { ...F.cfg.ride, p: [['time']] } }; return { F }; }],
  ['other-p1', 'More sport page', () => ({ F: rec('other', { type: 'Yoga' }) })],
  ['route', 'Route page, next turn', () => { const F = rec('ride'); setRoute(F, routeOf()); F.rec.d = 23456; F.rec.pg = routeIx(F); return { F }; }],
  ['route-off', 'Route page, off route', () => { const F = rec('ride'); setRoute(F, routeOf()); F.nav = { along: 23456, off: 1234 }; F.rec.pg = routeIx(F); return { F }; }],
  ['seg-warn', 'Segment in', () => { const F = rec('ride'); F.seg = { k: 'warn', name: 'Col de la Croix de Fer climb', len: 12345, eta: 5025, pr: 5025 }; return { F }; }],
  ['seg-live', 'Segment live', () => { const F = rec('run'); F.seg = { k: 'live', name: 'Col de la Croix de Fer climb', len: 12345, done: 1000, delta: 3725, need: 1.326, ref: 'KOM' }; return { F }; }],
  ['seg-live-none', 'Segment live, nothing to beat', () => { const F = rec('run'); F.seg = { k: 'live', name: 'Riverside sprint', len: 800, done: 100, delta: 0, time: 5025, ref: '' }; return { F }; }],
  ['seg-end', 'Segment done, new PR', () => { const F = rec('ride'); F.seg = { k: 'end', name: 'Col de la Croix de Fer climb', time: 5025, delta: -1234, pr: true, ref: 'KOM' }; return { F }; }],
  /* ---- 1.13.2: the pause screen, the same in every mode: Resume / Save / Discard, Discard asks once (Keep / Discard) ---- */
  ['pause', 'Paused (a run): Resume / Save / Discard', () => { const F = rec('run'); go(F, ['start']); return { F }; }],
  ['pause-save', 'Paused: Save selected', () => { const F = rec('run'); go(F, ['start', 'down']); return { F }; }],
  ['pause-other', 'Paused: a more sport with a long name', () => { const F = rec('other', { type: 'HighIntensityIntervalTraining' }); go(F, ['start', 'up']); return { F }; }],
  ['pause-conf', 'Discard ride? Keep / Discard', () => { const F = rec('ride'); go(F, ['start', ['item', 2]]); return { F }; }],
  ['pause-conf-sel', 'Discard ride? Discard selected', () => { const F = rec('ride'); go(F, ['start', ['item', 2], 'down']); return { F }; }],
  ['pause-trainer', 'Trainer paused: Resume / Save / Discard', () => ({ F: tPaused(ride()) })],
  ['pause-trainer-conf', 'Trainer: discard?', () => { const F = tPaused(wkRide()); go(F, [['item', 2]]); return { F }; }],
  ['pause-strength', 'Strength paused (the menu\'s Pause, START on the rest)', () => ({ F: sPaused() })],
  ['pause-strength-conf', 'Strength: discard?', () => { const F = sPaused(); go(F, [['item', 2]]); return { F }; }],
  ['rsum-run', 'Run saved', () => { const F = mk(); F.scr = SCR.RSUM; F.rsum = { sp: 'run', t: 5025, d: 23960, kcal: 12345, laps: 24 }; return { F }; }],
  ['rsum-ride', 'Ride saved', () => { const F = mk(); F.scr = SCR.RSUM; F.rsum = { sp: 'ride', t: 5025, d: 123456, kcal: 4321, avgPw: 1250, laps: 25 }; return { F }; }],
  ['rsum-other', 'More sport saved', () => { const F = mk(); F.scr = SCR.RSUM; F.rsum = { sp: 'other', type: 'HighIntensityIntervalTraining', t: 5025, d: 0, kcal: 12345, laps: 188 }; return { F }; }],
  ['tscan-empty', 'Trainer: searching', () => ({ F: trainer('scan', { empty: true }) })],
  ['tscan-list', 'Trainer: list', () => { const F = trainer('scan'); F.sel = 1; return { F }; }],
  ['tscan-conn', 'Trainer: connecting', () => ({ F: trainer('conn') })],
  ...[0, 1, 2, 3].map(i => ['tscan-names' + i, 'Trainer: list with the account\'s names, row ' + (i + 1), () => { const F = nicked('scan'); F.sel = i; return { F }; }]),
  ['tscan-names-ready', 'Trainer: connected, its name (16 wide characters)', () => ({ F: nicked('ready') })],
  ['tscan-names-conn', 'Trainer: connecting, its name', () => ({ F: nicked('conn') })],
  ['tscan-ready', 'Trainer: connected', () => ({ F: trainer('ready', { ctl: false }) })],
  ['tscan-refused', 'Trainer: refuses control', () => ({ F: trainer('refused') })],
  ['tscan-lost', 'Trainer: lost', () => ({ F: trainer('lost', { ever: true }) })],
  ['trec', 'Trainer ride: 1000 W target', () => ({ F: ride() })],
  ['trec-noerg', 'Trainer ride: power only, no ERG', () => ({ F: ride({ ctl: false }) })],
  // 1.14.0: the watt page (page 2): the watts ridden, TARGET, -5 / +5 / -1 / +1 (o.wq: that button pressed)
  ['trec-watts', 'Watt dial: free ride, 362 W ridden, target 370 W', () => { const F = ride({ tgt: 370 }); F.tr.pg = 1; F.link.pw = 362; return { F }; }],
  ['trec-watts-press', 'Watt dial: +5 just pressed (orange), 362 W, target 375 W', () => { const F = ride({ tgt: 375 }); F.tr.pg = 1; F.link.pw = 362; F.tr.wq = 1; F.tr.wqT = NOW; return { F }; }],
  ['trec-watts-wk', 'Watt dial in a workout: 268 W, TARGET 270 W, +10 W', () => { const F = wkRide({ tgt: 270, ha: 10 }); F.tr.pg = 1; F.link.pw = 268; return { F }; }],
  ['trec-watts-max', 'Watt dial, overflow check: 1250 W ridden, TARGET 1275 W, +25 W', () => { const F = wkRide(); F.tr.pg = 1; return { F }; }],
  ['trec-watts-wk-neg', 'Watt page in a workout: offset -150 W, 3-digit', () => { const F = wkRide({ at: 3000 + 600 + 1, ea: -150, tgt: 975 }); F.tr.pg = 1; F.link.pw = 968; return { F }; }],
  ['trec-body', 'Trainer ride: body page (free ride: page 3 of 5)', () => ({ F: ride({ pg: 1 }) })],
  ['trec-stats', 'Trainer ride: stats page (page 4 of 5)', () => ({ F: ride({ pg: 2 }) })],
  ['trec-dist', 'Trainer ride: distance page, 99.99 km, 80.3 km/h, 1:23:45 (page 5 of 5)', () => ({ F: ride({ pg: 3 }) })],
  ['trec-dist-long', 'Distance page: over 100 km', () => { const F = ride({ pg: 3 }); F.tr.dst = 288880; return { F }; }],
  ['trec-dist-start', 'Distance page: the first second (0.00 km)', () => { const F = ride({ pg: 3 }); Object.assign(F.tr, { t: 1, spd: 0, dst: 0, pwSum: 0 }); return { F }; }],
  ['trec-wk-dist', 'Workout: distance page (page 7 of 7)', () => ({ F: wkRide({ pg: 5 }) })],
  ['trec-nocad', 'Trainer ride: no cadence from the trainer (--)', () => ({ F: ride({ noCad: true }) })],
  ['trec-body-nocad', 'Body page: no cadence, no heart rate', () => { const F = ride({ pg: 1, noCad: true }); F.hr = 0; F.tr.hrN = 0; F.tr.hrMax = 0; return { F }; }],
  ['trec-only', 'Trainer ride: only the target page (phone config), a workout', () => { const F = wkRide(); F.cfg = { ...F.cfg, tp: [] }; return { F }; }],
  ['thr', 'Trainer: heart rate found', () => { const F = trainer('ready'); F.scr = SCR.THR; return { F }; }],
  ['thr-none', 'Trainer: no heart rate yet', () => { const F = trainer('ready'); F.hr = 0; F.scr = SCR.THR; return { F }; }],
  ['trec-nohr', 'Trainer ride: lost, no heart rate', () => { const F = ride(); F.link.st = 'lost'; F.hr = 0; return { F }; }],
  ['tpick', 'Trainer chooser: Free ride / Training (7 workouts with the built-in 30 / 15)', () => { const F = trainer('ready'); F.rides = RSET; F.scr = SCR.TPICK; F.tlev = 0; F.sel = 1; return { F }; }],
  ['tpick-cat', 'Trainer chooser: the categories', () => { const F = trainer('ready'); F.rides = RSET; F.scr = SCR.TPICK; F.tlev = 1; F.sel = 2; return { F }; }],
  ['tpick-wk', 'Trainer chooser: VO2max workouts (long name), the length', () => { const F = trainer('ready'); F.rides = RSET; F.scr = SCR.TPICK; F.tlev = 2; F.tcat = 'v'; F.sel = 0; return { F }; }],
  ['tpick-wk-other', 'Trainer chooser: Other (no category), one workout', () => { const F = trainer('ready'); F.rides = [...RSET, { id: 'o1', n: 'Old cached ride', s: [[1200, 150]] }]; F.scr = SCR.TPICK; F.tlev = 2; F.tcat = 'o'; F.sel = 0; return { F }; }],
  ['tpick-free', 'Trainer: Free ride, still connecting', () => { const F = trainer('conn'); F.scr = SCR.TPICK; F.sel = 0; return { F }; }],
  ['menu-ms', 'Menu: the version and the frame time under the rows (1.14.0, worst case 999 ms)', () => { const F = onSet('incline', { kg: 102.5, reps: 100, logged: 3, plan: true }); go(F, ['menu']); F.sel = F.menu.length - 1; F.frameMs = 999; return { F }; }],
  /* ---- 27.11.6 DESIGN ONLY (no flow yet): the indoor trainer's chooser after the trainer and the heart rate are connected ---- */
  ['design-tchoose', 'DESIGN: chooser Free ride / Training / Routes', () => design(['Free ride', 'Training', 'Routes'], 1, 'Workouts by type|By type')],
  ['design-tcat', 'DESIGN: Training categories', () => design(['Endurance', 'Threshold', 'VO2max', 'Anaerobic', 'FTP test'], 2, '4 workouts', 0, 'TRAINING')],
  ['design-twk', 'DESIGN: a category\'s workouts (name + duration)', () => design(['VO2max 5 x 5', 'VO2max 30 / 15, 3 x 13', 'VO2max 4 x 4 min', 'Over-unders 3 x 9'], 1, '58 min, 5 x 5 min at 120 %|58 min', 0, 'VO2MAX')],
  ['tscan-chosen', 'Trainer: connected, a workout chosen', () => { const F = trainer('ready'); F.rides = [WKDEF]; F.tw = 1; return { F }; }],
  ['tscan-conn-chosen', 'Trainer: connecting, a workout chosen', () => { const F = trainer('conn'); F.rides = [WKDEF]; F.tw = 1; return { F }; }],
  ['trec-wk-hard', 'Workout: 13/13, SET 3, 1275 W, +25 W, next 1125 W', () => ({ F: wkRide() })],
  ['trec-wk-easy', 'Workout: recovery, -150 W, 1:23:45 left', () => { const F = wkRide({ at: 3000 + 600 + 1, ea: -150, tgt: 975 }); F.wk.tot = 5025 + 3601; return { F }; }],
  ['trec-wk-last', 'Workout: the last step', () => ({ F: wkRide({ last: true, tgt: 1000 }) })],
  ['trec-wk-done', 'Workout done, free ERG', () => { const F = ride({ tgt: 100 }); F.wkDone = NOW + 20; return { F }; }],
  ['trec-wk-ramp', 'Workout: the warm-up ramp, a long label above, "100 TO 250 W" under the target', () => { const F = wkRide({ at: 1500, tgt: 1175 }); F.wk.lab[0] = 'Long warm-up ramp'; return { F }; }],
  ['trec-wk-ramp-adj', 'Workout: a ramp with an offset: "110 TO 260 W, +10 W"', () => { const F = wkRide({ at: 1500, tgt: 1185 }); F.wk.ea = 10; return { F }; }],
  ['trec-wk-step25', 'Workout: step 25 (the buttons say -25 / +25), offset -150 W', () => { const F = wkRide({ at: 3000 + 600 + 1, ea: -150, tgt: 975 }); F.tr.step = 25; return { F }; }],
  ['trec-wk-page', 'Workout page: 13/13, SET 3/3, the magnifying glass', () => ({ F: wkRide({ pg: 1 }) })],
  ['trec-wk-page-ramp', 'Workout page: in the warm-up ramp (first step)', () => ({ F: wkRide({ pg: 1, at: 1000, tgt: 150 }) })],
  ['trec-wk-page-easy', 'Workout page: recovery, 1:23:45 left', () => { const F = wkRide({ pg: 1, at: 3000 + 600 + 1, ea: -150, tgt: 975 }); F.wk.tot = 5025 + 3601; return { F }; }],
  ['trec-wk-page-last', 'Workout page: the last step (cool-down ramp)', () => ({ F: wkRide({ pg: 1, last: true, tgt: 1000 }) })],
  ['trec-wk-body', 'Workout: body page', () => ({ F: wkRide({ pg: 3 }) })],
  ['trec-wk-stats', 'Workout: stats page (page 6 of 7)', () => ({ F: wkRide({ pg: 4 }) })],
  // 1.13.1: the SKIP page (pg 2 after the workout page): the step now and its time left, the SKIP pill, the next step with its watts
  ['trec-wk-skip', 'SKIP page: 30/15, 9:59 left, next Recovery spin 1125 W', () => ({ F: wkRide({ pg: 2 }) })],
  ['trec-wk-skip-long', 'SKIP page: long labels, a 1:23:45 step, 4-digit watts', () => { const F = wkRide({ pg: 2, at: 1 }); const W = F.wk; W.dur[0] = 5026; W.lab[0] = 'Very long warm-up step label'; W.lab[1] = 'Long over-under block name'; return { F }; }],
  ['trec-wk-skip-easy', 'SKIP page: in the recovery, next 30/15', () => ({ F: wkRide({ pg: 2, at: 3000 + 600 + 1, tgt: 1125 }) })],
  ['trec-wk-skip-press', 'SKIP page: the pill tapped (flashing)', () => { const F = wkRide({ pg: 2 }); F.pr = { k: 'skip', i: -1, scr: SCR.TREC, at: 0, ev: null, arg: 3 }; return { F }; }],
  ['trec-wk-skip-last', 'SKIP page: the last step (no pill, "Last step")', () => ({ F: wkRide({ pg: 2, last: true, tgt: 1000 }) })],
  ['trec-fb-page', 'Built-in 30/15: workout page in the openers', () => { const F = ride(); const W = F.wk = newWk(wkFallback(250)); const t = 480 + 180 + 120 + 30 + 20; wkAt(W, t); F.tr.t = t; F.tr.tgt = 130; F.tr.pg = 2; return { F }; }],
  ['trec-fb-build', 'Built-in 30/15: the build ramp on the target page', () => { const F = ride(); const W = F.wk = newWk(wkFallback(250)); const t = 480 + 90; wkAt(W, t); F.tr.t = t; F.tr.tgt = 213; F.tr.step = 5; return { F }; }],
  // 1.14.0: a workout's first page (trNow): the step counting down on the bezel, the reps as segments, the time left biggest
  ['trec-now-work', 'Workout page 1: a 30 s in set 1, rep 7/13, 18 s left, 362 / 370 W', () => ({ F: fbNow(1170 + 6 * 45 + 12, 362) })],
  ['trec-now-off', 'Workout page 1: 330 W of 370 (more than 5 % off: orange)', () => ({ F: fbNow(1170 + 6 * 45 + 20, 330) })],
  ['trec-now-rec', 'Workout page 1: the 15 s float after rep 7', () => ({ F: fbNow(1170 + 6 * 45 + 35, 131) })],
  ['trec-now-rest', 'Workout page 1: the rest between set 1 and 2', () => ({ F: fbNow(1170 + 570 + 60, 128) })],
  ['trec-now-last', 'Workout page 1: the last rep of the last set', () => ({ F: fbNow(1170 + 1500 + 540 + 10, 371) })],
  ['trec-now-warm', 'Workout page 1: the warm-up ramp, step 1/11', () => ({ F: fbNow(300, 131) })],
  ['trec-now-paused', 'Workout page 1: paused (grey)', () => { const F = fbNow(1170 + 6 * 45 + 12, 0); F.tr.st = 'pause'; F.hr = 0; F.link.cadAt = -1e9; return { F }; }],
  ['trec-now-long', 'Workout page 1: a 1:23:45 step, 4-digit watts, a long next label', () => { const F = wkRide({ at: 1 }); const W = F.wk; W.dur[0] = 5026; W.lab[1] = 'Long over-under block name'; return { F }; }],
  // 1.14.5: the round's card at a step's start (CARD_S s over the page): work, recovery, the last round, warm-up, the rest between sets, worst case
  ['trec-card-work', 'Round card: round 7 of 13, 0:30, 370 W, then 0:15, 125 W', () => card(fbNow(1170 + 6 * 45 + 1, 210))],
  ['trec-card-rec', 'Round card: RECOVER, 0:15, 125 W, next: round 8 of 13', () => card(fbNow(1170 + 6 * 45 + 31, 300))],
  ['trec-card-last', 'Round card: LAST ROUND (13 of 13 of the last set)', () => card(fbNow(1170 + 1500 + 540 + 1, 150))],
  ['trec-card-next-last', 'Round card: the float before the last round (next: last round)', () => card(fbNow(1170 + 1500 + 540 - 14, 300))],
  ['trec-card-warm', 'Round card: WARM-UP, 8:00, 100-188 W ramp (the first step)', () => card(fbNow(1, 100))],
  ['trec-card-set', 'Round card: the rest between set 1 and 2 (next: round 1 of 13)', () => card(fbNow(1170 + 570 + 1, 300))],
  ['trec-card-long', 'Round card, worst case: a 1:23:45 step, 4-digit watts, a long label, a ramp next', () => { const F = wkRide({ at: 1 }); const W = F.wk; W.dur[0] = 5026; W.lab[0] = 'Very long over-under name'; W.hard[0] = true; W.kd[0] = 1; W.w[0] = 1888; W.w2[1] = 1999; W.ha = 150; return card(F); }],
  ['trec-card-watts', 'Round card over the watt page (any page)', () => { const F = fbNow(1170 + 6 * 45 + 1, 210); F.tr.pg = 1; return card(F); }],
  ['tsum', 'Trainer saved: free ride overview', () => tsPage(tsRide(), 'ov')],
  ['tsum-wk', 'Trainer saved: a workout, all 39 intervals, 3/3 sets', () => tsPage(tsRide({ def: TS_DEF, t: 3000, pw: TS_FADE }), 'ov')],
  ['tsum-wk-part', 'Trainer saved: a workout ended in set 2 (21/39)', () => tsPage(tsRide({ def: TS_DEF, t: 300 + 120 + 13 * 45 + 180 + 8 * 45 + 10, pw: TS_FADE }), 'ov')],
  ['tsum-wk-noiv', 'Trainer saved: a workout without intervals (62 %)', () => tsPage(tsRide({ def: { id: 'e', n: 'Endurance', s: [[3600, 200, null, 0, 'Z2']] }, t: 2232 }), 'ov')],
  ['tsum-iv', 'Summary intervals: table, 3 sets x 13, fading, 4-digit watts', () => tsPage(tsRide({ def: TS_DEF, t: 3000, pw: TS_FADE }), 'iv')],
  ['tsum-iv-part', 'Summary intervals: ended inside set 2 (grey row)', () => tsPage(tsRide({ def: TS_DEF, t: 300 + 120 + 13 * 45 + 180 + 8 * 45 + 10, pw: TS_FADE }), 'iv')],
  ['tsum-iv-5', 'Summary intervals: 5 x 5 min, no sets (runs of intervals)', () => tsPage(tsRide({ def: { id: 'v', n: 'VO2max 5 x 5', s: [[600, 150, null, 0, 'Warm-up'], [5, [[300, 1250, null, 1, 'VO2'], [180, 150, null, 0, 'Easy']], 1]] }, t: 3000, pw: (k, g) => g > 1000 ? g - Math.floor(k / 100) : g }), 'iv')],
  ['tsum-iv-1', 'Summary intervals: one 20 min interval', () => tsPage(tsRide({ def: { id: 'f', n: 'FTP 20', s: [[600, 150, null, 0, 'Warm-up'], [1200, 1250, null, 1, 'FTP'], [600, 150, null, 0, 'Cool-down']] }, t: 2400, pw: (k, g) => g - 40 }), 'iv')],
  ['tsum-iv-many', 'Summary intervals: 2 x 100 bursts in 2 sets', () => tsPage(tsRide({ def: { id: 'm', n: 'Micro bursts', s: [[2, [[100, [[10, 1250, null, 1, 'On'], [5, 125, null, 0, 'Off']], 1], [120, 125, null, 0, 'Rest']], 1]] }, t: 3300, pw: (k, g) => g - (k % 7) }), 'iv')],
  ['tsum-hr', 'Summary heart rate: zones, recovery line', () => tsPage(tsRide({ def: TS_DEF, t: 3000, pw: TS_FADE }), 'hr')],
  ['tsum-hr-curve', 'Summary heart rate: no zones: the curve, recovery', () => tsPage(tsRide({ def: TS_DEF, t: 3000, pw: TS_FADE, zones: null }), 'hr')],
  ['tsum-hr-5', 'Summary heart rate: 5 x 5 min, zones, recovery', () => tsPage(tsRide({ def: { id: 'v', n: 'VO2max 5 x 5', s: [[600, 150, null, 0, 'Warm-up'], [5, [[300, 1250, null, 1, 'VO2'], [180, 150, null, 0, 'Easy']], 1]] }, t: 3000 }), 'hr')],
  ['tsum-hr-free', 'Summary heart rate: free ride, zones', () => tsPage(tsRide(), 'hr')],
  ['tsum-hr-free-curve', 'Summary heart rate: free ride, no zones: the curve', () => tsPage(tsRide({ zones: null }), 'hr')],
  ['tsum-hr-none', 'Summary heart rate: none recorded', () => tsPage(tsRide({ hr: () => 0 }), 'hr')],
  ['tsum-pw', 'Summary power (the last page, DONE)', () => tsPage(tsRide(), 'pw')],
  ['tsum-pw-short', 'Summary power: a 45 s ride (30 s best only)', () => tsPage(tsRide({ t: 45 }), 'pw')],
  ['tsum-pw-tiny', 'Summary power: a 20 s ride (no best, no NP)', () => tsPage(tsRide({ t: 20 }), 'pw')],
  ['pr-flash', 'New record flash', () => { const F = onSet('incline', { kg: 102.5, reps: 100 }); F.flash = { k: 'pr', until: NOW + 3, kg: 102.5, reps: 100, t: 'w' }; return { F }; }],
  ['lap-flash', 'Lap flash', () => { const F = rec('run'); F.flash = { k: 'lap', n: 188, t: 5025, d: 1000, until: NOW + 5 }; return { F }; }],
  ['glance', 'Glance', () => { const F = mk(); F.scr = SCR.GLANCE; return { F, sum: SUM }; }],
  /* ---- 1.12. DESIGN STEP: today, the outdoor ride's power meter step, its new pages (worst case; DESIGN below: plausible numbers) ---- */
  ['home-today', 'Start list: today\'s sport on top with its sub line (long name, 1.14.0)', () => { const F = mk({ last: 'ride' }); setToday(F, W_TODAY); return { F, sum: SUM }; }],
  ['home-today-off', 'Start list: the next row (1.14.1: no suggestions)', () => { const F = mk({ last: 'ride' }); setToday(F, W_TODAY); F.sel = 1; return { F, sum: SUM }; }],
  ['today', 'Trainer choice: Today\'s workout first (long name), Free ride, Training', () => { const F = trainer('ready'); setToday(F, W_TODAY); F.rides = [W_TODAY_RIDE]; F.scr = SCR.TPICK; F.tlev = 0; F.sel = 0; return { F }; }],
  ['today-row', 'Trainer choice: Free ride selected under Today\'s workout', () => { const F = trainer('ready'); setToday(F, W_TODAY); F.rides = [W_TODAY_RIDE]; F.scr = SCR.TPICK; F.tlev = 0; F.sel = 1; return { F }; }],
  ['today-run', 'Run choice: Today\'s workout / Start, Start selected', () => { const F = mk(); setToday(F, { id: 'r', n: 'Easy run with strides', sp: 'run', min: 45 }, []); F.dsp = 'run'; F.scr = SCR.TODAY; F.sel = 1; return { F }; }],
  ['pscan-search', 'Power meter: searching, SKIP', () => ({ F: pmFlow('scan', [], -1) })],
  ['pscan-list', 'Power meter: 2 found', () => ({ F: pmFlow('scan', PMS, -1) })],
  ['pscan-skip', 'Power meter: Skip selected', () => { const F = pmFlow('scan', PMS, -1); F.sel = 2; return { F }; }],
  ['pscan-conn', 'Power meter: connecting', () => ({ F: pmFlow('conn', PMS, -1) })],
  ['pscan-ready', 'Power meter: connected, watts, battery, NEXT', () => ({ F: pmFlow('ready', PMS, 64) })],
  ['pscan-sys', 'Power meter from the watch\'s sensors: Connected, 1250 W, NEXT', () => { const F = pmFlow('off', [], -1); F.spw = 1250; F.spwAt = NOW; return { F }; }],
  ['pscan-cal', 'Power meter connected: UP / DOWN, the pill CALIBRATE (1.13.5)', () => ({ F: pmCal('', '', 1) })],
  ['pscan-cal-next', 'Power meter connected with a control point: NEXT, the side arc', () => ({ F: pmCal('', '', 0) })],
  ['pscan-cal-ask', 'Calibrate: crank down, no weight; CALIBRATE', () => ({ F: pmCal('ask', '') })],
  ['pscan-cal-run', 'Calibrate: Calibrating (no pill)', () => ({ F: pmCal('cal', 'run') })],
  ['pscan-cal-ok', 'Calibrate: OK, offset -32768 (worst case), NEXT', () => { const F = pmCal('cal', 'ok'); F.pm.calOff = -32768; return { F }; }],
  ['pscan-cal-fail', 'Calibrate: Failed, Try again, RETRY', () => ({ F: pmCal('cal', 'fail') })],
  ['pscan-cal-lost', 'Calibrate: Failed, Connection lost, RETRY', () => { const F = pmCal('cal', 'lost'); F.pm.st = 'lost'; return { F }; }],
  ['pscan-cal-none', 'Calibrate: Failed, Not supported, NEXT', () => ({ F: pmCal('cal', 'none') })],
  ['menu-home', 'History & settings: History, Sync now, Connected, Pair again (1.14.0)', () => ({ F: go(mk({ last: 'run' }), ['menu']) })],
  ['home-end', 'Start list scrolled to its end: More, History & settings (set apart, 1.14.0)', () => { const F = mk({ last: 'run' }); F.sel = homeItems(F).indexOf('set'); return { F }; }],
  ['home-end-unpaired', 'Start list, not paired: History & settings says Pair with phone', () => { const F = mk({ last: 'run', paired: false }); F.sel = homeItems(F).indexOf('set'); return { F }; }],
  ['menu-fps', 'History & settings scrolled to its end: the error row, version and frame time (worst case)', () => { const F = go(mk({ last: 'run', err: 'onTick: UnexpectedTypeException in Draw.trNow' }), ['menu']); F.frameMs = 188; F.sel = F.menu.length - 1; return { F }; }],
  ['menu-conn', 'History & settings: Connected, the account\'s name as its sub line (1.14.0, long name)', () => { const F = go(mk({ last: 'run', acct: 'Maximilian Mustermann-Langname' }), ['menu']); F.sel = 3; return { F }; }],
  ['menu-cues', 'History & settings: Round cues, its setting as the sub line (1.14.5)', () => { const F = go(mk({ last: 'run' }), ['menu']); F.sel = 1; return { F }; }],
  ['menu-cues-vib', 'History & settings: Round cues switched to Vibration only (START once)', () => { const F = go(mk({ last: 'run' }), ['menu', 'down', 'start']); return { F }; }],
  // 1.14.0 (the owner 08.12.): the start list and its settings with plausible content (the pictures in the report)
  ['start-top', 'Start list, top: today\'s sport first with its sub line', () => { const F = mk({ last: 'ride', acct: 'Freddy' }); setToday(F, D_TODAY); F.rides = [D_RIDE]; return { F, sum: D_SUM }; }],
  ['start-end', 'Start list scrolled to its end: History & settings', () => { const F = mk({ last: 'ride', acct: 'Freddy' }); setToday(F, D_TODAY); F.sel = homeItems(F).indexOf('set'); return { F, sum: D_SUM }; }],
  ['start-tpick', 'Indoor trainer\'s choice: Today\'s workout first', () => { const F = trainer('ready'); setToday(F, D_TODAY); F.rides = [D_RIDE]; L_pl(F.link); F.scr = SCR.TPICK; F.tlev = 0; F.sel = 0; return { F }; }],
  ['start-set', 'History & settings', () => { const F = go(mk({ last: 'ride', acct: 'Freddy Example' }), ['menu']); F.frameMs = 14; return { F }; }],
  ['start-set-end', 'History & settings scrolled to its end: the version', () => { const F = go(mk({ last: 'ride', acct: 'Freddy Example' }), ['menu']); F.frameMs = 14; F.sel = F.menu.length - 1; return { F }; }],
  ['start-run', 'Run with today\'s run: Today\'s workout / Start', () => { const F = mk({ last: 'ride' }); setToday(F, { id: 'r', n: 'Easy run + strides', sp: 'run', min: 45 }, []); F.dsp = 'run'; F.scr = SCR.TODAY; return { F }; }],
  ['menu-unpaired', 'History & settings, not paired: History, Pair with phone', () => { const F = go(mk({ last: 'run', paired: false }), ['menu']); F.sel = 1; return { F }; }],
  ['hist-list', 'History: the ride selected, its day, time and km', () => hist(SCR.HIST, 0)],
  ['hist-list-other', 'History: a more sport with a long name', () => hist(SCR.HIST, 2)],
  ['hist-list-kraft', 'History: strength, its sets', () => hist(SCR.HIST, 4)],
  ['hist-empty', 'History: nothing yet', () => hist(SCR.HIST, 0, [])],
  ['hdet-ride', 'History entry: a ride (km, avg W, avg HR), SENT', () => hist(SCR.HDET, 0)],
  ['hdet-trainer', 'History entry: the trainer (avg W, NP, avg HR), the workout', () => hist(SCR.HDET, 1)],
  ['hdet-other', 'History entry: a more sport (avg HR, max HR, kcal)', () => hist(SCR.HDET, 2)],
  ['hdet-run', 'History entry: a run (km, pace, avg HR)', () => hist(SCR.HDET, 3)],
  ['hdet-kraft', 'History entry: strength (sets, exercises, avg HR)', () => hist(SCR.HDET, 4)],
  ['thr-ride', 'Ride: heart rate step', () => { const F = pmFlow('ready', PMS, 64); F.hr = 188; F.hrAt = NOW; F.hrTo = 'ready'; F.scr = SCR.THR; return { F }; }],
  ['rp-main', 'Ride page 1: header time, 3s power, speed, HR, distance', () => ({ F: oRide(0) })],
  ['rp-train', 'Ride page 2: lap power, HR zone bar, lap time, cadence', () => ({ F: oRide(1) })],
  ['rp-train-nohr', 'Ride page 2: no heart rate', () => { const F = oRide(1); F.rec.hr = 0; return { F }; }],
  ['rp-train-zones', 'Ride page 2: the profile\'s zones, zone 5', () => { const F = oRide(1); F.hrZ = [100, 130, 150, 165, 180, 199]; return { F }; }],
  ['rp-terrain', 'Ride page 3: grade, elevation profile, climb, distance', () => ({ F: oRide(2) })],
  ['rp-terrain-none', 'Ride page 3: no altitude yet', () => { const F = oRide(2); Object.assign(F.rec, { alt: null, el: [], gr: null }); return { F }; }],
  ['rp-over', 'Ride page 4: clock, fuel, kcal, batteries', () => ({ F: oRide(3) })],
  ['rp-lap', 'Ride page 5: the lap now', () => ({ F: oRide(4) })],
  ['rp-lap-done', 'Ride page 5 right after a lap (LAP 3 DONE)', () => ({ F: oLap() })],
  ['rp-drink', 'DRINK banner over page 1', () => { const F = oRide(0); F.fuel = { k: 'drink', until: NOW + FUEL_S }; return { F }; }],
  ['rp-both', 'EAT & DRINK banner over page 3', () => { const F = oRide(2); F.fuel = { k: 'both', until: NOW + FUEL_S }; return { F }; }],
  ['rp-route', 'Ride: the route page after the five', () => { const F = oRide(0); setRoute(F, routeOf()); F.rec.d = 23456; F.rec.pg = routeIx(F); return { F }; }],
  /* ---- 1.12.2 the configurator's layouts: 6 fields, the map screen (track, route), swim, the other sports' new fields; worst case ---- */
  ['lay6-ride', 'Ride, 6 fields (1 + 2 + 2 + 1)', () => onPages(oRide(0), [['time', 'power3s', 'speed', 'hr', 'dist', 'cadence']])],
  ['lay6-ride-b', 'Ride, 6 fields: lap and terrain', () => onPages(oRide(0), [['lapTime', 'lapPower', 'grade', 'climb', 'np', 'kcal']])],
  ['lay6-run', 'Run, 6 fields', () => onPages(rec('run'), [['pace', 'avgPace', 'dist', 'time', 'hr', 'cadence']])],
  ['lay5-ride', 'Ride, 5 fields, a graphic', () => onPages(oRide(0), [['time', 'power3s', 'elev', 'hr', 'speed']])],
  ['lay4-w', 'Ride, 4 fields with the HR bar', () => onPages(oRide(0), [['power3s', 'hrBar', 'hr', 'speed']])],
  ['lay1-hr', 'Ride, the HR zone bar alone', () => onPages(oRide(0), [['hrBar']])],
  ['lay3-w', 'Ride, 3 fields with the elevation', () => onPages(oRide(0), [['power3s', 'elev', 'speed']])],
  ['lay2-w', 'Ride, 2 fields with the HR bar', () => onPages(oRide(0), [['power3s', 'hrBar']])],
  ['lay1-w', 'Ride, the elevation alone', () => onPages(oRide(0), [['elev']])],
  ['map-track', 'Map screen, no route: the track so far', () => onPages(oRide(0), [['power3s'], ['map']], 1, R => { R.trk = TRACK(); })],
  ['map-track-none', 'Map screen, no GPS yet', () => onPages(oRide(0), [['power3s'], ['map']], 1)],
  ['map-route', 'Map screen with a route', () => { const F = onPages(oRide(0), [['power3s'], ['map']], 1).F; setRoute(F, routeOf()); F.rec.d = 23456; return { F }; }],
  ['swim-1', 'Pool swim page 1', () => onPages(swim(), [['time', 'swDist', 'pace100', 'lengths']])],
  ['swim-2', 'Pool swim page 2 (rest at the wall)', () => onPages(swim(), [['restT', 'hr', 'strokeRate', 'clock']])],
  ['swim-6', 'Pool swim, 6 fields', () => onPages(swim(), [['time', 'swDist', 'pace100', 'lengths', 'restT', 'strokeRate']])],
  ['other-6', 'More sport, 6 fields', () => onPages(rec('other', { type: 'Hike' }), [['time', 'dist', 'speed', 'climb', 'hr', 'clock']])],
  ['other-map', 'More sport, map screen', () => onPages(rec('other', { type: 'Hike' }), [['map']], 0, R => { R.trk = TRACK(); })],
  ['tscan-skip', 'Trainer: list, Skip selected', () => { const F = trainer('scan'); F.sel = 3; return { F }; }],
  // 1.15.0: the route ride
  ['tpick-route', 'Trainer chooser: the row Route', () => rtPick(0, 1)],
  ['tpick-route-none', 'Trainer chooser: Route, none sent yet', () => rtPick(0, 1, { routes: [] })],
  ['tpick-route-pair', 'Trainer chooser: Route, no phone paired', () => rtPick(0, 1, { routes: null, f: { paired: false } })],
  ['troute', 'Route list: the e-bike route', () => rtPick(3, 1)],
  ['troute-load', 'Route list: the profile loads', () => rtPick(3, 0, { f: { rtLd: 'demo-alpe' } })],
  ['troute-bad', 'Route list: not loaded', () => rtPick(3, 0, { f: { rtBad: 'demo-alpe' } })],
  ['troute-noh', 'Route list: a route without heights', () => rtPick(3, 3)],
  ['tscan-route', 'Trainer connected, the route chosen', () => { const F = trainer('ready'); F.prof = newProf(DEMO_PROFILES['demo-oisans']); F.tw = -2; return { F }; }],
  ['tscan-route-search', 'Trainer: searching with a route chosen (no SKIP)', () => { const F = trainer('scan', { empty: true }); F.tw = -2; return { F }; }],
  ['trt-eb', 'Route page: on the climb, e-bike Auto', () => ({ F: routeRide() })],
  ['trt-eb-low', 'Route page: battery 8 %, Turbo', () => { const F = routeRide({ md: 3 }); F.rr.bat = 30; return { F }; }],
  ['trt-plain', 'Route page: on the climb, no e-bike', () => ({ F: routeRide({ id: 'demo-alpe', x: 3000 }) })],
  ['trt-down', 'Route page: a descent', () => ({ F: routeRide({ x: 17000 }) })],
  ['trt-long', 'Route page: worst case (long name, 1250 W, 1:23:45)', () => { const F = routeRide({ id: 'demo-alpe', long: true }); F.rr.v = 28.5; F.rr.g = -14.8; F.rr.P.len = 223456; F.rr.P.up = 12345; return { F }; }],
  ['trt-lost', 'Route page: the trainer lost', () => { const F = routeRide(); F.link.st = 'lost'; F.link.ever = true; return { F }; }],
  ['trt-pm', 'Route page: a power meter only', () => { const F = routeRide(); F.link.ctl = false; return { F }; }],
  ['trt-fin', 'Route page: after the finish', () => ({ F: routeRide({ x: 48900 }) })],
  ['trt-prof', 'Profile page: the second stage', () => ({ F: routeRide({ x: 28000, pg: 'prof' }) })],
  ['trt-prof-one', 'Profile page: one stage, no e-bike', () => ({ F: routeRide({ id: 'demo-alpe', x: 6000, pg: 'prof', long: true }) })],
  ['trt-prof-fin', 'Profile page: after the finish', () => ({ F: routeRide({ x: 48900, pg: 'prof' }) })],
  ['trt-supp', 'Support page: Auto, it lasts', () => ({ F: routeRide({ pg: 'supp' }) })],
  ['trt-supp-turbo', 'Support page: Turbo, empty before the finish', () => ({ F: routeRide({ pg: 'supp', md: 3 }) })],
  ['trt-supp-off', 'Support page: Off', () => ({ F: routeRide({ pg: 'supp', md: RM_OFF }) })],
  ['trt-stats', 'Stats page on a route: the stage', () => ({ F: routeRide({ x: 28000, pg: 'stats' }) })],
  ['trt-stage', 'Banner: stage 1 done', () => rtFlash({ k: 'stage', n: 1, d: 13550, up: 1116 })],
  ['trt-finish', 'Banner: the finish', () => rtFlash({ k: 'fin', d: 123456, up: 12345, t: 5025 })],
  ['trt-batt', 'Banner: battery empty', () => rtFlash({ k: 'batt' })],
  ['trt-pause', 'Pause list: Support as its last row', () => { const F = tPaused(routeRide()); F.sel = 3; return { F }; }],
  ['trt-modes', 'The modes', () => { const F = tPaused(routeRide()); F.sel = 3; return { F: go(F, ['start']) }; }],
  ['tsum-rt', 'Trainer saved: the route, all stages, e-bike', () => rtSum({ x: 48500 })],
  ['tsum-rt-part', 'Trainer saved: the route, ended in stage 2', () => rtSum({ x: 28000, md: 3 })],
  ['tsum-rt-plain', 'Trainer saved: the route without e-bike', () => rtSum({ id: 'demo-alpe', x: 13600 })],
  ['tsum-rt-ov', 'Trainer saved: a route ride\'s time and power', () => rtSum({ x: 48500, page: 'ov' })],
  ['trec-none', 'Trainer ride without a trainer (skipped)', () => { const F = ride(); F.link = newLink(''); F.tnone = true; return { F }; }],
];
export { END_ROWS, saveOffer };

/* ---- 27.11.7: Connect IQ Store screenshots (tools/watch-storeshots.cjs). Not part of SCENES (those are the worst cases the layout check
 *      and the tests walk): the same screens with plausible numbers, an FTP of 250 W, the built-in 30/15 (wkFallback), a rider at
 *      250..370 W, 85..96 rpm, heart rate 105..175. ---- */
const ST_FTP = 250;
const ST_RIDES = [{ id: 'z2', n: 'Endurance 60 min', c: 'e', s: [[3600, 160]] }, { id: 'z3', n: 'Tempo 2 x 20 min', c: 'e', s: [[2, [[1200, 200, null, 1, 'Tempo'], [300, 130]], 1]] },
  { id: 'ss', n: 'Sweet Spot 3 x 10', c: 't', s: [[600, 120, 180, 0, 'Warm-up'], [3, [[600, 225, null, 1, 'SS'], [240, 130]], 1], [600, 150, 110, 0, 'Cool-down']] },
  { id: 'th', n: 'Threshold 2 x 15', c: 't', s: [[600, 120, 190, 0, 'Warm-up'], [2, [[900, 250, null, 1, 'FTP'], [300, 130]], 1], [600, 150, 110, 0, 'Cool-down']] },
  { id: 'v5', n: 'VO2 5 x 4 min', c: 'v', s: [[600, 120, 200, 0, 'Warm-up'], [5, [[240, 300, null, 1, 'VO2'], [240, 130]], 1], [600, 150, 110, 0, 'Cool-down']] },
  { id: 'v4', n: '40/20, 2 x 10', c: 'v', s: [[600, 120, 200, 0, 'Warm-up'], [2, [[10, [[40, 330, null, 1, '40/20'], [20, 125]], 1], [300, 130, null, 0, 'Rest']], 1], [600, 150, 110, 0, 'Cool-down']] },
  { id: 'sp', n: 'Sprints 8 x 30 s', c: 'a', s: [[8, [[30, 450, null, 1, 'Go'], [270, 120]], 1]] }, { id: 'rp', n: 'Ramp test', c: 'f', s: [[1200, 100, 400, 1, 'Ramp']] }];
const ST_SUM = { pts: 1840, delta: 215 };
/** the trainer, connected, ERG, the rider's live numbers */
function stTrainer(st = 'ready') { const F = trainer(st); F.ftp = ST_FTP; const L = F.link; L.pw = 372; L.cad = 94; F.hr = 164; F.rides = ST_RIDES; return F; }
/** the built-in 30/15 at 250 W FTP, second t (default: 7/13 of set 2, 12 s in), the + / - at 5 W */
function stRide(pg = 0, t = 1170 + 750 + 6 * 45 + 12) {
  const F = stTrainer(), R = F.tr = newRide(NOW - t, 130), W = F.wk = newWk(wkFallback(ST_FTP)); wkAt(W, t);
  Object.assign(R, { t, tgt: wkTarget(W, t), step: 5, pg: pg ? pg + 1 : 0, st: 'run', pwSum: 238 * t, pwMax: 512, kj: 238 * t / 1000, np4: 262 ** 4 * 10, npN: 10, cadSum: 91 * t, cadN: t, hrSum: 148 * t, hrN: t, hrMax: 171, bT0: 0, bSum: 0, bN: 0 });
  F.scr = SCR.TREC; return F;
}
/** the summary of the whole built-in 30/15, ridden: the hard ones a few watts around the target and fading a little, the heart behind */
function stSum(page) {
  const def = wkFallback(ST_FTP), W = newWk(def);
  const pw = (k, g) => g >= 300 ? g + ((k * 7) % 9) - 4 - Math.floor(k / 1100) : g + ((k * 5) % 7) - 3;
  const hr = (() => { let h = 92; return (k, p) => { h += (66 + p * .29 - h) / 25; return h; }; })();
  return tsPage(tsRide({ def, t: W.tot, pw, hr, cad: 91, zones: [100, 120, 135, 148, 158, 190], name: def.n }), page);
}
/** [id, label, () => { F, now?, sum?, ui? }] in the store's order */
export const STORE = [
  ['home', 'Start menu: the sports on the wheel, Trainer chosen, week points', () => { const F = mk({ last: 'run' }); F.sel = 2; return { F, sum: ST_SUM }; }],
  ['trainer', 'Indoor trainer connected, ERG ready', () => ({ F: stTrainer() })],
  ['categories', 'Training: the categories', () => { const F = stTrainer(); F.scr = SCR.TPICK; F.tlev = 1; F.sel = 2; return { F }; }],
  ['workouts', 'Training: the VO2max workouts with their length', () => { const F = stTrainer(); F.scr = SCR.TPICK; F.tlev = 2; F.tcat = 'v'; F.sel = 0; return { F }; }],
  ['target', 'Ride: the target page in an interval', () => ({ F: stRide(0) })],
  ['workout', 'Ride: the workout page, the steps around now', () => ({ F: stRide(1) })],
  ['summary', 'Summary: all intervals done', () => stSum('ov')],
  ['intervals', 'Summary: the intervals set by set', () => stSum('iv')],
  ['heartrate', 'Summary: heart rate zones and recovery', () => stSum('hr')],
  ['strength', 'Strength: a set of bench press', () => { const F = onSet('bench', { kg: 80, reps: 8, logged: 2 }); F.hr = 128; F.start = NOW - 1520; return { F }; }],
];

/* ---- 1.12. DESIGN STEP: the pictures for the owner (tools/watch-design.cjs), plausible numbers, in the order of the three sheets:
 *      [file, title, [[id, caption, () => { F, now?, sum? }]]]. tools/watchoutdoor-test.mjs runs the layout check over them too. ---- */
const D_RIDE = { id: 'th48', n: '4 x 8 min Threshold', c: 't', s: [[600, 120, 200, 0, 'Warm-up'], [4, [[480, 260, null, 1, 'Threshold'], [240, 130]], 1], [600, 150, 110, 0, 'Cool-down']] };
const D_TODAY = { id: 'th48', n: D_RIDE.n, sp: 'trainer', min: 58 };
const D_SUM = { pts: 1840, delta: 215 };
const dHome = (today, o = {}) => { const F = mk({ last: o.last || 'ride' }); setToday(F, today); F.rides = [D_RIDE]; if (o.sel) F.sel = o.sel; return { F, sum: D_SUM }; };
/** 1.14.0: the sport's choice with today's entry (the trainer: TPICK with Today's workout first; run, ride, strength: SCR.TODAY) */
const dToday = (today, sel = 0, sp = 'trainer') => { const F = sp === 'trainer' ? trainer('ready') : mk(); setToday(F, today); F.rides = [D_RIDE]; if (sp === 'trainer') { L_pl(F.link); F.tlev = 0; F.scr = SCR.TPICK; } else { F.dsp = sp; F.scr = SCR.TODAY; } F.sel = sel; return { F }; };
/** the trainer as today's workout gets it: connected, the workout chosen (F.tw) */
function dTrainer() { const F = trainer('ready'); F.rides = [D_RIDE]; F.tw = 2; L_pl(F.link); F.hr = 0; return F; } // tw 2: rides(F) has the built-in 30/15 first
const L_pl = L => { L.pw = 182; L.cad = 88; L.list = [{ name: 'KICKR CORE 2 5A1F', ftms: true }, { name: 'Tacx Neo 2T', ftms: true }]; };
const D_PMS = [{ name: 'Assioma DUO', ftms: false }, { name: 'Favero 4C', ftms: false }];
function dPm(st, list = D_PMS, batt = 64) { const F = pmFlow(st, list, batt); F.pm.pw = 212; return F; }
/** an outdoor ride, 1:12:34 in, plausible numbers on every page */
function dRide(pg, o = {}) {
  const F = mk({ last: 'ride' }); F.sp = 'ride'; F.hr = 152; const R = newRec(NOW - 4354), t = 4354;
  const el = Array.from({ length: 58 }, (x, i) => Math.round(420 + 180 * Math.sin(i / 11) + 120 * Math.sin(i / 4.3) + i * 4));
  Object.assign(R, { t, d: 38420, v: 31.6 / 3.6, hr: 152, cad: 89, pw: 247, p3: [244, 247, 250], pwSum: 214 * t, np4: 231 ** 4 * 10, npN: 10, gain: 642, kcal: 1184, pg,
    hrS: 148 * 4300, hrN: 4300, lapT0: t - 252, lapD0: 36600, lapP0: 214 * t - 268 * 252, lapH0: 148 * 4300 - 168 * 250, lapN0: 4050, lhMax: 176, laps: [{ t: 1500, d: 12000 }, { t: 1500, d: 12000 }],
    alt: el[el.length - 1], gr: 6.5, el, batt: 78, pmBatt: 64, drI: 900, drk: t + 340, eaI: 2700, eak: 5400 });
  F.rec = R; F.scr = SCR.REC; if (o.hrZ) F.hrZ = o.hrZ;
  return F;
}
function dLap() { const F = dRide(1); F.cues = []; lap(F, NOW); return F; }
/** 1.13.2: the trainer riding today's 4 x 8 min, 25 min in (page pg: 0 target, 1 workout, 2 SKIP STEP) */
function dTRide(pg = 0) {
  const F = ride({ tgt: 260 }); L_pl(F.link); F.link.pw = 258; F.rides = [D_RIDE]; const W = F.wk = newWk(D_RIDE); wkAt(W, 1500);
  Object.assign(F.tr, { t: 1500, tgt: 260, step: 5, pg: pg ? pg + 1 : 0, pwSum: 205 * 1500, pwMax: 312, kj: 307, np4: 228 ** 4 * 10, npN: 10, cadSum: 90 * 1500, cadN: 1500, hrSum: 146 * 1500, hrN: 1500, hrMax: 171, bT0: 1380, bSum: 259 * 120, bN: 120 });
  F.hr = 158; return F;
}
/** 1.13.5: the history with plausible entries (newest first), the power meter's calibration (a Stages left crank) */
const D_HIST = [['ride', '', NOW, 12021714, 6130, 52340, 142, 171, 198, 214, 1310, 3, 0, 1, 'a'], ['trainer', '4 x 8 min Threshold', NOW, 12011830, 3480, 0, 138, 166, 205, 228, 712, 0, 0, 1, 'b'],
  ['run', '', NOW, 11300712, 2712, 8420, 151, 172, 0, 0, 610, 2, 0, 1, 'c'], ['kraft', '', NOW, 11291905, 3120, 0, 112, 148, 0, 0, 0, 5, 18, 1, 'd'], ['other', 'Hike', NOW, 11281002, 9840, 14200, 118, 152, 0, 0, 980, 1, 0, 0, 'e']];
function dHist(scr, sel, l = D_HIST) { const F = mk({ last: 'ride' }); setHist(F, l); F.menu = ['History', 'Sync now', 'Pair with phone']; F.back = SCR.HOME; F.scr = scr; F.sel = sel; F.hi = sel; return { F }; }
function dCal(pcal, cal, pcs = 0) { const F = dPm('ready', [{ name: 'Stages L', ftms: false }]); F.pm.cpc = true; F.pm.cal = cal; F.pm.calOff = 812; F.pm.name = 'Stages L'; F.pcal = pcal; F.pcs = pcs; return F; }
export const DESIGN = [
  ['1_start_today.png', 'Start: the training of today', [
    ['d-home-today', '1 Start list: Indoor trainer on top, "Today · 4 x 8 min Threshold"', () => dHome(D_TODAY)],
    ['d-home-off', '2 DOWN: Ride (1.14.1: no suggestions)', () => dHome(D_TODAY, { sel: 1 })],
    ['d-today-thr', '4 Indoor trainer: the trainer, the heart rate step (NEXT)', () => { const F = trainer('ready'); setToday(F, D_TODAY); F.rides = [D_RIDE]; L_pl(F.link); F.hr = 138; F.hrAt = NOW; F.scr = SCR.THR; return { F }; }],
    ['d-today', '5 The choice: Today\'s workout first, selected', () => dToday(D_TODAY)],
    ['d-today-row', '6 DOWN: Free ride', () => dToday(D_TODAY, 1)],
    ['d-today-run', '8 A planned run: Today\'s workout / Start', () => dToday({ id: 'r', n: 'Easy run + strides', sp: 'run', min: 45 }, 0, 'run')],
    ['d-today-tscan', '9 Not connected yet: the trainer step, the workout waits', () => ({ F: dTrainer() })],
    ['d-today-trec', '10 The workout starts', () => { const F = ride({ tgt: 120 }); L_pl(F.link); F.link.pw = 121; F.rides = [D_RIDE]; const W = F.wk = newWk(D_RIDE); wkAt(W, 20); Object.assign(F.tr, { t: 20, tgt: 123, step: 5, pwSum: 120 * 20, kj: 2.4, bT0: 0, bSum: 0, bN: 0 }); F.hr = 112; return { F }; }],
  ]],
  ['2_rad_start_sensoren.png', 'Outdoor ride start: power meter, heart rate, ready', [
    ['d-home-ride', '1 Start menu: Ride', () => { const F = mk({ last: 'ride' }); return { F, sum: D_SUM }; }],
    ['d-pm-search', '2 Power meter: searching (START = SKIP)', () => ({ F: dPm('scan', []) })],
    ['d-pm-list', '3 Two found: START connects the row', () => ({ F: dPm('scan') })],
    ['d-pm-skip', '4 Last row: Skip (ride without)', () => { const F = dPm('scan'); F.sel = 2; return { F }; }],
    ['d-pm-conn', '5 Connecting (START = SKIP)', () => ({ F: dPm('conn') })],
    ['d-pm-ready', '6 Remembered meter: Connected, watts, NEXT', () => ({ F: dPm('ready') })],
    ['d-pm-sys', '6b Power meter from the watch\'s sensors (preferred): NEXT', () => { const F = dPm('off', []); F.spw = 214; F.spwAt = NOW; return { F }; }],
    ['d-hr', '7 Heart rate found: NEXT (goes on by itself)', () => { const F = dPm('ready'); F.hr = 96; F.hrAt = NOW; F.hrTo = 'ready'; F.scr = SCR.THR; return { F }; }],
    ['d-hr-none', '8 No heart rate: SKIP', () => { const F = dPm('ready'); F.hr = 0; F.hrTo = 'ready'; F.scr = SCR.THR; return { F }; }],
    ['d-ready', '9 READY as today (5 pages)', () => { const F = mk({ last: 'ride' }); F.sp = 'ride'; F.scr = SCR.READY; setRoutes(F, ROUTES); F.gps = 2; return { F }; }],
    ['d-tscan-skip', '10 Indoor trainer list: new Skip row (D)', () => { const F = trainer('scan'); L_pl(F.link); F.sel = 2; return { F }; }],
    ['d-tscan-search', '11 Indoor trainer searching: new SKIP (D)', () => ({ F: trainer('scan', { empty: true }) })],
    ['d-trec-none', '12 Trainer skipped: ride without ERG (D)', () => { const F = ride({ tgt: 150 }); F.link = newLink(''); F.tnone = true; F.hr = 131; Object.assign(F.tr, { t: 754, pwSum: 0, kj: 0, step: 5 }); return { F }; }],
  ]],
  ['3_rad_seiten.png', 'Outdoor ride pages', [
    ['d-p1', '1 Main: 3 s power, speed, HR, distance', () => ({ F: dRide(0) })],
    ['d-p2', '2 Training: lap power, HR zone bar, lap time, cadence', () => ({ F: dRide(1) })],
    ['d-p2-nohr', '2 Training, no heart rate: the bar waits', () => { const F = dRide(1); F.hr = 0; F.rec.hr = 0; return { F }; }],
    ['d-p3', '3 Terrain: gradient, elevation profile, ascent, distance', () => ({ F: dRide(2) })],
    ['d-p4', '4 Overview: clock, fuel, kcal, batteries', () => ({ F: dRide(3) })],
    ['d-p5', '5 Lap page (the lap running)', () => ({ F: dRide(4) })],
    ['d-lap', '5 Right after a lap (BACK): the finished lap 3 for 5 s', () => ({ F: dLap() })],
    ['d-drink', 'DRINK banner (10 s, BACK closes)', () => { const F = dRide(0); F.rec.drk = F.rec.t + 900; F.fuel = { k: 'drink', until: NOW + FUEL_S }; return { F }; }],
    ['d-eat', 'EAT banner over page 3', () => { const F = dRide(2); F.rec.eak = F.rec.t + 2700; F.fuel = { k: 'eat', until: NOW + FUEL_S }; return { F }; }],
    ['d-route', '6 With a route: the route page last', () => { const F = dRide(0); setRoute(F, routeOf()); F.rec.d = 23456; F.rec.pg = routeIx(F); return { F }; }],
  ]],
  ['7_pause.png', 'Stop, save, discard', [
    ['d-stop-rec', '1 Riding outdoors: START (top right) stops', () => ({ F: dRide(0) })],
    ['d-stop-list', '2 One list: Resume / Save / Discard (BACK = Resume)', () => ({ F: go(dRide(0), ['start']) })],
    ['d-stop-conf', '3 Discard asks once: Keep / Discard (BACK = Keep)', () => ({ F: go(dRide(0), ['start', ['item', 2]]) })],
    ['d-stop-trec', '4 Trainer ride: START stops (BACK does nothing)', () => ({ F: dTRide(0) })],
    ['d-stop-tlist', '5 Trainer: the same list', () => ({ F: go(dTRide(0), ['start']) })],
    ['d-stop-skip', '6 SKIP STEP page stays (UP / DOWN: pages)', () => ({ F: dTRide(2) })],
  ]],
  // 1.13.3: one way to operate, the key screens in a row; sc[3]: what START / BACK / UP-DOWN / a tap do there (js/watchflow.js handle),
  // the sheet drawn in the RIDEFRAME colours (tools/watch-design.cjs, the 4th entry { concept })
  ['8_concept.png', 'One way to operate', [
    ['d-c-home', 'Home', () => dHome(D_TODAY), [['START', 'open'], ['BACK', 'exit'], ['UP / DOWN', 'move'], ['tap', 'open (lit on touch)'], ['swipe', 'left: menu · right: none']]],
    ['d-c-sport', 'Sport pick', () => { const F = mk(); F.cfg = { ...F.cfg, more: [['Walk', 'Walk'], ['Yoga', 'Yoga'], ['StandUpPaddling', 'Stand up paddling'], ['HighIntensityIntervalTraining', 'High intensity interval training']] }; F.scr = SCR.MORE; F.sel = 1; return { F }; }, [['START', 'choose'], ['BACK', 'home'], ['UP / DOWN', 'move'], ['tap', 'choose'], ['swipe', 'right: back']]],
    ['d-c-rec', 'Recording', () => ({ F: dRide(0) }), [['START', 'stop'], ['BACK', 'lap'], ['UP / DOWN', 'pages'], ['tap', 'close banner'], ['swipe', 'any way: page']]],
    ['d-c-pause', 'Pause list', () => ({ F: go(dRide(0), ['start']) }), [['START', 'do row'], ['BACK', 'resume'], ['UP / DOWN', 'move'], ['tap', 'do row'], ['swipe', 'right: resume']]],
    ['d-c-trec', 'Trainer target', () => ({ F: dTRide(0) }), [['START', 'stop'], ['BACK', '(no laps)'], ['UP / DOWN', 'pages · hold: watts'], ['tap', '- / + watts'], ['swipe', 'any way: page']]],
    ['d-c-set', 'Strength set', () => ({ F: onSet('bench', { kg: 80, reps: 8, logged: 2 }) }), [['START', 'kg, reps, log'], ['BACK', 'exercise list'], ['UP / DOWN', '- / + value'], ['tap', 'kg / reps, DONE'], ['swipe', 'left: menu · right: list']]],
  ], { concept: true }],
  // 1.13.5: the history (MENU > History) and the power meter's calibration, in the concept sheet's style, two rows
  ['9_history_calibrate.png', 'History and Calibrate', [
    ['d-h-menu', 'Start list', () => { const F = mk({ last: 'ride' }); F.sel = homeItems(F).indexOf('set'); return { F }; }, [['START', 'open History & settings'], ['BACK', 'exit'], ['UP / DOWN', 'move']]],
    ['d-h-list', 'History', () => dHist(SCR.HIST, 0), [['START', 'open'], ['BACK', 'History & settings'], ['UP / DOWN', 'move']]],
    ['d-h-det', 'Activity', () => dHist(SCR.HDET, 0), [['START', 'list'], ['BACK', 'list'], ['UP / DOWN', 'previous / next']]],
    ['d-h-empty', 'History, empty', () => dHist(SCR.HIST, 0, []), [['BACK', 'History & settings']]],
    ['d-cal-pick', 'Power meter', () => ({ F: dCal('', '', 1) }), [['START', 'calibrate'], ['BACK', 'meters'], ['UP / DOWN', 'NEXT / CALIBRATE']]],
    ['d-cal-ask', 'Crank down', () => ({ F: dCal('ask', '') }), [['START', 'calibrate'], ['BACK', 'cancel']]],
    ['d-cal-run', 'Calibrating', () => ({ F: dCal('cal', 'run') }), [['BACK', 'power meter']]],
    ['d-cal-ok', 'OK', () => ({ F: dCal('cal', 'ok') }), [['START', 'ride on'], ['BACK', 'power meter']]],
    ['d-cal-fail', 'Failed', () => ({ F: dCal('cal', 'fail') }), [['START', 'retry'], ['BACK', 'power meter']]],
  ], { concept: true, cols: 5 }],
];

/* ---- 1.12.2: the Edge screens of the phone's editor (js/edgescreens.js), worst case: [id, caption, () => { F, ids }] ---- */
const E10 = ['power3s', 'speed', 'hr', 'time', 'dist', 'cadence', 'avgPower', 'climb', 'np', 'kcal'];
const eRide = ids => ({ F: oRide(0), ids });
export const EDGE_SCENES = [
  ...E10.map((x, i) => [`edge-${i + 1}`, `Edge, ${i + 1} field${i ? 's' : ''}`, () => eRide(E10.slice(0, i + 1))]),
  ['edge-4-hr', 'Edge, 4 fields with the HR bar', () => eRide(['power3s', 'hrBar', 'speed', 'hr'])],
  ['edge-6-el', 'Edge, 6 fields with the elevation', () => eRide(['power3s', 'speed', 'hr', 'elev', 'dist', 'climb'])],
  ['edge-10-w', 'Edge, 10 fields, the HR bar first', () => eRide(['hrBar', 'power3s', 'speed', 'hr', 'time', 'dist', 'cadence', 'avgPower', 'climb', 'np'])],
  ['edge-fuel', 'Edge, the fuel reminder and the lap', () => eRide(['lapNo', 'fuel', 'lapPower', 'lapTime', 'lapHrMax'])],
  ['edge-map', 'Edge, map: the track', () => { const F = oRide(0); F.rec.trk = TRACK(); return { F, ids: ['map'] }; }],
  ['edge-map-none', 'Edge, map: no GPS yet', () => ({ F: oRide(0), ids: ['map'] })],
  ['edge-map-route', 'Edge, map with a route', () => { const F = oRide(0); setRoute(F, routeOf()); F.rec.d = 23456; return { F, ids: ['map'] }; }],
  ['edge-map-off', 'Edge, map: off route', () => { const F = oRide(0); setRoute(F, routeOf()); F.nav = { along: 23456, off: 1234 }; return { F, ids: ['map'] }; }],
  ['edge-swim', 'Edge, swim fields', () => ({ F: swim(), ids: ['time', 'swDist', 'pace100', 'lengths', 'restT', 'strokeRate'] })],
];
