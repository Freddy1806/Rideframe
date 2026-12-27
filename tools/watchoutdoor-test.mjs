// 1.12. DESIGN STEP (js twin only, garmin/source follows): the training of today on the start menu (setToday, TODAY), the outdoor ride's
// power meter step (PSCAN, a second link of js/watchtrainer.js against the pretend meter of js/watchkickr.js) and heart rate step, its new
// pages (js/watchfields.js RIDE_PAGES: lap power / max heart rate reset on a lap, the lap page for LAP_SECS, gradient and elevation, the
// fuel reminder and its banner), the trainer's SKIP; old configs stay valid; the design scenes have no layout finding.
// Usage: node --test tools/watchoutdoor-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRK_M, TRK_MAX } from '../js/watchflow.js';
import { newFlow, handle, SCR, homeItems, homeSub, tSub, FREE_RIDE, ROUTE_ROW, TRAINING, T_FREE_SUB, listItems, setToday, todayList, recPages, lapPage, lapView, LAP_SECS, FUEL_S, SKIP, spwOn, SPW_S } from '../js/watchflow.js';
import { defaults, validate, compact, fieldText, fuelTxt, isWidget, RIDE_PAGES, MAX_PAGES, MAX_FIELDS, FIELDS, watchKnows } from '../js/watchfields.js';
import { shown, OP_S } from '../js/watchtrainer.js';
import { fakeKickr } from '../js/watchkickr.js';
import { bigRows } from '../js/watchscreens.js';
import { DESIGN } from './watch-scenes.mjs';
import { RUNS, check, render } from './watch-layout.mjs';

let n = 0;
const SETUP = { v: 1, rest: 90, ex: [{ id: 'bench', n: 'Bench press', t: 'w', s: [[80, 8]] }], workouts: [{ id: 'w-push', n: 'Push', it: [['bench', 2, 8, 80, 90]] }] };
const fl = (o = {}) => newFlow(structuredClone(SETUP), { id: () => 'o' + (++n), cfg: compact(defaults()), ...o });
/** the radios: the trainer's actions to K, the power meter's to M, their answers back as 'ble' / 'pble' until nothing is left */
function radio(F, K, M, now) {
  for (let i = 0; i < 100 && (F.link.act.length || F.pm.act.length); i++) {
    for (const a of F.link.act.splice(0)) for (const e of K ? K.handle(a) : []) handle(F, 'ble', now, e);
    for (const a of F.pm.act.splice(0)) for (const e of M ? M.handle(a) : []) handle(F, 'pble', now, e);
  }
}
const ev = (F, K, M, now, ...evs) => { for (const e of evs) { if (Array.isArray(e)) handle(F, e[0], now, e[1]); else handle(F, e, now); radio(F, K, M, now); } return F; };
const TODAY = { id: 'th48', n: '4 x 8 min Threshold', sp: 'trainer', min: 58, s: [[600, 120, 200, 0, 'Warm-up'], [4, [[480, 260, null, 1, 'Threshold'], [240, 130]], 1], [600, 150, 110, 0, 'Cool-down']] };
const SUG = [{ id: 'z2', n: 'Endurance 60 min', sp: 'ride', min: 60, why: 'Fresh legs' }, { id: 'rec', n: 'Recovery 30 min', sp: 'trainer', min: 30, why: 'Hard week' }, { id: 'x', n: 'Third', sp: 'run', min: 20, why: 'x' }];
const pmK = () => fakeKickr({ name: 'Assioma DUO 1A2B', ftms: false, others: [{ name: 'Favero 4C', cps: true, rssi: -80 }, { name: 'KICKR CORE', ftms: true, rssi: -40 }] });

test('1.14.0 today: no row of its own; its sport carries it (sub line) and goes to the top for the day; setToday keeps clean entries; 1.14.1: no suggestions', () => {
  const F = fl({ last: 'ride' }); assert.equal(homeItems(F)[0], 'ride', 'nothing today: the start list as it was'); assert.equal(homeSub(F, 'ride'), null);
  setToday(F, TODAY, SUG); assert.deepEqual(homeItems(F), ['trainer', 'ride', 'run', 'kraft', 'more', 'set'], 'the plan\'s sport (trainer) on top, the rest as before');
  assert.equal(homeSub(F, 'trainer'), 'Today · 4 x 8 min Threshold'); assert.equal(homeSub(F, 'ride'), null, '1.14.1: a suggestion says nothing (the owner: not on the watch for now)');
  assert.ok(!listItems(F).includes('Today') && !listItems(F).includes('Suggested'), 'no Today / Suggested row');
  assert.ok(!('sug' in F), 'the suggestions are not kept'); assert.deepEqual(todayList(F).map(e => e.id), ['th48'], 'only the planned workout');
  setToday(F, null, SUG.slice(1)); assert.equal(homeItems(F)[0], 'ride', 'no plan: the start list as it was (the last used on top), a suggestion (trainer, run) moves nothing'); assert.equal(homeSub(F, 'trainer'), null);
  for (const k of ['trainer', 'ride', 'run', 'kraft', 'more', 'set']) assert.doesNotMatch(String(homeSub(F, k)), /Suggest/, k);
  setToday(F, { id: 'a', n: 'Bad', sp: 'swim', min: 30 }, [{ id: 'b', n: '', sp: 'ride', min: 10 }, { id: 'c', n: 'C', sp: 'run', min: 0 }, 'x']);
  assert.equal(F.today, null, 'unknown sport: left out'); assert.deepEqual(todayList(F), []); assert.equal(homeSub(F, 'ride'), null);
  const R = fl(); setToday(R, { id: 'r', n: 'Easy run', sp: 'run', min: 40 }, []); ev(R, null, null, 1000, 'start'); assert.equal(R.scr, SCR.TODAY, 'Run: its choice');
  assert.deepEqual(listItems(R), ["Today's workout", 'Start']); assert.equal(R.sel, 0, 'today\'s workout selected'); ev(R, null, null, 1000, 'back'); assert.equal(R.scr, SCR.HOME); assert.equal(homeItems(R)[R.sel], 'run', 'BACK: on its row');
  ev(R, null, null, 1000, 'start', 'down', 'start'); assert.equal(R.scr, SCR.READY, 'Start: the run as always'); assert.equal(R.sp, 'run');
});

test('1.14.0 today: the trainer\'s choice has today\'s workout as its first row; 1.14.1: chosen first, then the trainer, the heart rate, the ride with this workout', () => {
  const K = fakeKickr(), F = fl({ trainer: 'KICKR CORE 2 5A1F' }); setToday(F, TODAY, SUG);
  ev(F, K, null, 1000, 'start'); assert.equal(F.scr, SCR.TPICK, 'Indoor trainer (on top today): its choice at once'); assert.equal(shown(F.link), 'off', 'no radio while choosing');
  assert.deepEqual(listItems(F), ["Today's workout", FREE_RIDE, ROUTE_ROW, TRAINING]); assert.equal(F.sel, 0, 'selected'); assert.equal(tSub(F, 0), '58 min · 4 x 8 min Threshold'); assert.equal(tSub(F, 1), T_FREE_SUB);
  ev(F, K, null, 1005, ['item', 3]); assert.equal(F.tlev, 1, 'Training'); ev(F, K, null, 1005, 'back'); assert.equal(F.tlev, 0); assert.equal(F.sel, 3, 'back on Training');
  ev(F, K, null, 1002, ['item', 0]); assert.equal(shown(F.link), 'scan', '1.15.1: looks around first'); ev(F, K, null, 1005, 'tick'); assert.ok(['conn', 'ready'].includes(shown(F.link)), 'today\'s workout chosen: the trainer, the one used last connects by itself');
  handle(F, 'tick', 1005 + OP_S + .5); radio(F, K, null, 1005 + OP_S + .5); assert.equal(shown(F.link), 'ready'); assert.equal(F.scr, SCR.THR, 'no stop on the trainer step: the heart rate');
  ev(F, K, null, 1010, 'back'); assert.equal(F.scr, SCR.TSCAN, 'BACK: the trainer, connected'); ev(F, K, null, 1010, 'back'); assert.equal(shown(F.link), 'scan', 'BACK: cancelled, the list');
  ev(F, K, null, 1010, 'back'); assert.equal(F.scr, SCR.TPICK, 'BACK: the choice'); assert.equal(F.tlev, 0); assert.equal(F.sel, 0, 'today\'s workout focused');
  ev(F, K, null, 1010, ['item', 0], 'start'); assert.equal(shown(F.link), 'ready', 'the trainer from the list'); assert.equal(F.scr, SCR.THR); ev(F, K, null, 1010, 'start'); assert.equal(F.scr, SCR.TREC);
  assert.ok(F.wk, 'the workout runs'); assert.equal(F.tr.tgt, 120, 'its first target (the warm-up ramp from 120 W)');
  // 1.14.1: a suggestion for the trainer only (no plan): not on the watch; the trainer stays in its place, its choice as without one
  const H = fl({ trainer: 'KICKR CORE 2 5A1F' }); setToday(H, null, [SUG[1]]); const K3 = fakeKickr(); assert.equal(homeItems(H)[0], 'run', 'not moved to the top');
  ev(H, K3, null, 1000, ['item', homeItems(H).indexOf('trainer')]); assert.equal(H.scr, SCR.TPICK); assert.deepEqual(listItems(H), [FREE_RIDE, ROUTE_ROW, TRAINING], 'no Suggested workout row');
  ev(H, K3, null, 1000, 'start'); handle(H, 'tick', 1000 + OP_S + .5); radio(H, K3, null, 1000 + OP_S + .5); ev(H, K3, null, 1005, 'start');
  assert.equal(H.scr, SCR.TREC); assert.equal(H.wk, null, 'Free ride: free ERG');
});

test('today: a ride goes to the power meter step, a run to READY, strength to its workout', () => {
  const F = fl(); setToday(F, { id: 'z2', n: 'Endurance 60 min', sp: 'ride', min: 60 }, SUG); ev(F, null, null, 1000, 'start', 'start'); assert.equal(F.scr, SCR.PSCAN); assert.equal(F.sp, 'ride');
  const G = fl(); setToday(G, { id: 'r', n: 'Easy run', sp: 'run', min: 40 }, []); ev(G, null, null, 1000, 'start', 'start'); assert.equal(G.scr, SCR.READY); assert.equal(G.sp, 'run');
  const H = fl(); setToday(H, { id: 'w-push', n: 'Push', sp: 'kraft', min: 45 }, []); ev(H, null, null, 1000, 'start', 'start'); assert.equal(H.scr, SCR.SET); assert.ok(H.plan, 'the saved workout runs');
  const D = fl(); setToday(D, { id: 'r', n: 'Easy run', sp: 'run', min: 40 }, []); ev(D, null, null, 1000, 'start', 'down', 'down'); assert.equal(D.sel, 0, 'UP / DOWN wrap over the two rows');
});

test('power meter step: two around: the one used last on top, chosen by the rider (NEXT), the heart rate step, READY; its power and battery in the ride', () => {
  const M = pmK(), F = fl({ last: 'ride', pm: 'Assioma DUO 1A2B' });
  ev(F, null, M, 990, 'start'); ev(F, null, M, 1000, 'tick'); assert.equal(F.scr, SCR.PSCAN); assert.equal(shown(F.pm), 'scan', '1.15.1: a second one around: nothing by itself'); assert.equal(listItems(F)[0], 'Assioma DUO 1A2B', 'the one used last on top');
  ev(F, null, M, 1000, 'start'); assert.equal(shown(F.pm), 'ready');
  assert.deepEqual(M.sub, { bat: 1, cpm: 1 }, 'battery and Cycling Power notified, nothing written'); assert.deepEqual(M.writes, []);
  handle(F, 'pble', 1000, { k: 'ind', ch: 'bat', v: [64] }); assert.equal(F.pm.batt, 64);
  ev(F, null, M, 1001, 'start'); assert.equal(F.scr, SCR.THR); assert.equal(F.hrTo, 'ready');
  ev(F, null, M, 1001, 'back'); assert.equal(F.scr, SCR.PSCAN, 'BACK: the power meter again'); assert.equal(shown(F.pm), 'ready', 'still connected');
  ev(F, null, M, 1001, 'start', 'start'); assert.equal(F.scr, SCR.READY); assert.equal(F.sp, 'ride');
  ev(F, null, M, 1001, 'back'); assert.equal(F.scr, SCR.PSCAN, 'BACK on READY: the power meter step'); ev(F, null, M, 1001, 'start', 'start', 'start'); assert.equal(F.scr, SCR.REC);
  handle(F, 'pble', 1002, M.data(275, 92)); handle(F, 'sample', 1002, { dt: 1, v: 9, hr: 150, pw: 0, cad: 0, batt: 81, alt: 400 });
  assert.equal(F.rec.pw, 275, 'the power meter\'s power over the sample\'s'); assert.equal(fieldText('pmBatt', F.rec, 1002), '64'); assert.equal(fieldText('batt', F.rec, 1002), '81');
  handle(F, 'start', 1003); handle(F, 'down', 1003); handle(F, 'start', 1003); assert.equal(F.scr, SCR.RSUM, '1.13.2: START, Save'); assert.equal(shown(F.pm), 'off', 'saved: the meter is let go');
});

test('power meter step: the meters found + Skip, SKIP while nothing is found, the name kept', () => {
  const M = pmK(), F = fl({ last: 'ride' }); ev(F, null, M, 1000, 'start');
  assert.deepEqual(listItems(F), ['Assioma DUO 1A2B', 'Favero 4C', SKIP], 'Cycling Power only (no trainer), Skip last');
  ev(F, null, M, 1000, 'up'); assert.equal(F.sel, 2, 'wraps onto Skip'); ev(F, null, M, 1000, 'start'); assert.equal(F.scr, SCR.THR); assert.equal(shown(F.pm), 'off', 'skipped: the scan stops');
  ev(F, null, M, 1000, 'back'); assert.equal(F.scr, SCR.PSCAN); assert.equal(shown(F.pm), 'scan', 'BACK on the heart rate step: searching again');
  ev(F, null, M, 1001, ['item', 1]); assert.equal(F.pm.name, 'Favero 4C'); assert.equal(shown(F.pm), 'conn', 'a row connects'); M.name = 'Favero 4C';
  const G = fl({ last: 'ride' }); ev(G, null, null, 1000, 'start'); assert.deepEqual(listItems(G), [], 'nothing found'); ev(G, null, null, 1000, 'start'); assert.equal(G.scr, SCR.THR, 'START = SKIP');
  ev(G, null, null, 1000, 'start'); assert.equal(G.scr, SCR.READY);
  const H = fl({ last: 'ride' }), M2 = pmK(); ev(H, null, M2, 1000, 'start', 'start'); assert.equal(shown(H.pm), 'ready'); assert.ok(H.out.some(o => o.k === 'pm'), 'out pm: the name is kept'); assert.equal(H.pm.want, 'Assioma DUO 1A2B');
  ev(H, null, M2, 1000, 'back'); assert.equal(shown(H.pm), 'scan', 'BACK on connected: the list, let go'); ev(H, null, M2, 1000, 'back'); assert.equal(H.scr, SCR.HOME); assert.equal(shown(H.pm), 'off');
});

test('1.12.1 power meter from the watch\'s own Sensors menu (spw): preferred, the own link let go, NEXT; gone: the own scan', () => {
  const M = pmK(), F = fl({ last: 'ride', pm: 'Assioma DUO 1A2B' });
  handle(F, 'spw', 999, 231); ev(F, null, M, 1000, 'start'); assert.equal(F.scr, SCR.PSCAN); assert.ok(spwOn(F, 1000)); assert.equal(shown(F.pm), 'off', 'no own scan while the watch has a power');
  assert.ok(!M.scanning); assert.equal(listItems(F).length, 0);
  ev(F, null, M, 1001, 'start'); assert.equal(F.scr, SCR.THR, 'NEXT'); ev(F, null, M, 1001, 'back'); assert.equal(F.scr, SCR.PSCAN); assert.equal(shown(F.pm), 'off', 'BACK: still the watch\'s');
  ev(F, null, M, 1001, 'start', 'start'); assert.equal(F.scr, SCR.READY); ev(F, null, M, 1001, 'start'); assert.equal(F.scr, SCR.REC);
  handle(F, 'sample', 1002, { dt: 1, v: 9, hr: 150, pw: 244, cad: 88 }); assert.equal(F.rec.pw, 244, 'the sample\'s power (the watch records it natively)'); assert.equal(fieldText('pmBatt', F.rec, 1002), '--');
  // the own link connected first, then the watch's power comes: the own one is let go
  const G = fl({ last: 'ride', pm: 'Assioma DUO 1A2B' }), M2 = fakeKickr({ name: 'Assioma DUO 1A2B', ftms: false }); ev(G, null, M2, 997, 'start'); ev(G, null, M2, 1000, 'tick'); assert.equal(shown(G.pm), 'ready');
  handle(G, 'spw', 1001, 200); radio(G, null, M2, 1001); assert.equal(shown(G.pm), 'off'); assert.ok(!M2.paired, 'unpaired');
  // the watch's power gone (null, or no value for SPW_S): the own scan
  handle(G, 'spw', 1002, null); radio(G, null, M2, 1002); ev(G, null, M2, 1005, 'tick'); assert.ok(!spwOn(G, 1002)); assert.equal(shown(G.pm), 'ready', 'scanned again, the one used last connected');
  const H = fl({ last: 'ride' }); handle(H, 'spw', 1000, 150); ev(H, null, null, 1000, 'start'); assert.equal(shown(H.pm), 'off');
  handle(H, 'tick', 1000 + SPW_S + 1); assert.equal(shown(H.pm), 'scan', 'stale: searching');
});

/** a ride on the default pages, recording from t = 2000 */
function riding(o = {}) { const F = fl({ last: 'ride', ...o }); ev(F, null, null, 1000, 'start', 'start', 'start', 'start'); assert.equal(F.scr, SCR.REC); return F; }
const secs = (F, k, x = {}, t0 = 2000) => { for (let i = 0; i < k; i++) handle(F, 'sample', t0 + i, { v: 9, hr: 150, pw: 200, cad: 90, ...x }); return t0 + k; };

test('lap fields: lap power, lap max and average heart rate start again on a lap; the lap page opens for LAP_SECS with the lap just done', () => {
  const F = riding(); assert.deepEqual(recPages(F), RIDE_PAGES); assert.equal(lapPage(F), 4);
  let t = secs(F, 60, { pw: 300, hr: 170 }); t = secs(F, 60, { pw: 100, hr: 120 }, t); const R = F.rec;
  assert.equal(fieldText('lapPower', R, t), '200'); assert.equal(fieldText('lapHrMax', R, t), '170'); assert.equal(fieldText('lapHr', R, t), '145'); assert.equal(fieldText('lapNo', R, t), '1');
  F.rec.pg = 1; F.cues = []; handle(F, 'back', t); assert.equal(R.laps.length, 1, 'BACK = lap'); assert.equal(F.flash, null, 'a lap page: no flash'); assert.equal(R.pg, 4, 'the lap page opens'); assert.deepEqual(F.cues, ['lap']);
  assert.equal(fieldText('lapPower', R, t), '--', 'the new lap: nothing yet'); assert.equal(fieldText('lapHrMax', R, t), '--'); assert.equal(fieldText('lapNo', R, t), '2');
  const V = lapView(R, t); assert.ok(V.done); assert.deepEqual(['lapNo', 'lapPower', 'lapTime', 'lapHrMax', 'lapHr'].map(k => fieldText(k, V, t)), ['1', '200', '2:00', '170', '145'], 'the lap page shows the lap just done');
  t = secs(F, 3, { pw: 400, hr: 180 }, t); assert.equal(fieldText('lapPower', R, t), '400'); assert.equal(fieldText('lapHrMax', R, t), '180');
  handle(F, 'tick', t - 3 + LAP_SECS - .1); assert.equal(R.pg, 4); handle(F, 'tick', t - 3 + LAP_SECS); assert.equal(R.pg, 1, 'after LAP_SECS: the page before'); assert.equal(lapView(R, t + 10), R);
  handle(F, 'back', t + 10); handle(F, 'down', t + 10); handle(F, 'tick', t + 20); assert.equal(R.pg, 0, 'paged on meanwhile: stays where the rider went');
  // an older config without a lap page: the orange lap flash as before
  const G = fl({ last: 'ride', cfg: { ...compact(defaults()), ride: { ...compact(defaults()).ride, p: [['power3s', 'speed', 'hr', 'time']] } } }); ev(G, null, null, 1000, 'start', 'start', 'start', 'start');
  secs(G, 10); handle(G, 'back', 2010); assert.equal(G.flash.k, 'lap'); assert.equal(lapPage(G), -1);
});

test('fuel reminder: drink every 15 min, eat every 45 (both at once), the banner FUEL_S, BACK closes it (no lap); off with 0', () => {
  const F = riding(), R = F.rec; assert.equal(fieldText('fuel', R, 0), 'Drink in 15 min');
  let t = secs(F, 9 * 60); assert.equal(fieldText('fuel', R, t), 'Drink in 6 min'); F.cues = [];
  t = secs(F, 6 * 60, {}, t); assert.deepEqual(F.fuel, { k: 'drink', until: t - 1 + FUEL_S }); assert.deepEqual(F.cues.filter(c => c !== 'lap'), ['fuel'], 'the fuel cue (an auto lap may fall in these 15 min)'); assert.equal(fieldText('fuel', R, t), 'Drink in 15 min');
  const nl = R.laps.length; handle(F, 'back', t); assert.equal(F.fuel, null, 'BACK closes the banner'); assert.equal(R.laps.length, nl, 'and takes no lap');
  t = secs(F, 9 * 60, {}, t); assert.equal(fieldText('fuel', R, t), 'Drink in 6 min'); t = secs(F, 6 * 60, {}, t); assert.equal(F.fuel.k, 'drink');
  handle(F, 'tick', t - 1 + FUEL_S); assert.equal(F.fuel, null, 'gone after FUEL_S');
  t = secs(F, 14 * 60, {}, t); assert.equal(fieldText('fuel', R, t), 'Eat in 1 min', 'both due at 45 min: eat'); t = secs(F, 60, {}, t); assert.equal(F.fuel.k, 'both');
  t = secs(F, 20, { v: .2 }, t); assert.equal(R.t, 2700, 'auto pause: the reminder waits with the ride time');
  assert.equal(fuelTxt({ t: 0, drI: 0, eaI: 2700, eak: 2700 }), 'Eat in 45 min'); assert.equal(fuelTxt({ t: 0, drI: 0, eaI: 0 }), '--');
  const off = defaults(); off.sports.ride.drink = 0; off.sports.ride.eat = 0; const G = riding({ cfg: compact(off) }); secs(G, 3000); assert.equal(G.fuel, null); assert.equal(fieldText('fuel', G.rec, 0), '--');
  const old = compact(defaults()); delete old.ride.dr; delete old.ride.ea; const H = riding({ cfg: old }); assert.equal(H.rec.drI, 900, 'a cached config without them: 15 / 45 min'); assert.equal(H.rec.eaI, 2700);
});

test('terrain: the elevation profile (a point every 50 m, halved when full) and the gradient over the last 100 m', () => {
  const F = riding(), R = F.rec; assert.equal(fieldText('grade', R, 0), '--'); let t = 2000;
  for (let i = 0; i < 30; i++) { handle(F, 'sample', t++, { v: 10, hr: 150, pw: 200, alt: 100 + i * .5 }); } // 10 m a second, 5 % up
  assert.equal(fieldText('grade', R, t), '5.0'); assert.equal(fieldText('elev', R, t), '115'); assert.equal(R.el.length, 6, 'a point each 50 m');
  for (let i = 0; i < 700; i++) handle(F, 'sample', t++, { v: 10, hr: 150, pw: 200, alt: 115 - i * .3 });
  assert.equal(fieldText('grade', R, t), '-3.0'); assert.ok(R.el.length <= 64 && R.el.length > 32, 'at most 64 points'); assert.ok(R.elDm >= 100, 'the step doubled');
});

test('trainer: SKIP on its list (a ride without a trainer): the heart rate step, a ride without ERG (1.14.1: the choice came first)', () => {
  const K = fakeKickr(), F = fl(); ev(F, K, null, 1000, ['item', homeItems(F).indexOf('trainer')], ['item', 0]); assert.equal(F.scr, SCR.TSCAN); assert.deepEqual(listItems(F), ['KICKR CORE 2 5A1F', SKIP]);
  ev(F, K, null, 1000, ['item', 1]); assert.equal(F.scr, SCR.THR); assert.ok(F.tnone); assert.ok(!K.scanning, 'the scan stops');
  ev(F, K, null, 1000, 'start'); assert.equal(F.scr, SCR.TREC, 'Free ride without a trainer'); assert.equal(shown(F.link), 'off'); assert.deepEqual(K.writes, [], 'nothing sent');
  const G = fl(); ev(G, null, null, 1000, ['item', homeItems(G).indexOf('trainer')], ['item', 0]); assert.deepEqual(listItems(G), []); ev(G, null, null, 1000, 'start'); assert.equal(G.scr, SCR.THR, 'nothing found: START = SKIP');
  ev(G, null, null, 1000, 'back'); assert.equal(G.scr, SCR.TSCAN); assert.equal(shown(G.link), 'scan', 'BACK: searching again'); assert.ok(!G.tnone);
});

test('config: the new fields and widgets (1.12.2: 8 screens, 6 fields round / 10 on an Edge), one graphic a screen, never on top; an older config is migrated', () => {
  assert.equal(MAX_PAGES, 8); assert.equal(MAX_FIELDS, 6); assert.ok(isWidget('hrBar') && isWidget('elev') && isWidget('map') && !isWidget('grade')); assert.ok(FIELDS.ride.hrBar.w && !FIELDS.ride.grade.w);
  for (const k of ['lapPower', 'lapTime', 'lapDist', 'lapHrMax', 'lapHr', 'grade', 'batt', 'pmBatt', 'fuel', 'hrBar', 'elev', 'map']) assert.ok(FIELDS.ride[k], k);
  assert.deepEqual(validate(defaults()).cfg, defaults());
  const old = { v: 1, sports: { run: { pages: [{ fields: ['pace', 'dist', 'time', 'hr'] }], map: true, segWarn: true, autoLap: true, autoPause: false, vibrate: true },
    ride: { pages: [{ fields: ['power3s', 'speed', 'hr', 'time'] }, { fields: ['hrBar', 'climb', 'avgPower', 'cadence'] }], map: false, segWarn: true, autoLap: true, autoPause: true, vibrate: true },
    other: { pages: [{ fields: ['hr', 'time', 'clock', 'kcal'] }] } }, more: ['Walk'], workouts: [], trainer: { pages: ['wk', 'body', 'stats'] } };
  const v = validate(old); assert.ok(v.cfg, v.error); assert.equal(v.cfg.v, 2);
  assert.deepEqual(v.cfg.sports.run.scr, [{ lay: 4, f: ['pace', 'dist', 'time', 'hr'] }, { lay: 1, f: ['map'] }], 'the route page switch: the map screen');
  assert.deepEqual(v.cfg.sports.ride.scr.map(x => x.f), [['power3s', 'speed', 'hr', 'time'], ['climb', 'hrBar', 'avgPower', 'cadence']], 'a graphic on top moved down one');
  assert.deepEqual(v.cfg.sports.swim, defaults().sports.swim); assert.deepEqual(validate(v.cfg).cfg, v.cfg, 'migrated once, the same from then on');
  assert.deepEqual([compact(old).ride.dr, compact(old).ride.ea], [15, 45]); assert.deepEqual(compact(old).ride.p, [['power3s', 'speed', 'hr', 'time'], ['climb', 'hrBar', 'avgPower', 'cadence']]);
  assert.deepEqual(compact(old).run, compact(validate(old).cfg).run); assert.equal(compact(old).run.map, 1);
  const ride = (p, x = {}) => { const c = defaults(); c.sports.ride = { ...c.sports.ride, scr: p.map(f => ({ lay: f.length, f })), ...x }; return validate(c).error || ''; };
  assert.match(ride([['hrBar', 'elev']]), /one graphic/); assert.match(ride([['hrBar', 'power3s', 'speed', 'hr', 'dist']]), /top field/); assert.equal(ride([['power3s', 'hrBar']]), ''); assert.equal(ride([['elev']]), '', 'a graphic alone');
  assert.match(ride([['grade']], { drink: 121 }), /drink: 0 to 120/); assert.match(ride([['grade']], { eat: 2.5 }), /eat/); assert.match(ride([['grade']], { lunch: 1 }), /unknown key "lunch"/);
  assert.equal(ride([['grade']], { rect: [{ lay: 10, f: ['hrBar', 'power3s', 'speed', 'hr', 'time', 'dist', 'cadence', 'avgPower', 'climb', 'np'] }] }), '', 'an Edge: a graphic on top, 10 fields');
  const run = defaults(); run.sports.run.scr = [{ lay: 1, f: ['grade'] }]; assert.match(validate(run).error, /not a run field/); const o2 = defaults(); o2.sports.other.drink = 5; assert.match(validate(o2).error, /unknown key "drink"/);
  assert.deepEqual(bigRows(RIDE_PAGES[0].slice(1)), [['power3s'], ['speed'], ['hr', 'dist']]); assert.deepEqual(bigRows(RIDE_PAGES[1]), [['lapPower'], ['hrBar'], ['lapTime', 'cadence']]);
  assert.deepEqual(bigRows(RIDE_PAGES[3].slice(1)), [['fuel'], ['kcal'], ['batt', 'pmBatt']]);
  // 1.12.2: which watch knows the new screens (GET /api/watch/config?v=)
  for (const [ver, k] of [[null, false], ['', false], ['1.12.1', false], ['1.12.9', false], ['27.11.7', false], ['23.11.8', false], ['1.13', true], ['1.13.0', true], ['1.13.1', true], ['1.13.10', true], ['1.14.2', true], ['2.0.0', true], ['1.13.0-beta', false]]) assert.equal(watchKnows(ver), k, String(ver));
  // the swim fields
  const R = { t: 1960, d: 1500, lens: 60, strk: 28, restS: 25 }; assert.deepEqual(['lengths', 'swDist', 'pace100', 'strokeRate', 'restT'].map(k => fieldText(k, R, 0)), ['60', '1,500', '2:11', '28', '0:25']);
  assert.equal(fieldText('restT', { ...R, restS: -1 }, 0), '--');
});

test('the design scenes (plausible numbers, the pictures) have no layout finding on any watch', () => {
  const out = [], all = DESIGN.flatMap(g => g[2]); assert.ok(all.length >= 20);
  for (const sc of all) for (const [dev, k] of RUNS) for (const f of check(render(sc, dev, k))) out.push(`${sc[0]} ${dev}@${k}: ${f.kind}: ${f.msg}`);
  assert.deepEqual(out, []);
});

test('1.12.1 the owner\'s review: heart rate and distance in one size on the main page; a street cut after a whole word has no dot', () => {
  const sc = n => DESIGN.flatMap(g => g[2]).find(x => x[0] === n);
  for (const [dev, k] of RUNS) {
    const t = render(sc('d-p1'), dev, k).texts, hr = t.find(x => x.t === '152'), d = t.find(x => x.t === '38.42');
    assert.ok(hr && d, `${dev}@${k}: both drawn`); assert.equal(hr.font, d.font, `${dev}@${k}: the same font`);
  }
  const r = render(sc('d-route'), 'fenix8solar47mm', 1).texts.map(x => x.t); assert.ok(!r.some(x => /Harbour Road\.$/.test(x)), r.join(' / '));
});

test('1.12.2 the map screen\'s track: a point every 25 m from the samples\' x / y, thinned to at most 120 (the step doubles), the last point kept', () => {
  const F = riding(); let t = 2000;
  for (let i = 0; i < 10; i++) handle(F, 'sample', t++, { v: 9, hr: 150, x: i * 9, y: 0 });
  assert.deepEqual(F.rec.trk.map(p => p[0]), [0, 27, 54, 81], 'every 25 m (9 m a second)'); assert.equal(F.rec.trDm, TRK_M);
  for (let i = 10; i < 2000; i++) handle(F, 'sample', t++, { v: 9, hr: 150, x: i * 9, y: Math.round(i / 3) });
  assert.ok(F.rec.trk.length <= TRK_MAX && F.rec.trk.length > TRK_MAX / 3, String(F.rec.trk.length)); assert.ok(F.rec.trDm > TRK_M);
  const G = riding(); secs(G, 30); assert.deepEqual(G.rec.trk, [], 'no position (indoors, no GPS): no track');
});

test('1.13.0 Monkey C port of block 2: the default config, the fields, the track, the ?v= request and the new screens are in garmin/source', async () => {
  const { readFileSync } = await import('node:fs');
  const rd = f => readFileSync(new URL('../garmin/' + f, import.meta.url), 'utf8');
  const fld = rd('source/Fields.mc'), fmc = rd('source/Flow.mc'), api = rd('source/Api.mc'), dmc = rd('source/Draw.mc'), rec = rd('source/Recorder.mc'), sm = rd('tests/ZzSmokeTest.mc');
  const { NEXT_VER, VERSION } = await import('../js/watchflow.js'); const { watchKnows: wk } = await import('../js/watchfields.js');
  assert.ok(wk(VERSION) && wk(NEXT_VER), 'the watch (1.13.1) is at least the version the twin draws for: it gets the new config form (version comparison, not equality)');
  // Fields.defaultCfg() = compact(defaults(), null, NEXT_VER): its dictionary literal read as JSON
  const lit = fld.slice(fld.indexOf('function defaultCfg()')).match(/return (\{[\s\S]*?\}) as Dictionary;/)[1]
    .replace(/\/\/[^\n]*/g, '').replace(/=>/g, ':').replace(/\bFUEL_DR\b/g, '15').replace(/\bFUEL_EA\b/g, '45').replace(/\bPOOL_DEF\b/g, '25');
  const mc = JSON.parse(lit), js = compact(defaults(), null, NEXT_VER);
  assert.deepEqual(mc, js, 'Fields.mc defaultCfg = compact(defaults(), null, NEXT_VER)');
  // the field ids per sport (Fields.ids) = FIELDS
  for (const sp of ['run', 'ride', 'swim', 'other']) {
    const m = sp === 'other' ? fld.match(/\n\s*return (\["hr", "hrZone"[^\]]*\]) as Array<String>;/) : fld.match(new RegExp(`sp\\.equals\\("${sp}"\\)\\) \\{\\s*return (\\[[^\\]]*\\]) as Array<String>`));
    assert.ok(m, sp); assert.deepEqual(JSON.parse(m[1]), Object.keys(FIELDS[sp]), `Fields.ids("${sp}")`);
  }
  for (const k of ['lengths', 'swDist', 'pace100', 'strokeRate', 'restT', 'map']) assert.ok(fld.includes(`id.equals("${k}")) { return "${FIELDS.swim[k] ? FIELDS.swim[k].l : FIELDS.ride[k].l}"; }`), `label ${k}`);
  assert.ok(fld.includes('id.equals("hrBar") || id.equals("elev") || id.equals("map")'), 'isWidget: map');
  // the track: the same constants, sent with the samples
  assert.ok(fmc.includes(`const TRK_M = ${TRK_M}.0;`) && fmc.includes(`const TRK_MAX = ${TRK_MAX};`), 'TRK_M / TRK_MAX');
  assert.ok(fmc.includes('trackPt(R, a["x"], a["y"])') && rec.includes('a["x"] = pj.x(lon); a["y"] = pj.y(lat);'), 'the samples carry x / y');
  assert.ok(api.includes('"/api/watch/config?v=" + RF_VERSION'), 'the config asked for with ?v=');
  for (const f of ['gridPage', 'widgetPage', 'niceM', 'mTxt', 'trackIn', 'northMark', 'scaleBar', 'trackPage']) assert.ok(dmc.includes(`function ${f}(`), `Draw.mc ${f}`);
  for (const t of ['smokeWalkMap', 'smokeTrack', 'smokeCfgOld', 'swimFields']) assert.ok(sm.includes(`function ${t}(logger as Logger)`), t);
});
