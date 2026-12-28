// The watch's indoor trainer (23.11.): js/watchtrainer.js (the link and the ride, = garmin/source/Trainer.mc) driven through js/watchflow.js
// against the pretend KICKR of js/watchkickr.js: scan -> connect -> subscribe -> request control -> start -> target; + / - steps and limits;
// latest wins (a burst = at most one write in flight, the newest value next); refused control (another app) -> state + retry; lost -> reconnect
// -> target sent again; pause / resume; finish -> summary and the upload body with the series.
// Usage: node --test tools/watchtrainer-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { newFlow, handle, SCR, homeItems, listItems, nickOf, PAUSE_ROWS, PAUSE_CONF, wkRk, RK_WORK, RK_LAST, PRE_LONG, PRE_MIN } from '../js/watchflow.js';
import { newLink, scan, choose, SEE_S, bleEv, linkTick, setTarget, shown, live, ibd, cpm, newRide, rideSec, rideSum, rideBody, nextTarget, nextStep, W_PAUSE, W_MIN, W_MAX, SER_MAX, CTL_S, REPAIR_S, CONN_S, OP_S } from '../js/watchtrainer.js';
import { fakeKickr } from '../js/watchkickr.js';

let n = 0;
const fl = (o = {}) => newFlow(null, { id: () => 'tr' + (++n), ...o });
/** the radio: every action of the link goes to the pretend trainer, its answers come back as 'ble' events, until nothing is left */
const radio = (F, K, now) => { for (let i = 0; i < 100 && F.link.act.length; i++) for (const a of F.link.act.splice(0)) for (const e of K.handle(a)) handle(F, 'ble', now, e); };
const ev = (F, K, now, ...evs) => { for (const e of evs) { if (Array.isArray(e)) handle(F, e[0], now, e[1]); else handle(F, e, now); radio(F, K, now); } };
/** 1.14.0: the watt page's buttons (js/watchflow.js WQ_ITEM + quadrant) and the page itself */
const M5 = ['item', 4], P5 = ['item', 5], M1 = ['item', 6], P1 = ['item', 7];
const wp = F => { F.tr.pg = tPages(F).indexOf('watts'); assert.equal(tPage(F), 'watts'); };
const tgtWrites = K => K.writes.filter(w => w[0] === 'fcp' && w[1] === 0x05).map(w => w[2] + (w[3] << 8));
/** HOME -> Indoor trainer -> the list -> START: connected; then START, START (27.11.: the choice, Free ride on top): riding at the start target */
/** 1.14.1 (the owner: choose first, connect second): the trainer from the start list: the choice first (TPICK, no radio yet), o.pick
 *  chooses (default: Free ride), then the trainer step (find), the heart rate step (THR: there by itself once the trainer is ready),
 *  START = the ride. o.ride false: on TPICK, nothing chosen; o.go false: after the trainer step (THR, or TSCAN when it is not ready) */
function ride(o = {}, K = fakeKickr(o.k)) {
  const F = fl(o.f); ev(F, K, 1000, ['item', homeItems(F).indexOf('trainer')]); assert.equal(F.scr, SCR.TPICK, '1.14.1: the choice first');
  if (o.ride === false) return [F, K];
  if (o.pick) o.pick(F, K); else ev(F, K, 1000, ['item', listItems(F).indexOf(FREE_RIDE)]);
  find(F, K);
  if (o.go !== false) ev(F, K, 1005, 'start'); // the heart rate step skipped: the ride
  return [F, K];
}
/** TSCAN: START connects the first trainer found (the one used last connects by itself), OP_S later it is ready */
function find(F, K, t = 1000) { assert.equal(F.scr, SCR.TSCAN); if (shown(F.link) === 'scan') ev(F, K, t, 'start'); handle(F, 'tick', t + OP_S + .5); radio(F, K, t + OP_S + .5); }

test('1.14.1 the choice first (no radio), then scan list -> connect -> subscribe, request control, start -> the heart rate step -> the target goes out', () => {
  const K = fakeKickr({ others: [{ name: 'Assioma DUO', cps: true, rssi: -40 }, { name: '', cps: true, rssi: -30 }, { name: 'HRM-Pro', rssi: -50 }] });
  const F = fl(); assert.ok(homeItems(F).includes('trainer'));
  ev(F, K, 1000, ['item', homeItems(F).indexOf('trainer')]); assert.equal(F.scr, SCR.TPICK, 'Indoor trainer: the choice at once'); assert.equal(shown(F.link), 'off', 'no radio while choosing'); assert.ok(!K.scanning);
  assert.equal(listItems(F)[0], 'Free ride (ERG)'); assert.equal(F.sel, 0);
  ev(F, K, 1000, 'start'); assert.equal(F.scr, SCR.TSCAN, 'Free ride chosen: the trainer'); assert.equal(F.tw, 0, 'the choice kept'); assert.equal(shown(F.link), 'scan'); assert.ok(K.scanning);
  assert.deepEqual(listItems(F), ['KICKR CORE 2 5A1F', 'Assioma DUO', 'Skip'], 'FTMS first, Cycling Power with a name next; nameless and non-trainers left out; 1.12.: Skip last');
  ev(F, K, 1001, 'down', 'up', 'start'); assert.ok(!K.scanning, 'the scan stops for the connect');
  assert.deepEqual(K.sub, { ibd: 1, fcp: 2, cpm: 1 }, 'Indoor Bike Data notified, the control point indicated, 27.11.3: Cycling Power too (the crank cadence)');
  assert.deepEqual(K.writes, [['fcp', 0x00], ['fcp', 0x07]], 'request control, then start, one at a time');
  assert.equal(shown(F.link), 'ready', 'the 0x80 0x00 0x01 answer = control'); assert.ok(F.out.some(o => o.k === 'trainer'), 'the trainer is remembered');
  assert.equal(F.link.want, 'KICKR CORE 2 5A1F');
  assert.equal(F.scr, SCR.THR, '1.14.1: ready: the heart rate step by itself');
  ev(F, K, 1003, 'start'); assert.equal(F.scr, SCR.TREC); assert.equal(F.wk, null, 'a free ride'); assert.equal(F.tr.tgt, 100, 'default 100 W'); assert.deepEqual(tgtWrites(K), [100]); assert.equal(K.tgt, 100);
  assert.equal(F.last, 'trainer');
});
test('the trainer used last connects by itself; a cancel goes back to the list without connecting again', () => {
  const K = fakeKickr(), F = fl({ trainer: 'KICKR CORE 2 5A1F', tgt: 185 });
  ev(F, K, 1000, ['item', homeItems(F).indexOf('trainer')]); assert.equal(F.scr, SCR.TPICK); assert.ok(!K.scanning, '1.14.1: no radio while choosing');
  ev(F, K, 997, 'start'); assert.equal(shown(F.link), 'scan', '1.15.1: looks around first'); assert.deepEqual(listItems(F), ['KICKR CORE 2 5A1F', 'Skip']);
  ev(F, K, 999, 'tick'); assert.equal(shown(F.link), 'scan'); ev(F, K, 1000, 'tick'); assert.equal(shown(F.link), 'ready', 'the only one around: connected'); assert.equal(F.scr, SCR.THR, '1.14.1: no stop on the trainer step');
  ev(F, K, 1001, 'back'); assert.equal(F.scr, SCR.TSCAN, 'BACK: the trainer, connected'); assert.equal(shown(F.link), 'ready'); handle(F, 'tick', 1002); assert.equal(F.scr, SCR.TSCAN, 'it does not go on again by itself');
  ev(F, K, 1002, 'back'); assert.equal(shown(F.link), 'scan'); assert.ok(!K.paired, 'let go'); ev(F, K, 1002, 'tick');
  assert.deepEqual(listItems(F), ['KICKR CORE 2 5A1F', 'Skip'], 'listed, not connected'); assert.equal(F.tw, 0, 'the choice stays');
  ev(F, K, 1006, 'tick'); assert.equal(shown(F.link), 'scan', 'BACK: the rider chooses, however long it is alone');
  ev(F, K, 1006, 'start'); assert.equal(F.scr, SCR.THR, 'chosen from the list: on by itself once ready'); ev(F, K, 1006, 'start'); assert.equal(F.tr.tgt, 185, 'the last target');
  const G = fl(); ev(G, K, 1000, ['item', homeItems(G).indexOf('trainer')], ['item', 0]); assert.equal(G.scr, SCR.TSCAN);
  ev(G, K, 1000, 'back'); assert.equal(G.scr, SCR.TPICK, 'BACK on the list: the choice again'); assert.equal(G.sel, 0, 'Free ride focused'); assert.ok(!K.scanning, 'scan off');
  ev(G, K, 1000, 'back'); assert.equal(G.scr, SCR.HOME, 'BACK on the choice: the start list'); assert.equal(homeItems(G)[G.sel], 'trainer');
});
test('1.14.0 the watt page: -5 / +5 / -1 / +1 exactly (no grid), the target page has no buttons; held UP / DOWN = one 5 W step (felt) on any page; limits 30..1000', () => {
  const [F, K] = ride(); const R = F.tr; F.cues = [];
  ev(F, K, 1010, 'upHold'); assert.equal(R.tgt, 105); assert.deepEqual(F.cues, ['tick'], 'held: felt');
  ev(F, K, 1010, P5, M5, ['item', 0], ['item', 1], ['item', 2]); assert.equal(R.tgt, 105, 'the target page: no buttons, no zones'); assert.equal(R.step, 5, 'no step size by touch');
  wp(F); F.cues = []; ev(F, K, 1010, M5); assert.equal(R.tgt, 100, 'top left: -5'); assert.deepEqual(F.cues, ['tick'], 'a press is felt');
  ev(F, K, 1010, P1, P1); assert.equal(R.tgt, 102, 'bottom right: +1'); ev(F, K, 1010, P5); assert.equal(R.tgt, 107, 'top right: +5 exactly, off the 5 grid'); assert.equal(K.tgt, 107, 'sent');
  ev(F, K, 1010, M1); assert.equal(R.tgt, 106, 'bottom left: -1'); assert.equal(R.wq, 2, 'the button pressed (orange this second)'); assert.equal(R.wqT, 1010);
  ev(F, K, 1010, 'downHold'); assert.equal(R.tgt, 105, 'held DOWN: onto the 5 grid'); ev(F, K, 1010, ['item', 1], ['item', 2]); assert.equal(R.tgt, 105, 'the old zones are gone');
  for (let i = 0; i < 30; i++) ev(F, K, 1010, M5); assert.equal(R.tgt, W_MIN); assert.equal(K.tgt, 30); ev(F, K, 1010, M1); assert.equal(R.tgt, W_MIN, '-1 at the floor: stays');
  for (let i = 0; i < 200; i++) ev(F, K, 1010, P5); assert.equal(R.tgt, W_MAX); assert.equal(K.tgt, 1000); ev(F, K, 1010, P1); assert.equal(R.tgt, W_MAX, '+1 at the top: stays');
  assert.equal(nextTarget({ tgt: 103, step: 5 }, 1, false), 105); assert.equal(nextTarget({ tgt: 1000, step: 25 }, 1, true), 1000); assert.equal(nextStep(25), 5);
  assert.equal(F.tTgt, 1000, 'kept as the next start target'); assert.equal(F.scr, SCR.TREC);
});
test('latest wins: a burst of presses = one write in flight, then only the newest value', () => {
  const [F, K] = ride(); wp(F); K.hold = true; const before = tgtWrites(K).length;
  for (let i = 0; i < 12; i++) { ev(F, K, 1010, P5); assert.ok(F.link.op && F.link.op.k === 'tgt'); }
  assert.equal(tgtWrites(K).length - before, 1, 'one write while the trainer has not answered'); assert.equal(tgtWrites(K).at(-1), 105);
  for (const e of K.release()) handle(F, 'ble', 1011, e); radio(F, K, 1011);
  assert.deepEqual(tgtWrites(K).slice(before), [105, 160], 'then the newest, nothing in between'); assert.equal(K.tgt, 160); assert.equal(F.link.sent, 160);
  // a write that never gets an answer: free again after the timeout, the newest goes out
  K.hold = true; ev(F, K, 1020, P5); K.pend = []; K.hold = false; ev(F, K, 1020, P5, P5); assert.equal(tgtWrites(K).at(-1), 165);
  handle(F, 'tick', 1020 + OP_S + 1); assert.equal(shown(F.link), 'refused', 'no answer to a target = not taken'); assert.equal(F.link.sent, -1);
  handle(F, 'tick', 1020 + OP_S + 1 + CTL_S); radio(F, K, 1030); handle(F, 'tick', 1031); radio(F, K, 1031);
  assert.equal(shown(F.link), 'ready'); assert.equal(K.tgt, 175, 'control again, then the newest target');
});
test('refused control (another app controls it): the state, ride anyway, retried every 5 s, then the target', () => {
  const [F, K] = ride({ k: { refuse: true }, go: false });
  assert.equal(shown(F.link), 'refused'); assert.equal(F.scr, SCR.TSCAN, 'refused: no going on by itself'); assert.deepEqual(K.writes, [['fcp', 0], ['fcp', 7]], 'no target');
  const w0 = K.writes.length; handle(F, 'tick', 1004); radio(F, K, 1004); assert.equal(K.writes.length, w0, 'not before 5 s');
  handle(F, 'tick', 1005.5); radio(F, K, 1005.5); assert.deepEqual(K.writes.slice(w0), [['fcp', 0], ['fcp', 7]], 'asks for control again'); assert.equal(shown(F.link), 'refused');
  ev(F, K, 1006, 'start', 'start'); assert.equal(F.scr, SCR.TREC, 'riding anyway (the power is still recorded): START, the heart rate step, START'); assert.deepEqual(tgtWrites(K), [], 'no target without control');
  K.refuse = false; handle(F, 'tick', 1018); radio(F, K, 1018); assert.equal(shown(F.link), 'ready'); assert.equal(K.tgt, 100, 'the target once control is back');
  // refused mid-ride: the answer to a target is 0x05
  wp(F); K.refuse = true; ev(F, K, 1020, P5); assert.equal(shown(F.link), 'refused'); K.refuse = false; handle(F, 'tick', 1020 + CTL_S); radio(F, K, 1026); handle(F, 'tick', 1027); radio(F, K, 1027);
  assert.equal(K.tgt, 105);
});
test('lost mid-ride: "lost, reconnecting", the system reconnects or the watch pairs again, the target is sent again', () => {
  const [F, K] = ride(); wp(F); ev(F, K, 1010, P5, P5); assert.equal(K.tgt, 110);
  K.tgt = 0; handle(F, 'ble', 1011, { k: 'drop' }); assert.equal(shown(F.link), 'lost'); assert.equal(F.scr, SCR.TREC, 'the ride goes on');
  ev(F, K, 1012, P5); assert.equal(F.tr.tgt, 115, 'the target can still change');
  handle(F, 'ble', 1013, { k: 'conn', ftms: true }); radio(F, K, 1013); handle(F, 'tick', 1013 + OP_S + .5); radio(F, K, 1017);
  assert.equal(shown(F.link), 'ready'); assert.equal(K.tgt, 115, 'sent again after the reconnect');
  // gone for longer: every 15 s the pairing is dropped and the trainer searched again, for as long as the ride lasts
  K.on = false; K.tgt = 0; handle(F, 'ble', 1020, { k: 'drop' }); for (let t = 1021; t < 1100; t++) { handle(F, 'tick', t); radio(F, K, t); }
  assert.equal(shown(F.link), 'lost'); assert.ok(K.scanning, 'still searching after more than a minute');
  K.on = true; handle(F, 'tick', 1100 + REPAIR_S); radio(F, K, 1115); handle(F, 'tick', 1115 + OP_S + .5); radio(F, K, 1119);
  assert.equal(shown(F.link), 'ready'); assert.equal(K.tgt, 115);
  assert.ok(CONN_S < REPAIR_S);
});
test('1.13.2 pause: START opens the pause list, the clock stops, the trainer goes to 30 W; Resume sends the target again', () => {
  const [F, K] = ride(); for (let t = 1006; t <= 1015; t++) handle(F, 'tick', t); assert.equal(F.tr.t, 10);
  ev(F, K, 1015.5, 'start'); assert.equal(F.scr, SCR.PAUSE); assert.deepEqual(listItems(F), PAUSE_ROWS); assert.equal(F.tr.st, 'pause'); assert.equal(K.tgt, W_PAUSE); assert.deepEqual(F.cues.slice(-1), ['stop']);
  ev(F, K, 1016, 'upHold', 'upHold'); assert.equal(F.tr.tgt, 100, 'held UP on the pause list moves the rows, not the watts'); assert.equal(F.scr, SCR.PAUSE);
  for (let t = 1016; t <= 1030; t++) handle(F, 'tick', t); assert.equal(F.tr.t, 10, 'no seconds while paused');
  ev(F, K, 1030.5, ['item', 0]); assert.equal(F.scr, SCR.TREC, 'Resume'); assert.equal(F.tr.st, 'run'); assert.equal(K.tgt, 100); for (let t = 1031; t <= 1035; t++) handle(F, 'tick', t); assert.equal(F.tr.t, 15);
  ev(F, K, 1036, 'start', 'back'); assert.equal(F.scr, SCR.TREC, 'BACK on the pause list = Resume'); assert.equal(F.tr.st, 'run'); assert.equal(K.tgt, 100);
});
test('1.13.2 the ride has no menu: BACK and MENU change nothing, swipes left / right page (1.13.6); Discard asks once (Keep / Discard)', () => {
  const [F, K] = ride(); ev(F, K, 1010, 'swipeUp'); assert.equal(F.tr.pg, 1); ev(F, K, 1010, 'tap'); assert.equal(F.tr.pg, 1, '1.13.6: a tap on another page: nothing');
  ev(F, K, 1010, 'swipeLeft'); assert.equal(F.tr.pg, 2, 'left: the next page'); ev(F, K, 1010, 'swipeRight', 'swipeRight'); assert.equal(F.tr.pg % 3, 0, 'right: the page before');
  for (const e of ['back', 'menu', 'swipeLeft', 'swipeRight', 'back']) { ev(F, K, 1010, e); assert.equal(F.scr, SCR.TREC, e); assert.equal(F.tr.st, 'run', e); assert.equal(K.tgt, 100, e); }
  ev(F, K, 1015, 'start', 'up', 'start'); assert.deepEqual(listItems(F), PAUSE_CONF, 'Discard: Keep / Discard'); assert.equal(F.sel, 0, 'Keep selected');
  ev(F, K, 1015, 'back'); assert.equal(F.scr, SCR.PAUSE); assert.deepEqual(listItems(F), PAUSE_ROWS, 'BACK: Keep'); assert.ok(F.tr);
  ev(F, K, 1015, ['item', 2], ['item', 1]); assert.equal(F.scr, SCR.HOME, 'discarded'); assert.equal(F.tr, null);
  assert.ok(!F.out.some(o => o.k === 'saveAct')); assert.ok(!K.paired, 'the trainer is let go');
});
test('finish: summary (time, avg / max power, NP, cadence, heart rate, kJ) and the upload body with the series', () => {
  const [F, K] = ride();
  for (let i = 1; i <= 120; i++) { const t = 1005 + i; handle(F, 'ble', t - .5, K.data(i <= 60 ? 200 : 250, 90)); handle(F, 'hr', t - .4, i <= 60 ? 130 : 150); handle(F, 'tick', t); }
  assert.equal(F.tr.t, 120); ev(F, K, 1126, 'start', ['item', 1]);
  assert.equal(F.scr, SCR.TSUM); const s = F.tsum;
  assert.deepEqual([s.t, s.avgPw, s.maxPw, s.cad, s.hr, s.maxHr, s.kj], [120, 225, 250, 90, 140, 150, 27]);
  assert.ok(s.np >= 225 && s.np <= 250, `NP ${s.np}`); assert.equal(s.name, 'KICKR CORE 2 5A1F');
  const o = F.out.find(x => x.k === 'saveAct'); assert.equal(o.sum.sp, 'trainer'); assert.ok(!K.paired, 'let go after the ride');
  const b = F.tbody; assert.equal(b.type, 'VirtualRide'); assert.deepEqual([b.moving, b.power, b.maxPower, b.kj, b.cad, b.dist, b.hr, b.maxHr], [120, 225, 250, 27, 90, s.d, 140, 150]);
  assert.equal(b.s.dt, 10); assert.equal(b.s.pw.length, 12); assert.deepEqual(b.s.pw.slice(5, 7), [200, 250]); assert.deepEqual(new Set(b.s.tgt), new Set([100])); assert.deepEqual(b.s.cad[0], 90);
  assert.ok(JSON.stringify(b).length < 1000);
  ev(F, K, 1130, 'start'); assert.equal(F.scr, SCR.HOME); assert.equal(homeItems(F)[0], 'trainer');
  const [G, K2] = ride(); ev(G, K2, 1005, 'start', ['item', 1]); assert.equal(G.scr, SCR.HOME, 'nothing ridden: nothing saved'); assert.ok(!G.out.some(o => o.k === 'saveAct'));
});
test('a long ride: the series stays at most 240 values (two become one, dt doubles), the body under 8 KB', () => {
  const R = newRide(0, 200); for (let i = 0; i < 4 * 3600; i++) rideSec(R, 150 + (i % 100), 85 + (i % 7), 140 + (i % 20));
  assert.ok(R.s.pw.length <= SER_MAX); assert.equal(R.dt, 80); assert.equal(R.s.pw.length, R.s.hr.length);
  const b = rideBody(R, rideSum(R), 'abcdef12', 4 * 3600 + 30); assert.ok(JSON.stringify(b).length < 8000, `${JSON.stringify(b).length} bytes`);
  assert.equal(rideSum(R).avgPw, 200); assert.equal(rideSum(R).maxPw, 249);
});
test('the trainer data: FTMS Indoor Bike Data and Cycling Power with crank revolutions', () => {
  const L = newLink(); ibd(L, [0x44, 0, 0x10, 0x0e, 180, 0, 0xfa, 0], 5); assert.deepEqual([L.pw, L.cad], [250, 90]);
  ibd(L, [0x45, 0, 0x30, 0, 0x2c, 0x01], 6); assert.deepEqual([L.pw, L.cad], [300, 24], 'no speed field (bit 0), cadence 0.5 rpm');
  assert.deepEqual(live(L, 6 + 4), { pw: 0, cad: 0 }, 'silent for more than 3 s: 0');
  const W = newLink(); cpm(W, [0x20, 0, 200, 0, 10, 0, 0, 0], 1); cpm(W, [0x20, 0, 210, 0, 11, 0, 0, 3], 1.7); assert.deepEqual([W.pw, W.cad], [210, 80]);
});
test('Wahoo fallback (no FTMS): unlock, then ERG 0x42; power-only devices are read, never controlled', () => {
  const K = fakeKickr({ name: 'KICKR 1A2B', ftms: false, wahoo: true }); const [F] = ride({}, K);
  assert.deepEqual(K.sub, { cpm: 1, wcp: 2 }); assert.deepEqual(K.writes.slice(0, 2), [['wcp', 0x20, 0xee, 0xfc], ['wcp', 0x42, 100, 0]]); assert.equal(K.tgt, 100);
  handle(F, 'ble', 1010, K.data(180, 0)); assert.equal(F.link.pw, 180);
  const P = fakeKickr({ name: 'Assioma DUO', ftms: false }); const [G] = ride({}, P); assert.equal(shown(G.link), 'ready'); assert.equal(G.link.ctl, false); assert.equal(P.writes.length, 0, 'never written to');
});
test('the link alone: one GATT operation at a time, a failed subscription does not stop the setup', () => {
  const L = newLink(); L.st = 'conn'; bleEv(L, 0, { k: 'conn', ftms: true }); assert.equal(L.act.length, 1); assert.equal(L.act[0].k, 'cccd');
  bleEv(L, 0, { k: 'done', ok: false }); assert.equal(L.act.length, 2, 'next step after a failed CCCD write'); bleEv(L, 0, { k: 'done', ok: true });
  bleEv(L, 0, { k: 'done', ok: true }); bleEv(L, 0, { k: 'done', ok: true }); assert.equal(L.st, 'setup', 'waits for the control answer');
  linkTick(L, OP_S + 1); assert.equal(L.st, 'ready', 'no indication within 3 s: the writes went through, taken as control (VERIFY on the KICKR)');
  setTarget(L, 150, 5); setTarget(L, 160, 5); assert.equal(L.act.filter(a => a.k === 'write' && a.v[0] === 5).length, 1);
});

test('1.14.0 no wheel any more: a finger never changes the ERG target by dragging; held DOWN = one step', () => {
  const [F, K] = ride(); assert.equal(F.tr.tgt, 100); F.cues = [];
  ev(F, K, 1006, ['wheel', [0, 3]]); assert.equal(F.tr.tgt, 100, 'no wheel event'); assert.equal(F.scr, SCR.TREC);
  ev(F, K, 1006, 'downHold'); assert.equal(F.tr.tgt, 95); assert.equal(K.tgt, 95, 'sent');
});

/* ---- 27.11.: workouts on the watch (js/watchtrainer.js newWk ... = Trainer.mc TWork; js/watchflow.js tPick ... = Flow.mc) ---- */
import { readFileSync } from 'node:fs';
import { newWk, wkAt, wkTarget, wkTune, wkFallback, wkFromRide, wkCompact, wkDur, wkEasy, wkShown, WK_FB_HARD, WK_FB_ID, WK_STEPS } from '../js/watchtrainer.js';
import * as WT from '../js/watchtrainer.js';
import { rides, setRides, FREE_RIDE, WK_DONE_S, VERSION, hrOn, ROUTE_ROW, TRAINING, CATS, catOf, catName, tCats, tRows } from '../js/watchflow.js';
import { WORKOUTS, workoutDuration, workoutState, setFtp, isHard } from '../js/workouts.js';
const WO = WORKOUTS.find(w => w.id === WK_FB_ID);
/** the watch's target at every second of a workout (step by step like the flow does) */
function wkTrack(W, from = 0, to = W.tot) { const out = []; for (let t = from; t < to; t++) { wkAt(W, t); out.push(wkTarget(W, t)); } return out; }

test('the built-in 30 / 15: 39 hard 30 s in 3 sets of 13 (+ 3 sprints), every step as long as js/workouts.js c_30_15_3x13, the same watts', () => {
  const W = newWk(wkFallback(250));
  assert.equal(W.tot, workoutDuration(WO), 'the same length'); assert.equal(W.dur.length, WO.steps.length, 'the same steps');
  assert.deepEqual(W.dur, WO.steps.map(s => s.dur), 'every step as long');
  const h30 = W.hard.map((h, i) => h && W.dur[i] === 30).filter(Boolean).length; assert.equal(h30, 39, '39 hard intervals of 30 s'); assert.equal(W.hard.filter(Boolean).length, 42, '+ 3 sprints');
  setFtp(250); const woHard = [...new Set(WO.steps.filter(s => s.dur === 30 && isHard(s)).map(s => s.watts))];
  assert.equal(woHard.length, 1, 'js/workouts.js: one hard wattage'); assert.ok(woHard[0] >= 340 && woHard[0] <= WK_FB_HARD, `js/workouts.js hard ${woHard[0]} W, the watch's built-in ${WK_FB_HARD} W (the owner's +10..30 W)`);
  WO.steps.forEach((s, i) => { if (s.dur === 30 && isHard(s)) assert.equal(W.w[i], WK_FB_HARD); else if (s.watts) assert.equal(W.w[i], s.watts, `step ${i} ${s.label}`);
    else { assert.equal(W.w[i], Math.round(s.pct / 100 * 250), `step ${i} ${s.label}`); assert.equal(W.w2[i], s.pct2 != null ? Math.round(s.pct2 / 100 * 250) : -1); }
    assert.equal(W.hard[i], isHard(s), `step ${i} hard`); });
  assert.deepEqual([W.cnt[9], W.cnt[W.dur.length - 2]], ['1/13, SET 1/3', '13/13, SET 3/3'], 'the counter of the first and the last 30 s');
  W.i = 9; assert.equal(wkShown(W), '1/13, SET 1/3'); W.i = 10; assert.equal(wkShown(W), 'FLOAT'); W.i = 0; assert.equal(wkShown(W), 'WARM-UP'); W.i = 3; assert.equal(wkShown(W), 'OPENER');
  assert.deepEqual(W.kd.slice(0, 4), [WT.WK_WARM, WT.WK_WARM, 0, WT.WK_WORK], 'kinds: warm-up, build (a ramp up), spin, opener'); assert.equal(W.kd.at(-1), WT.WK_COOL); assert.equal(W.kd[10], 0, 'a float: recovery');
  assert.equal(wkDur(wkFallback(250).s), W.tot, 'wkDur without expanding');
  assert.equal(newWk(wkFallback(300)).w[0], 120, 'the ramps follow the FTP sent last (40 % of 300)');
});
test('server form: every built-in workout of js/workouts.js comes out second by second as workoutState (ERG ramps) gives it, with and without offsets', () => {
  for (const ftp of [287]) for (const w of WORKOUTS) {
    setFtp(ftp); const c = wkFromRide(w, ftp, isHard);
    if (w.steps.some(s => s.free)) { assert.equal(c, null, `${w.id}: a free (non-ERG) step: not for the watch`); continue; }
    assert.ok(c && JSON.stringify(c).length < 800, `${w.id}: ${JSON.stringify(c).length} bytes`);
    for (const [ha, ea] of [[0, 0], [15, -10]]) {
      const W = newWk(c); W.ha = ha; W.ea = ea; assert.equal(W.tot, workoutDuration(w), w.id);
      // every 7th second and every second within 12 s of a step's start (ramps in / out, the jumps); workoutState is slow
      const got = wkTrack(W), near = new Set(); let s0 = 0; for (const st of w.steps) { for (let d = -12; d <= 12; d++) near.add(s0 + d); s0 += st.dur; }
      const bad = []; for (let t = 0; t < W.tot; t++) { if (t % 7 && !near.has(t)) continue; const y = workoutState(w, t, ftp, { ramp: true, hardAdj: ha, easyAdj: ea }).target; if (Math.abs(got[t] - y) > 1) bad.push([t, got[t], y]); }
      assert.deepEqual(bad.slice(0, 3), [], `${w.id} at FTP ${ftp}, offsets ${ha} / ${ea}: watch vs js/workouts.js`);
    }
  }
});
test('server form: repeats fold (the 30 / 15 in a few hundred bytes), labels lose their counters, ASCII only', () => {
  setFtp(250); const c = wkFromRide(WO, 250, isHard), j = JSON.stringify(c);
  assert.ok(j.length < 480, `${j.length} bytes`); assert.equal(c.n, '30 / 15, 3 x 13'); assert.ok(/^[\x20-\x7e]*$/.test(j));
  const set = c.s.find(e => Array.isArray(e[1]) && e[0] === 3 && Array.isArray(e[1][0][1])); assert.ok(set, 'three sets of [13 x (30 / 15), rest]');
  assert.deepEqual(set[1][0][1][0].slice(0, 4), [30, WO.steps.find(s => s.dur === 30 && isHard(s)).watts, null, 1]); assert.equal(set[1][0][1][0][4], '30 / 15');
  assert.deepEqual(wkCompact([{ sec: 60, w: 100, hard: false, label: 'A' }, { sec: 60, w: 100, hard: false, label: 'A' }]), [[120, 100, null, 0, 'A']], 'the same step twice: one');
  assert.equal(newWk({ id: 'x', n: 'x', s: [[100000, [[1, 100, null, 0, 'a']], 0]] }).dur.length, 100, 'at most 100 rounds');
  assert.equal(newWk({ id: 'x', n: 'x', s: [[100, [[100, [[1, 100, null, 0, 'a']], 0]], 0]] }).dur.length, WK_STEPS, `at most ${WK_STEPS} steps`);
  assert.equal(newWk({ id: 'x', n: 'x', s: [['a', 1], [0, 100, null, 0, 'a']] }), null, 'nothing usable: null');
});
/** a ride with a workout: 1.14.1: the choice (the workout), the trainer, START on the heart rate step */
function wkRide(row = 1, o = {}) { const [F, K] = ride({ ...o, pick: (G, L) => { if (o.rides) setRides(G, o.rides, o.ftp); pickWk(G, L, 1000, row); } }); assert.equal(F.scr, SCR.TREC); return [F, K]; }
/** 27.11.6: on the chooser (first step): Training, the workout's category, the workout (row = its index in rides + 1) */
function pickWk(F, K, t, row) {
  assert.equal(F.tlev, 0); ev(F, K, t, 'down', 'down', 'start'); assert.equal(F.tlev, 1);
  const c = catOf(rides(F)[row - 1]); for (let i = 0; i < tCats(F).indexOf(c); i++) ev(F, K, t, 'down'); ev(F, K, t, 'start'); assert.equal(F.tlev, 2); assert.equal(F.tcat, c);
  for (let i = 0; i < tRows(F).indexOf(row - 1); i++) ev(F, K, t, 'down'); ev(F, K, t, 'start');
}
/** n seconds of riding, one tick per second; the cues */
function secs(F, K, n) { const cues = []; for (let i = 0; i < n; i++) { const t = F.tr.ts + 1; handle(F, 'tick', t); radio(F, K, t); cues.push(...F.cues.splice(0)); } return cues; }
test('1.14.1 choice first: Free ride (ERG) or a workout without a trainer; the trainer step keeps it; nothing while connecting; BACK walks back', () => {
  const [F, K] = ride({ ride: false }); assert.deepEqual(listItems(F), [FREE_RIDE, ROUTE_ROW, TRAINING], '27.11.6: Free ride or Training'); assert.equal(shown(F.link), 'off', 'no trainer needed to look');
  ev(F, K, 1005, ['item', 2]); assert.deepEqual(listItems(F), ['VO2max'], 'no sync yet: the built-in 30 / 15, a VO2max workout');
  ev(F, K, 1005, ['item', 0]); assert.deepEqual(listItems(F), ['30/15, 3 x 13']); ev(F, K, 1005, 'back'); assert.equal(F.tlev, 1); ev(F, K, 1005, 'back'); assert.equal(F.tlev, 0); assert.equal(F.sel, 2, 'BACK: one step up, Training selected');
  ev(F, K, 1005, ['item', 2], ['item', 0], ['item', 0]); assert.equal(F.scr, SCR.TSCAN, 'a workout chosen: the trainer'); assert.equal(F.tw, 1, 'kept'); assert.ok(K.scanning, 'the scan starts here');
  ev(F, K, 1005, 'back'); assert.equal(F.scr, SCR.TPICK, 'BACK on the trainer\'s list: the choice'); assert.equal(F.tlev, 2); assert.equal(listItems(F)[F.sel], '30/15, 3 x 13', 'the workout focused'); assert.ok(!K.scanning);
  ev(F, K, 1005, 'start'); find(F, K, 1005); assert.equal(F.scr, SCR.THR, 'connected: the heart rate step by itself'); assert.equal(F.tw, 1, 'still the workout');
  ev(F, K, 1010, 'back'); assert.equal(F.scr, SCR.TSCAN); assert.equal(shown(F.link), 'ready', 'still connected');
  ev(F, K, 1010, 'down'); assert.equal(F.scr, SCR.THR, 'UP / DOWN open the heart rate step too'); ev(F, K, 1010, 'start'); assert.equal(F.scr, SCR.TREC); assert.equal(F.wk.n, '30/15, 3 x 13'); assert.equal(F.tw, -1);
  // while connecting: START waits; once connected the heart rate step (by itself), then the ride with the choice
  const G = fl(), K2 = fakeKickr(); ev(G, K2, 1000, ['item', homeItems(G).indexOf('trainer')], ['item', 0]); K2.hold = true; ev(G, K2, 1000, 'start'); assert.equal(shown(G.link), 'conn');
  ev(G, K2, 1000, 'start', 'down'); assert.equal(G.scr, SCR.TSCAN, 'not connected yet: it waits');
  for (const e of K2.release()) handle(G, 'ble', 1001, e); K2.hold = false; radio(G, K2, 1001); handle(G, 'tick', 1001 + OP_S + .5); radio(G, K2, 1005); assert.equal(shown(G.link), 'ready');
  assert.equal(G.scr, SCR.THR, 'ready: the heart rate step'); ev(G, K2, 1005, 'start'); assert.equal(G.scr, SCR.TREC); assert.equal(G.wk, null, 'Free ride');
  // the server's list replaces the built-in one when it has the 30 / 15
  setFtp(260); const srv = [wkFromRide(WORKOUTS[0], 260, isHard), wkFromRide(WO, 260, isHard)]; const H = fl(); setRides(H, srv, 260);
  assert.deepEqual(rides(H).map(w => w.id), ['ss3x10', WK_FB_ID]); setRides(H, [srv[0]], 260); assert.deepEqual(rides(H).map(w => w.id), [WK_FB_ID, 'ss3x10'], 'without it: the built-in first');
  setRides(H, null, 0); assert.equal(rides(H).length, 2, 'an answer without a list keeps them'); assert.equal(H.ftp, 260);
});
test('riding the 30 / 15: steps by the clock, ramps once a second, short efforts jump, 1.14.5: a cue at every round\'s start, 3-2-1 before every step ends, the end', () => {
  const [F, K] = wkRide(); const W = F.wk; assert.equal(F.tr.tgt, 100, 'the warm-up ramp starts at 40 % of 250'); assert.equal(K.tgt, 100);
  const w0 = tgtWrites(K).length; let c = secs(F, K, 480 + 180 - 1); const ramp = tgtWrites(K).slice(w0);
  assert.ok(ramp.length <= 660 && ramp.length >= 70, `the ramps 100 -> 188 -> 238 W: ${ramp.length} writes in 660 s`); assert.ok(ramp.every((x, i) => !i || x > ramp[i - 1]), 'rising only');
  assert.ok(Math.abs(ramp.at(-1) - 238) <= 1, `the build ends near 95 % of 250: ${ramp.at(-1)}`);
  c.push(...secs(F, K, 1)); assert.equal(K.tgt, 130, 'then 2 min spin'); c.push(...secs(F, K, 120)); assert.equal(K.tgt, 300, 'the first opener'); c.push(...secs(F, K, 20)); assert.equal(K.tgt, 130);
  c.push(...secs(F, K, 70 + 20 + 70 + 20 + 190 - 3)); assert.equal(F.tr.t, 1167); assert.equal(K.tgt, 130, 'spin before the first 30 s');
  c.push(...secs(F, K, 3)); assert.equal(K.tgt, WK_FB_HARD, 'the first 30 s: the target jumps, no ramp'); assert.equal(wkShown(W), '1/13, SET 1/3');
  assert.deepEqual(c.slice(-4), ['pre', 'pre', 'pre', 'work'], '1.14.5: 3-2-1 before it (the 190 s spin), then the round of work');
  c = secs(F, K, 29); assert.equal(K.tgt, WK_FB_HARD); c.push(...secs(F, K, 1)); assert.equal(K.tgt, 125, 'the float: 125 W at once');
  assert.deepEqual(c, ['pre', 'pre', 'pre', 'recov'], '1.14.5: 3-2-1 before the 30 s ends, then recovery');
  const i0 = W.i; c = secs(F, K, 15); assert.deepEqual(c, ['pre', 'work'], '1.14.5: a 15 s float ticks once (at 1 s), then round 2');
  // the rest: every step's start cued by its kind, every step's end ticked by preCue (3 / 1 / 0 by its length), the end 'fin'
  let wN = 0, lN = 0, rN = 0, pN = 0; for (let j = i0 + 1; j < W.dur.length; j++) { if (j > i0 + 1) { const k = wkRk(W, j); if (k === RK_WORK) wN++; else if (k === RK_LAST) lN++; else rN++; } pN += W.dur[j] > PRE_LONG ? 3 : (W.dur[j] > PRE_MIN ? 1 : 0); }
  c = secs(F, K, W.tot - F.tr.t + 2); const n = x => c.filter(y => y === x).length;
  assert.deepEqual([n('work'), n('last'), n('recov'), n('pre')], [wN, lN, rN, pN], `work ${wN}, last ${lN}, recovery ${rN}, ticks ${pN}`);
  assert.equal(wN + lN, 39 - 2, 'every other 30 s is a round'); assert.equal(lN, 3, 'the 13th of each set is the last round');
  assert.equal(F.wk, null, 'over'); assert.equal(c.at(-1), 'fin', '1.14.5: the workout is over: fin'); assert.ok(!c.includes('set') && !c.includes('stop'), 'the old cues are gone'); assert.equal(F.tr.tgt, wkEasy(W)); assert.equal(K.tgt, 88, 'free ERG at the cool-down\'s end (35 % of 250), at most 100 W');
  assert.ok(F.wkDone > F.tr.ts && F.wkDone <= F.tr.ts + WK_DONE_S, '"Workout done" for a while');
  wp(F); ev(F, K, F.tr.ts, P5); assert.equal(F.tr.tgt, 93, 'then the watt page as in a free ride (+5 exactly)');
});
test('+ / - in a workout: hard offset in a hard step, easy offset in an easy one, both stay; held = one step; sent at once', () => {
  const [F, K] = wkRide(); const W = F.wk; secs(F, K, 1170 + 5); assert.equal(K.tgt, WK_FB_HARD); wp(F);
  ev(F, K, F.tr.ts, P5, 'upHold'); assert.equal(W.ha, 10); assert.equal(F.tr.tgt, WK_FB_HARD + 10); assert.equal(K.tgt, WK_FB_HARD + 10, 'sent at once');
  secs(F, K, 30); assert.equal(K.tgt, 125, 'the float unchanged'); ev(F, K, F.tr.ts, 'downHold'); assert.equal(W.ea, -5); assert.equal(K.tgt, 120);
  secs(F, K, 15); assert.equal(K.tgt, WK_FB_HARD + 10, 'the next 30 s keeps +10'); secs(F, K, 30); assert.equal(K.tgt, 120, 'the next float keeps -5');
  secs(F, K, 15 + 45 * 11 + 30); assert.equal(K.tgt, 125, 'the rest between the sets: 130 - 5'); assert.equal(wkShown(W), 'REST');
  ev(F, K, F.tr.ts, P5); assert.equal(W.ea, 0, 'the +5 button'); ev(F, K, F.tr.ts, 'upHold'); assert.equal(W.ea, 5, 'held: one step'); assert.equal(K.tgt, 135);
  ev(F, K, F.tr.ts, P1, M1, M1); assert.equal(W.ea, 4, 'the 1 W buttons'); assert.equal(K.tgt, 134); ev(F, K, F.tr.ts, P1); assert.equal(W.ea, 5);
  ev(F, K, F.tr.ts, 'downHold', 'downHold'); assert.equal(W.ea, -5, 'held DOWN twice: 2 steps down'); assert.equal(K.tgt, 125); assert.ok(F.cues.includes('tick'));
  for (let i = 0; i < 40; i++) ev(F, K, F.tr.ts, 'downHold'); assert.equal(W.ea, -150, 'at most -150 W'); assert.equal(K.tgt, 50, 'never below 50 W');
  assert.equal(W.ha, 10, 'the hard offset is its own');
});
test('pause in a workout keeps the place: the clock stands, 30 W while paused, + / - wait; resume goes on where it was', () => {
  const [F, K] = wkRide(); secs(F, K, 1170 + 10); const i = F.wk.i, t = F.tr.t, left = F.wk.s0 + F.wk.dur[i] - t;
  ev(F, K, F.tr.ts, 'start'); assert.equal(F.tr.st, 'pause'); assert.equal(K.tgt, W_PAUSE); assert.equal(F.scr, SCR.PAUSE);
  secs(F, K, 300); assert.equal(F.tr.t, t); assert.equal(F.wk.i, i, 'the same step'); assert.equal(K.tgt, W_PAUSE, 'still easy');
  ev(F, K, F.tr.ts, 'start'); assert.equal(K.tgt, WK_FB_HARD, 'Resume: the hard target again'); assert.equal(F.scr, SCR.TREC); secs(F, K, left - 1); assert.equal(F.wk.i, i); secs(F, K, 1); assert.equal(F.wk.i, i + 1);
});
test('a long hard step ramps in and out (js/workouts.js rampIn / rampOut), finish and discard end the workout, the upload as before', () => {
  const W = newWk({ id: 'l', n: 'Long', s: [[60, 100, null, 0, 'Easy'], [120, 300, null, 1, 'VO2'], [60, 100, null, 0, 'Easy']] });
  const tr = wkTrack(W); assert.deepEqual(tr.slice(49, 61), [100, 100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300], 'the last 10 s up to 300');
  assert.deepEqual(tr.slice(180, 186), [300, 260, 220, 180, 140, 100], 'the first 5 s down');
  const [F, K] = wkRide(); secs(F, K, 100); ev(F, K, F.tr.ts, 'start'); assert.equal(F.scr, SCR.PAUSE); ev(F, K, F.tr.ts, 'down', 'start'); // 1.13.2: Save
  assert.equal(F.scr, SCR.TSUM); assert.equal(F.wk, null); assert.equal(F.tbody.type, 'VirtualRide'); assert.equal(F.tbody.moving, 100);
  const [G, K2] = wkRide(); secs(G, K2, 5); ev(G, K2, G.tr.ts, 'start', 'up', 'start', 'down', 'start'); assert.equal(G.scr, SCR.HOME); assert.equal(G.wk, null);
});
test('Monkey C: Trainer.mc TWork / Flow.mc have the JavaScript\'s constants, functions and the built-in 30 / 15 entry by entry; the version', () => {
  const tmc = readFileSync(new URL('../garmin/source/Trainer.mc', import.meta.url), 'utf8'), fmc = readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8');
  for (const k of ['WK_STEPS', 'WK_ADJ', 'WK_FLOOR', 'WK_SHORT', 'WK_RI', 'WK_RO', 'WK_EASY', 'WK_FB_HARD']) assert.match(tmc, new RegExp(`const ${k} = ${WT[k]};`), k);
  assert.match(tmc, new RegExp(`const WK_FB_ID = "${WK_FB_ID}";`)); assert.match(fmc, new RegExp(`const FREE_RIDE = "${FREE_RIDE.replace(/[()]/g, '\\$&')}";`)); assert.match(fmc, new RegExp(`const WK_DONE_S = ${WK_DONE_S};`));
  for (const f of ['wkCnt', 'wkAdd', 'wkBase', 'wkPlat', 'wkAt', 'wkTarget', 'wkTune', 'wkAdj', 'wkEasy', 'wkShown', 'wkNextW', 'wkDur', 'wkFallback', 'newWk']) assert.match(tmc, new RegExp(`js: ${f}\\(`), `Trainer.mc ports ${f}`);
  for (const f of ['setRides', 'rides', 'tBegin', 'wkApply', 'wkEnd', 'wkSec', 'wkStep', 'tPick', 'tChoose']) assert.match(fmc, new RegExp(`\\b${f}\\b`), `Flow.mc ports ${f}`);
  // the built-in workout's entries, read from Trainer.mc wkFallback (rnd(x.0 * f / 100) = Math.round(x * f / 100))
  const body = tmc.slice(tmc.indexOf('function wkFallback')); const src = body.slice(body.indexOf('"s" => [') + 7, body.indexOf('] } as Dictionary;') + 1);
  for (const ftp of [250, 287]) {
    const mcS = Function('f', 'rnd', 'WK_FB_HARD', `return ${src};`)(ftp, x => Math.round(x), WK_FB_HARD), js = wkFallback(ftp);
    assert.deepEqual(mcS, js.s, `the 30 / 15 at FTP ${ftp}: Trainer.mc = js`);
  }
  assert.match(tmc, /"n" => "30\/15, 3 x 13", "c" => "v", "ri" => 3, "ro" => 2/); assert.deepEqual([wkFallback(1).n, wkFallback(1).ri, wkFallback(1).ro], ['30/15, 3 x 13', 3, 2]);
  assert.match(fmc, new RegExp(`RF_VERSION = "${VERSION.replace(/\./g, '\\.')}"`)); assert.equal(VERSION, '1.15.2');
});

test('27.11.2 the heart rate step: a live heart rate goes on after 2 s (1.14.1: to the ride with the choice), none waits, START skips, BACK = the trainer; stale after 15 s', () => {
  const [F, K] = ride({ go: false }); assert.equal(F.scr, SCR.THR); assert.equal(hrOn(F, 1005), false);
  for (let t = 1006; t <= 1012; t++) handle(F, 'tick', t); assert.equal(F.scr, SCR.THR, 'no heart rate: it waits');
  handle(F, 'hr', 1013, 72); assert.equal(hrOn(F, 1013), true); handle(F, 'tick', 1013); handle(F, 'tick', 1014); assert.equal(F.scr, SCR.THR, 'shown first');
  handle(F, 'tick', 1015); assert.equal(F.scr, SCR.TREC, 'then the ride (Free ride chosen before)'); assert.equal(F.tr.tgt, 100); assert.equal(F.wk, null);
  assert.equal(hrOn(F, 1028), true); assert.equal(hrOn(F, 1029), false, 'no value for 15 s: the heart is off');
  const [G, K2] = ride({ go: false }); assert.equal(G.scr, SCR.THR); handle(G, 'hr', 1004, 60);
  ev(G, K2, 1005, 'back'); assert.equal(G.scr, SCR.TSCAN); assert.equal(shown(G.link), 'ready', 'still connected'); handle(G, 'tick', 1006); assert.equal(G.scr, SCR.TSCAN, 'after BACK it does not go on by itself');
  ev(G, K2, 1006, 'start'); assert.equal(G.scr, SCR.THR, 'START: the heart rate step, already there: still shown');
  handle(G, 'tick', 1007); assert.equal(G.scr, SCR.THR); handle(G, 'tick', 1008); assert.equal(G.scr, SCR.TREC);
});

/* ---- 28.11. (27.11.3): the ride's pages, the buttons, the menu that never pauses, the cadence of an FTMS trainer, the phone's page config ---- */
import { tPages, tPage, TP_DEF } from '../js/watchflow.js';
import { hasCad, wkRamp, DATA_S } from '../js/watchtrainer.js';
import { validate, compact, defaults, TRAINER_DEF, TRAINER_PAGES } from '../js/watchfields.js';

test('pages: target first, 1.14.0: the watt page always second, then the config\'s (workout only while a workout runs); UP / DOWN and swipes page and wrap; a tap elsewhere = nothing (1.13.6)', () => {
  const [F, K] = ride(); assert.deepEqual(tPages(F), ['target', 'watts', 'body', 'stats', 'dist'], 'a free ride: no workout page'); assert.equal(tPage(F), 'target');
  ev(F, K, 1010, 'down'); assert.equal(tPage(F), 'watts'); ev(F, K, 1010, 'down'); assert.equal(tPage(F), 'body'); ev(F, K, 1010, 'down'); assert.equal(tPage(F), 'stats'); ev(F, K, 1010, 'down'); assert.equal(tPage(F), 'dist', '1.15.2'); ev(F, K, 1010, 'down'); assert.equal(tPage(F), 'target', 'wraps');
  ev(F, K, 1010, 'up'); assert.equal(tPage(F), 'dist', 'UP wraps back: the distance is one press away'); ev(F, K, 1010, 'up'); assert.equal(tPage(F), 'stats'); ev(F, K, 1010, 'swipeDown'); assert.equal(tPage(F), 'body'); ev(F, K, 1010, 'swipeUp'); assert.equal(tPage(F), 'stats');
  assert.equal(F.tr.tgt, 100, 'paging never changes the target'); ev(F, K, 1010, 'tap'); assert.equal(tPage(F), 'stats', '1.13.6: a tap on another page does nothing'); ev(F, K, 1010, 'swipeLeft'); assert.equal(tPage(F), 'dist'); ev(F, K, 1010, 'swipeLeft'); assert.equal(tPage(F), 'target', 'a swipe left: the next page');
  ev(F, K, 1010, 'down', 'down', 'upHold'); assert.equal(F.tr.tgt, 105, 'held UP: + on any page'); assert.equal(tPage(F), 'body');
  const [G, K2] = wkRide(); assert.deepEqual(tPages(G), ['target', 'watts', 'wk', 'skip', 'body', 'stats', 'dist'], '1.13.1: the skip page after the workout page while a workout runs'); ev(G, K2, 1005, 'down'); assert.equal(tPage(G), 'watts');
  G.cfg = { ...G.cfg, tp: ['stats', 'wk'] }; assert.deepEqual(tPages(G), ['target', 'watts', 'stats', 'wk', 'skip'], 'the config\'s order, skip after the workout page');
  G.cfg = { ...G.cfg, tp: ['body', 'nope', 'body', 'watts', 'target'] }; assert.deepEqual(tPages(G), ['target', 'watts', 'skip', 'body'], 'unknown and doubles left out; no workout page: skip right after the watt page');
  G.cfg = { ...G.cfg, tp: [] }; assert.deepEqual(tPages(G), ['target', 'watts', 'skip'], 'a workout always has its skip page; the config cannot remove the watt page'); G.tr.pg = 0; ev(G, K2, 1005, 'down', 'down'); assert.equal(tPage(G), 'skip');
  const [F1, K1] = ride(); F1.cfg = { ...F1.cfg, tp: [] }; assert.deepEqual(tPages(F1), ['target', 'watts']); ev(F1, K1, 1005, 'down'); assert.equal(tPage(F1), 'watts', 'the watt page stays');
  const H = { ...G.cfg }; delete H.tp; G.cfg = H; assert.deepEqual(tPages(G), ['target', 'watts', 'wk', 'skip', ...TP_DEF.filter(x => x !== 'wk')], 'an older config: all pages');
  assert.deepEqual(TP_DEF, TRAINER_DEF);
});
test('1.13.2 START opens the pause list on every page; Resume goes back to the page it was on; BACK and MENU do nothing', () => {
  const [F, K] = ride(); ev(F, K, 1010, 'down', 'start'); assert.equal(F.tr.st, 'pause'); assert.equal(F.scr, SCR.PAUSE); ev(F, K, 1011, 'start'); assert.equal(F.tr.st, 'run'); assert.equal(tPage(F), 'watts', 'back on the page it was on');
  ev(F, K, 1012, 'back', 'menu'); assert.equal(F.scr, SCR.TREC); assert.equal(F.tr.st, 'run'); assert.equal(K.tgt, 100);
});
test('cadence of an FTMS trainer: Indoor Bike Data without a cadence field (or always 0) takes the crank revolutions of Cycling Power; none = "--"', () => {
  // KICKR-style Indoor Bike Data: flags 0x0044 (speed, cadence, power): 32.50 km/h, 88 rpm (176 half rpm), 215 W
  const L = newLink(); L.mode = 'ftms'; ibd(L, [0x44, 0x00, 0xb2, 0x0c, 0xb0, 0x00, 0xd7, 0x00], 10); assert.deepEqual([L.pw, L.cad, hasCad(L, 10)], [215, 88, true]);
  // flags 0x0040: speed and power only (no cadence field): the crank of 0x2A63 (flags 0x20) gives it, its power is not taken
  const M = newLink(); M.mode = 'ftms'; ibd(M, [0x40, 0x00, 0xb2, 0x0c, 0xd7, 0x00], 10); assert.equal(hasCad(M, 10), false, 'no cadence yet: "--"');
  cpm(M, [0x20, 0x00, 0x2c, 0x01, 0xff, 0xff, 0xe8, 0xfd], 10.2); // 300 W (ignored), revs 65535, event 65000 / 1024 s
  cpm(M, [0x20, 0x00, 0x2c, 0x01, 0x01, 0x00, 0x3d, 0x03], 11.5); // revs 1 (wrapped: +2), event 829 (wrapped: +1365 = 1.333 s) -> 90 rpm
  assert.deepEqual([M.pw, M.cad, hasCad(M, 11.5)], [215, 90, true], 'the crank cadence over the wrap, the power from Indoor Bike Data');
  cpm(M, [0x20, 0x00, 0x2c, 0x01, 0x01, 0x00, 0x3d, 0x03], 14.5); assert.equal(M.cad, 0, 'no new revolution for 3 s: stopped pedalling');
  // the cadence field always 0 (seen on some firmware): the crank wins while it turns
  const Z = newLink(); Z.mode = 'ftms'; cpm(Z, [0x20, 0, 0, 0, 10, 0, 0, 0], 1); cpm(Z, [0x20, 0, 0, 0, 12, 0, 0x00, 0x05], 2.25); assert.equal(Z.cad, 96, '2 revs in 1.25 s');
  ibd(Z, [0x44, 0x00, 0xb2, 0x0c, 0x00, 0x00, 0xd7, 0x00], 2.5); assert.equal(Z.cad, 96, 'a 0 from Indoor Bike Data does not hide the crank');
  ibd(Z, [0x44, 0x00, 0xb2, 0x0c, 0xb4, 0x00, 0xd7, 0x00], 3); assert.equal(Z.cad, 90, 'a real Indoor Bike Data cadence is taken');
  cpm(Z, [0x20, 0, 0, 0, 14, 0, 0x00, 0x0a], 3.5); assert.equal(Z.cad, 90, 'then Indoor Bike Data leads, the crank waits');
  // nothing at all for longer than DATA_S: "--", not 0
  assert.equal(hasCad(Z, 3.5 + DATA_S + .1), false); assert.equal(hasCad(newLink(), 0), false, 'a new link: no cadence');
  // through the flow: the pretend KICKR without the cadence field, crank events every second
  const K = fakeKickr({ ibdCad: 'none' }), [F] = ride({}, K); assert.equal(K.sub.cpm, 1, 'FTMS: Cycling Power subscribed too');
  for (let i = 0; i <= 4; i++) { handle(F, 'ble', 1006 + i, K.data(200, 0)); handle(F, 'ble', 1006 + i, K.crank(999, 100 + (i * 3) / 2 | 0, (i * 1024) & 0xffff)); }
  assert.equal(F.link.pw, 200, 'the power from Indoor Bike Data'); assert.ok(F.link.cad >= 60 && F.link.cad <= 120, `cadence ${F.link.cad}`); assert.ok(hasCad(F.link, 1010));
  const P = fakeKickr({ cps: false, ibdCad: 'none' }), [G] = ride({}, P); assert.equal(P.sub.cpm, undefined, 'no Cycling Power service: not asked for');
  handle(G, 'ble', 1006, P.data(180, 0)); assert.equal(hasCad(G.link, 1006), false, 'no cadence source: the screen shows "--"');
});
test('the workout page\'s data: kinds for the colours, ramps as [from, to], the counter with the set count', () => {
  const W = newWk({ id: 'k', n: 'K', s: [[300, 100, 200, 0, 'Warm-up'], [120, 150, 250, 0, ''], [60, 300, null, 1, 'VO2'], [60, 120, null, 0, 'Easy'], [2, [[2, [[30, 350, null, 1, 'On'], [30, 100, null, 0, 'Off']], 0]], 0], [300, 150, 90, 0, '']] });
  assert.deepEqual(W.kd, [WT.WK_WARM, WT.WK_WARM, WT.WK_WORK, 0, WT.WK_WORK, 0, WT.WK_WORK, 0, WT.WK_WORK, 0, WT.WK_WORK, 0, WT.WK_COOL]);
  W.i = 0; assert.deepEqual(wkRamp(W), [100, 200]); W.i = 2; assert.equal(wkRamp(W), null, 'a flat step'); W.i = W.dur.length - 1; assert.deepEqual(wkRamp(W), [150, 90]);
  W.ea = 10; assert.deepEqual(wkRamp(W), [160, 100], 'with the easy offset');
  assert.equal(W.cnt[4], '1/2, SET 1/2'); assert.equal(W.cnt[10], '2/2, SET 2/2');
});
test('phone config: trainer pages (Target always first, not stored); validated, compact "tp"; a config without them = all', () => {
  assert.deepEqual(Object.keys(TRAINER_PAGES), TRAINER_DEF); assert.deepEqual(defaults().trainer, { pages: ['wk', 'body', 'stats', 'dist'], v: 2 });
  const old = defaults(); delete old.trainer; const v = validate(old); assert.ok(v.cfg, v.error); assert.equal(v.cfg.trainer, undefined, 'an older phone\'s config stays as it was');
  assert.deepEqual(compact(old).tp, ['wk', 'body', 'stats']);
  for (const pages of [['stats'], [], ['body', 'wk']]) { const c = { ...defaults(), trainer: { pages } }; assert.deepEqual(validate(c).cfg.trainer.pages, pages); assert.deepEqual(compact(c).tp, pages); }
  for (const [t, re] of [[{ pages: ['target'] }, /not a trainer page/], [{ pages: ['wk', 'wk'] }, /twice/], [{ pages: 'wk' }, /up to 4/], [{ pages: ['wk'], v: 1 }, /trainer\.v/], [{ pages: ['wk'], x: 1 }, /unknown key/], [[], /object/], [{ pages: [1] }, /not a trainer page/]])
    assert.match(validate({ ...defaults(), trainer: t }).error || '', re, JSON.stringify(t));
});
test('Monkey C mirrors: the pages, the buttons, the menu rows, the cadence merge, the drawing', () => {
  const rd = f => readFileSync(new URL('../garmin/source/' + f, import.meta.url), 'utf8');
  const fmc = rd('Flow.mc'), tmc = rd('Trainer.mc'), dmc = rd('Draw.mc'), del = rd('FlowDelegate.mc'), fld = rd('Fields.mc'), ble = rd('TrainerBle.mc');
  for (const f of ['function tPages(', 'function tPage(', 'const PAUSE_ROWS = ["Resume", "Save", "Discard"]', 'cfg["tp"]']) assert.ok(fmc.includes(f), 'Flow.mc ' + f);
  for (const f of ['function hasCad(', 'cadAt', 'icAt', 'ccAt', 'function ramp(', 'function kindOf(', 'WK_WARM', '"cps"']) assert.ok(tmc.includes(f), 'Trainer.mc ' + f);
  for (const f of ['function trRing(', 'function trTarget(', 'function trWork(', 'function trBody(', 'function trWatts(', 'WQ_T = ["-5", "+5", "-1", "+1"]', 'hasCad(', '"DISCARD " + sp + "?"']) assert.ok(dmc.includes(f), 'Draw.mc ' + f);
  assert.ok(!dmc.includes('function trBtn(') && del.includes('function wattQ(') && del.includes('app.input(E_ITEM, WQ_ITEM + q)') && fmc.includes('const WQ_ITEM = 4;') && fmc.includes('["target", "watts"]'), '1.14.0: the watt page');
  assert.ok(del.includes('keyAt'), 'FlowDelegate.mc: the menu behaviour is not taken while a key is held'); assert.ok(fld.includes('"tp" =>'), 'Fields.mc default tp'); assert.ok(ble.includes('"cps"'));
});

/* ---- 27.11.4: the trainer summary's pages (js/watchflow.js tsPages / onTSum) and its numbers, kept second by second
 *      (js/watchtrainer.js rideSec best powers and zones, wkRec / wkClose, rideReport) ---- */
import { tsPages, setHrZones } from '../js/watchflow.js';
import { wkRec, wkClose, rideReport, hrZones, BEST_N, IV_SKIP, HRR_S, REC_NONE } from '../js/watchtrainer.js';
/** the ride's seconds as tSecs runs them: rideSec, wkRec (before the workout moves on), wkAt; pwOf / hrOf (W, into) per second */
function wkRun(W, R, n, pwOf, hrOf) {
  for (let s = 0; s < n; s++) {
    const into = R.t + 1 - W.s0, pw = W.i < W.dur.length ? pwOf(W, into) : 100, hr = hrOf(W, into);
    rideSec(R, pw, 90, hr); wkRec(W, R.t, pw, hr, W.i < W.dur.length ? W.w[W.i] : 0); wkAt(W, R.t);
  }
}
const SETS = { id: 's', n: 'Sets', s: [[60, 100, null, 0, 'Warm-up'], [10, 300, null, 1, 'Opener'], [3, 100, null, 1, 'Kick'], [60, 100, null, 0, 'Easy'],
  [3, [[2, [[30, 400, null, 1, 'Int'], [15, 100, null, 0, 'Float']]], [90, 100, null, 0, 'Rest']]], [60, 100, null, 0, 'Cool-down']] };
// the trainer ramps: the first 5 s of a hard step at 200 W; the heart 170 on the hard steps, 130 on the easy ones
const rampPw = (W, into) => W.hard[W.i] && into <= IV_SKIP ? 200 : W.w[W.i];
const hrHard = (W, into) => W.i < W.dur.length && W.hard[W.i] ? 170 : 130;

test('27.11.4 the best 30 s / 1 min / 5 min from a ring of BEST_N seconds = the best windows over the whole ride; none when too short', () => {
  const R = newRide(1000, 100), p = []; let x = 7;
  for (let s = 0; s < 1500; s++) { x = (x * 1103515245 + 12345) % 2147483648; const w = s > 700 && s < 1000 ? 250 + x % 300 : 80 + x % 200; p.push(w); rideSec(R, w, 90, 0); }
  const best = k => { let b = 0; for (let i = 0; i + k <= p.length; i++) { let a = 0; for (let j = i; j < i + k; j++) a += p[j]; if (a > b) b = a; } return Math.round(b / k); };
  const s = rideSum(R); assert.deepEqual([s.b30, s.b60, s.b300], [best(30), best(60), best(300)]); assert.equal(BEST_N, 300);
  const Q = newRide(1000, 100); for (let i = 0; i < 59; i++) rideSec(Q, 300, 90, 0);
  assert.deepEqual([rideSum(Q).b30, rideSum(Q).b60, rideSum(Q).b300], [300, 0, 0], '59 s: only the 30 s');
});

test('27.11.4 heart rate zones: only the profile\'s 6 rising values 30..250; seconds per zone (zone 1 from its min, above zone 5\'s max still zone 5)', () => {
  assert.deepEqual(hrZones([100, 120, 140, 155, 170, 190]), [100, 120, 140, 155, 170, 190]); assert.deepEqual(hrZones([99.6, 120, 140, 155, 170, 190, 7]), [100, 120, 140, 155, 170, 190]);
  for (const z of [null, [], [100, 120, 140, 155, 170], [100, 120, 120, 155, 170, 190], [20, 120, 140, 155, 170, 190], [100, 120, 140, 155, 170, 260], [100, '120', 140, 155, 170, 190], 'x']) assert.equal(hrZones(z), null, JSON.stringify(z));
  const R = newRide(1000, 100); R.zb = hrZones([100, 120, 140, 155, 170, 190]);
  for (const h of [0, 99, 100, 120, 121, 140, 141, 155, 156, 170, 171, 200]) rideSec(R, 100, 90, h);
  assert.deepEqual(R.zs, [2, 2, 2, 2, 2]); const o = rideReport({}, R, null); assert.deepEqual(o.zs, [2, 2, 2, 2, 2]); assert.equal(o.wn, ''); assert.equal(o.wt, 0);
  assert.equal(rideReport({}, newRide(1000, 100), null).zs, undefined, 'no zones: none on the summary');
  const F = fl(); setHrZones(F, [100, 120, 140, 155, 170, 190]); assert.deepEqual(F.hrZ, [100, 120, 140, 155, 170, 190]); setHrZones(F, null); assert.equal(F.hrZ, null);
});

test('27.11.4 a workout\'s intervals: sets of an outer repeat, warm-up / opener and steps under 5 s are none, the ramp seconds left out, peak, recovery', () => {
  const W = newWk(SETS), R = newRide(1000, 100);
  assert.equal(W.ivN, 6); assert.equal(W.uS, true); assert.deepEqual(W.uCnt, [2, 2, 2]);
  wkRun(W, R, W.tot + 30, rampPw, hrHard); wkClose(W);
  const o = rideReport({ ...rideSum(R), name: 'K' }, R, W);
  assert.deepEqual([o.wn, o.wt, o.wd, o.ivN, o.ivD, o.uS, o.uN, o.uD], ['Sets', W.tot, W.tot, 6, 6, true, 3, 3]);
  assert.deepEqual(o.iw, [400, 400, 400, 400, 400, 400], 'without the first 5 s at 200 W'); assert.deepEqual(o.it, [400, 400, 400, 400, 400, 400]); assert.deepEqual(o.iu, [0, 0, 1, 1, 2, 2]);
  assert.deepEqual(o.uw, [400, 400, 400]); assert.deepEqual(o.ut, [400, 400, 400]); assert.deepEqual(o.uhp, [170, 170, 170]);
  assert.deepEqual(o.urec, [40, 40, 40], 'the drop in the 60 s after each set (the last: the cool-down)'); assert.equal(o.hs.length, R.s.hr.length);
  // one set at a time: no outer repeat (5 x 60 / 60) = each interval its own unit; a hard step right after: no recovery
  const V = newWk({ id: 'v', n: 'V', s: [[5, [[60, 300, null, 1, 'VO2'], [60, 100, null, 0, 'Easy']]], [20, 300, null, 1, 'Sprint']] }), Q = newRide(1000, 100);
  assert.equal(V.uS, false); assert.equal(V.ivN, 6); assert.deepEqual(V.uCnt, [1, 1, 1, 1, 1, 1]);
  wkRun(V, Q, V.tot, rampPw, hrHard); wkClose(V); const p = rideReport({}, Q, V);
  assert.deepEqual(p.urec, [40, 40, 40, 40, 40, REC_NONE], 'the 5th: 60 s easy before the sprint is enough, the 6th: the ride ends');
  const X = newWk({ id: 'x', n: 'X', s: [[2, [[60, 300, null, 1, 'VO2'], [59, 100, null, 0, 'Easy']]]] }), Xr = newRide(1000, 100); wkRun(X, Xr, X.tot, rampPw, hrHard); wkClose(X);
  assert.deepEqual(rideReport({}, Xr, X).urec, [REC_NONE, REC_NONE], 'a hard step within 60 s: no recovery'); assert.deepEqual(p.uw, [300, 300, 300, 300, 300, 300]);
  // an interval of at most 2 x IV_SKIP s counts every second
  const Z = newWk({ id: 'z', n: 'Z', s: [[10, 500, null, 1, 'Burst'], [30, 100, null, 0, 'Easy']] }), Y = newRide(1000, 100);
  wkRun(Z, Y, Z.tot, rampPw, hrHard); wkClose(Z); assert.deepEqual(rideReport({}, Y, Z).iw, [350], '5 s at 200, 5 s at 500'); assert.equal(HRR_S, 60);
});

test('27.11.4 a workout ended early: the interval under way counts in part, a recovery not yet 60 s old is none, sets done', () => {
  const W = newWk(SETS), R = newRide(1000, 100);
  wkRun(W, R, 60 + 10 + 3 + 60 + (2 * 45 + 90) * 2 + 20, rampPw, hrHard); wkClose(W); // 20 s into the third set's first interval
  const o = rideReport({}, R, W);
  assert.deepEqual([o.ivD, o.uD, o.iw.length, o.iu], [4, 2, 5, [0, 0, 1, 1, 2]]); assert.deepEqual(o.uw, [400, 400, 400], 'the part: 15 s without the ramp');
  assert.equal(o.wd, R.t); assert.ok(o.wd < o.wt);
  const V = newWk(SETS), Q = newRide(1000, 100); wkRun(V, Q, 60 + 10 + 3 + 60 + 2 * 45 + 30, rampPw, hrHard); wkClose(V);
  assert.deepEqual(rideReport({}, Q, V).urec, [REC_NONE, REC_NONE, REC_NONE], '30 s after the set: no recovery yet');
});

test('27.11.4 the summary\'s pages: overview, intervals (a workout with one ridden), heart rate, power; UP / DOWN / swipes wrap, a tap = next, START / BACK / DONE done', () => {
  const [F, K] = ride(); secs(F, K, 90); ev(F, K, F.tr.ts, 'start'); ev(F, K, F.tr.ts, ['item', listItems(F).indexOf('Save')]);
  assert.equal(F.scr, SCR.TSUM); assert.deepEqual(tsPages(F), ['ov', 'hr', 'pw'], 'a free ride'); assert.equal(F.tsum.wn, ''); assert.equal(typeof F.tsum.b30, 'number'); assert.equal(F.tsum.b300, 0);
  assert.ok(F.out.some(o => o.k === 'saveAct'), 'saved as before'); assert.equal(F.tbody.type, 'VirtualRide');
  const pg = []; for (const e of ['down', 'down', 'down', 'up', 'swipeUp', 'swipeDown', 'swipeDown', 'tap']) { handle(F, e, F.tr ? 0 : 2000); pg.push(F.sel); }
  assert.deepEqual(pg, [1, 2, 0, 2, 0, 2, 1, 2]); assert.equal(F.scr, SCR.TSUM, 'a tap on the last page is the next page (DONE: the delegate sends done)');
  handle(F, 'done', 2000); assert.equal(F.scr, SCR.HOME); assert.equal(F.sel, 0);
  for (const e of ['start', 'back', 'swipeRight']) { const [G, K2] = ride(); secs(G, K2, 20); ev(G, K2, G.tr.ts, 'start'); ev(G, K2, G.tr.ts, ['item', listItems(G).indexOf('Save')]); handle(G, 'down', 2000); handle(G, e, 2000); assert.equal(G.scr, SCR.HOME, e); }
  // the built-in 30 / 15: after its warm-up a few intervals, then Finish & save: the intervals page
  const [H, K3] = wkRide(); secs(H, K3, 1300); ev(H, K3, H.tr.ts, 'start'); ev(H, K3, H.tr.ts, ['item', listItems(H).indexOf('Save')]);
  const s = H.tsum; assert.deepEqual(tsPages(H), ['ov', 'iv', 'hr', 'pw']); assert.equal(s.wn, '30/15, 3 x 13'); assert.equal(s.ivN, 39); assert.equal(s.uS, true); assert.equal(s.uN, 3);
  assert.ok(s.ivD >= 2 && s.iw.length >= s.ivD && s.iw.length <= s.ivD + 1); assert.equal(H.wkSum, null); assert.equal(H.wk, null);
});

test('27.11.4 Monkey C: the summary\'s numbers, pages and buttons are in Trainer.mc / Flow.mc / Draw.mc / FlowDelegate.mc / Health.mc', () => {
  const rd = f => readFileSync(new URL('../garmin/' + f, import.meta.url), 'utf8');
  const tmc = rd('source/Trainer.mc'), fmc = rd('source/Flow.mc'), dmc = rd('source/Draw.mc'), del = rd('source/FlowDelegate.mc'), hl = rd('source/Health.mc'), app = rd('source/RideframeApp.mc'), sm = rd('tests/ZzSmokeTest.mc');
  for (const [k, v] of [['T_BEST_N', BEST_N], ['IV_SKIP', IV_SKIP], ['HRR_S', HRR_S], ['REC_NONE', REC_NONE]]) assert.match(tmc, new RegExp(`const ${k} = ${v};`), k);
  for (const f of ['hrZones', 'rideReport', 'wkPrep', 'wkUnits', 'wkRec', 'wkFlush', 'wkClose']) assert.match(tmc, new RegExp(`js: ${f}\\(`), `Trainer.mc ports ${f}`);
  for (const f of ['function tsPages(', 'function setHrZones(', 'function onTSum(', 'tReport(su, R, W)', 'W.rec(R.t, p, hr, R.tgt)', 'R.zb = hrZ', 'if (s == S_TSUM) { onTSum(ev); return; }']) assert.ok(fmc.includes(f), 'Flow.mc ' + f);
  for (const f of ['tsOver', 'tsIv', 'tsWhat', 'tsHr', 'tsZones', 'zTime', 'tsCurve', 'tsPw', 'tsTab', 'tsLine']) assert.ok(dmc.includes(`function ${f}(`), 'Draw.mc ' + f);
  for (const f of ['tsBars', 'tsFit', 'tsRow']) assert.ok(!dmc.includes(`function ${f}(`), 'Draw.mc: no ' + f + ' (27.11.5)');
  assert.ok(del.includes('s == S_TSUM') && del.includes('v > 0.78 ? E_DONE : E_TAP'), 'FlowDelegate.mc: the last page\'s DONE');
  assert.ok(hl.includes('UserProfile.getHeartRateZones(UserProfile.HR_ZONE_SPORT_BIKING)') && app.includes('f.setHrZones(bikeZones())'), 'the profile\'s zones');
  assert.ok(sm.includes('smokeWalkSum') && sm.includes('E_DONE, un'), 'ZzSmokeTest walks the pages');
});

/* ---- 27.11.5: the summary as Garmin shows it: the intervals as a table under what they were, the heart rate zones as rows Z5 .. Z1 with
 *      their time, one recovery line; the ride menu's + / - 5 W (the fenix 8's held UP / DOWN are system keys) ---- */
import { render } from './watch-layout.mjs';
import { SCENES } from './watch-scenes.mjs';
import { Dc } from '../js/watchdc.js';
import { screen, palette } from '../js/watchscreens.js';
const scText = (id, k = 1) => render(SCENES.find(x => x[0] === id), 'fenix8solar47mm', k).texts;
const has = (tx, t) => tx.some(x => x.t === t);

test('27.11.5 the report: the intervals\' common length and target (else 0), per unit the intervals done / in it', () => {
  const W = newWk(SETS), R = newRide(1000, 100); wkRun(W, R, W.tot + 30, rampPw, hrHard); wkClose(W);
  const o = rideReport({}, R, W); assert.deepEqual([o.ivS, o.ivW, o.udn, o.ucn], [30, 400, [2, 2, 2], [2, 2, 2]], 'the opener and the 3 s kick are no intervals');
  const V = newWk(SETS), Q = newRide(1000, 100); wkRun(V, Q, 60 + 10 + 3 + 60 + (2 * 45 + 90) * 2 + 20, rampPw, hrHard); wkClose(V);
  assert.deepEqual(rideReport({}, Q, V).udn, [2, 2, 0], 'ended inside the third set');
  const X = newWk({ id: 'x', n: 'X', s: [[5, [[60, 300, null, 1, 'VO2'], [60, 100, null, 0, 'Easy']]], [20, 300, null, 1, 'Sprint']] }), Xr = newRide(1000, 100);
  wkRun(X, Xr, X.tot, rampPw, hrHard); wkClose(X); const p = rideReport({}, Xr, X); assert.deepEqual([p.ivS, p.ivW], [0, 300], '60 s and 20 s: no common length');
  const Y = newWk({ id: 'y', n: 'Y', s: [[60, 300, null, 1, 'A'], [60, 100, null, 0, 'Easy'], [60, 320, null, 1, 'B']] }), Yr = newRide(1000, 100);
  wkRun(Y, Yr, Y.tot, rampPw, hrHard); wkClose(Y); const q = rideReport({}, Yr, Y); assert.deepEqual([q.ivS, q.ivW], [60, 0], 'two targets: none shown');
});

test('27.11.5 intervals page: what they were, a table SET / # · AVG W · +/- · HR, a grey row for one cut short, no bars', () => {
  const P = palette(false), t = scText('tsum-iv');
  for (const x of ['INTERVALS', '39 x 0:30 @ 1000 W', 'SET', 'AVG W', '+/-', 'HR', '1', '2', '3', '995', '-5', '-12', '-18', '169', '168']) assert.ok(has(t, x), x);
  assert.equal(t.find(x => x.t === '-5').col, P.good); assert.equal(t.find(x => x.t === '-12').col, P.bad);
  const dc = render(SCENES.find(x => x[0] === 'tsum-iv'), 'fenix8solar47mm', 1); assert.equal(dc.shapes.filter(s => s.k === 'rect').length, 0, 'no bar chart');
  const pt = scText('tsum-iv-part'); assert.equal(pt.find(x => x.t === '989').col, P.dim, 'set 2 cut short: grey'); assert.equal(pt.find(x => x.t === '995').col, P.fg);
  const f = scText('tsum-iv-5'); for (const x of ['5 x 5:00 @ 1000 W', '#', '4-5']) assert.ok(has(f, x), x); assert.ok(!has(f, 'SET'));
  assert.ok(has(scText('tsum-iv-1'), '1 x 20:00 @ 1000 W'));
  const big = scText('tsum-iv', 1.45); for (const x of ['SET', '+/-', 'HR', '995']) assert.ok(has(big, x), 'font scale 1.45: ' + x);
});

test('27.11.5 heart rate page: AVG / MAX, zones Z5 on top .. Z1 with their time, one recovery line (the average drop); free ride: none', () => {
  const t = scText('tsum-hr'), y = z => t.find(x => x.t === z).base;
  for (const x of ['136', '169', 'AVG', 'MAX', 'Z5', 'Z4', 'Z3', 'Z2', 'Z1', '0:00', '3:44', '14:31', '11:23', '20:22', 'RECOVERY 60 S', '-56']) assert.ok(has(t, x), x);
  assert.ok(y('Z5') < y('Z4') && y('Z4') < y('Z1'), 'Z5 on top'); assert.ok(!t.some(x => /%|PEAK|REC$/.test(x.t)), 'no percent, no table');
  const s = render(SCENES.find(x => x[0] === 'tsum-hr'), 'fenix8solar47mm', 1).shapes.filter(x => x.k === 'rect'); assert.equal(s.length, 4, 'a bar per zone with time (Z5: 0:00 none)');
  const fr = scText('tsum-hr-free'); assert.ok(has(fr, 'Z1') && !fr.some(x => x.t.startsWith('REC')), 'a free ride: zones, no recovery');
  const cu = scText('tsum-hr-curve'); assert.ok(!has(cu, 'Z1') && has(cu, 'RECOVERY 60 S'), 'no zones: the curve and the recovery');
  assert.ok(has(scText('tsum-hr', 1.45), 'Z1'), 'font scale 1.45: the zones stay');
  const F = SCENES.find(x => x[0] === 'tsum-hr-free')[2]().F; F.tsum.zs = [3725, 60, 0, 0, 0]; const dc = new Dc({ dev: 'fenix8solar47mm', scale: 1 });
  screen(dc, F, palette(false), 0, null, { hasTouch: true }); assert.ok(has(dc.texts, '1:02') && has(dc.texts, '1:00'), 'an hour and more: h:mm');
});

test('1.14.0 the watts change on the watt page only (its four buttons) and by UP / DOWN held (a workout: its offset); the ride menu is gone', () => {
  const [F, K] = ride(); const w0 = F.tr.tgt; F.tr.step = 5;
  ev(F, K, 1010, P5, P5, ['item', 1]); assert.equal(F.tr.tgt, w0, 'the target page: nothing'); wp(F);
  ev(F, K, 1010, P5, P5); assert.equal(F.scr, SCR.TREC); assert.equal(F.tr.tgt, w0 + 10); assert.equal(K.tgt, w0 + 10, 'sent');
  ev(F, K, 1011, M5); assert.equal(F.tr.tgt, w0 + 5, '-5');
  ev(F, K, 1011, 'down', 'upHold'); assert.equal(tPage(F), 'body', 'another page'); assert.equal(F.tr.tgt, w0 + 10, 'UP held: + one step on any page'); ev(F, K, 1011, P5); assert.equal(F.tr.tgt, w0 + 10, 'the buttons only on their page'); ev(F, K, 1011, 'downHold'); assert.equal(F.tr.tgt, w0 + 5);
  const [G, K2] = wkRide(); secs(G, K2, 30); const a0 = G.tr.tgt; G.tr.step = 5; wp(G);
  ev(G, K2, G.tr.ts, P5, P5, P1); assert.equal(G.tr.tgt, a0 + 11); assert.equal(G.wk.ea + G.wk.ha, 11, 'a workout: the offset of the step now');
  for (let i = 0; i < 40; i++) ev(G, K2, G.tr.ts, P5); assert.equal(G.wk.ea, 150, 'the offset at most +150 W, as held');
  const fmc = readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8'), tmc = readFileSync(new URL('../garmin/source/Trainer.mc', import.meta.url), 'utf8');
  for (const f of ['function tPlus(', 'function tAdd(', 'tPlus(ev == E_UP_HOLD ? R.step : -R.step, now)', 'PAUSE_ROWS']) assert.ok(fmc.includes(f), 'Flow.mc ' + f);
  for (const f of [/S_TEND/, /TEND_W/, /\btConf\b/, /"\+5 W"/, /R\.nextStep\(\)/]) assert.ok(!f.test(fmc), 'Flow.mc without ' + f);
  assert.ok(tmc.includes('function nextBy(') && tmc.includes('o["ivS"]') && tmc.includes('o["udn"]') && tmc.includes('var wq as Number = -1;'), 'Trainer.mc');
});

/* ---- 1.13.1: the SKIP page (the owner: "a screen where I can skip a lap by tapping, when I am warmed up already, not on a button") ---- */
import { wkSkip, wkLeft, wkTotLeft } from '../js/watchtrainer.js';
const skipPg = F => { F.tr.pg = tPages(F).indexOf('skip'); assert.equal(tPage(F), 'skip'); };
test('1.13.1 SKIP: a tap on the pill ends the step now, the next one starts at once (its target to the trainer, a tap felt); the page stays', () => {
  const [F, K] = wkRide(); secs(F, K, 30); const W = F.wk, i0 = W.i, t = F.tr.t, tl = wkTotLeft(W, t), left = wkLeft(W, t);
  assert.ok(left > 0); skipPg(F); F.cues.length = 0;
  ev(F, K, F.tr.ts, ['item', 3]); assert.equal(W.i, i0 + 1, 'the next step'); assert.equal(W.s0, t, 'starts now'); assert.equal(W.skp, left, 'its seconds left are left out');
  assert.equal(wkTotLeft(W, t), tl - left, 'the time left without them'); assert.equal(wkLeft(W, t), W.dur[i0 + 1], 'the whole next step');
  assert.equal(F.tr.tgt, WT.wkTarget(W, t) + (W.hard[W.i] ? W.ha : W.ea), 'the ERG target follows'); assert.equal(K.tgt, F.tr.tgt, 'sent');
  assert.ok(F.cues.includes('tap')); assert.equal(tPage(F), 'skip', 'the page stays for the next skip');
  secs(F, K, 5); assert.equal(W.i, i0 + 1, 'the clock goes on from the new step'); assert.equal(wkLeft(W, F.tr.t), W.dur[i0 + 1] - 5);
});
test('1.13.1 SKIP is touch only: START, UP / DOWN, held + / -, a tap elsewhere never skip; a free ride has no SKIP page', () => {
  const [F, K] = wkRide(); secs(F, K, 10); const W = F.wk, i0 = W.i; skipPg(F);
  ev(F, K, F.tr.ts, 'upHold', 'downHold'); assert.equal(W.i, i0); assert.equal(tPage(F), 'skip');
  ev(F, K, F.tr.ts, 'start'); assert.equal(F.tr.st, 'pause'); ev(F, K, F.tr.ts, 'start'); assert.equal(F.tr.st, 'run'); assert.equal(W.i, i0, 'START pauses / resumes');
  ev(F, K, F.tr.ts, 'down'); assert.notEqual(tPage(F), 'skip', 'DOWN pages on'); assert.equal(W.i, i0); skipPg(F);
  ev(F, K, F.tr.ts, 'tap'); assert.equal(tPage(F), 'skip', '1.13.6: a tap elsewhere: nothing'); assert.equal(W.i, i0);
  ev(F, K, F.tr.ts, 'down', ['item', 3]); assert.equal(W.i, i0, 'the pill only works on the SKIP page');
  const [G] = ride(); assert.ok(!tPages(G).includes('skip'));
});
test('1.13.1 SKIP: a skipped interval is ended early, not done (no repetition counted); the last step cannot be skipped', () => {
  const [F, K] = wkRide(); const W = F.wk; skipPg(F);
  while (!(W.un[W.i] >= 0)) ev(F, K, F.tr.ts, ['item', 3]); // skip the warm-up to the first interval
  const i0 = W.i, iv0 = W.ivD, u = W.un[i0], dn0 = W.uDn[u], n0 = W.iw.length; secs(F, K, IV_SKIP + 3); assert.ok(W.cPn > 0 && W.i === i0);
  ev(F, K, F.tr.ts, ['item', 3]); assert.equal(W.ivD, iv0, 'not done'); assert.equal(W.uDn[u], dn0); assert.equal(W.iw.length, n0 + 1, 'ridden in part: its bar'); assert.equal(W.cK, -1);
  let k = 0; while (!(W.un[W.i] >= 0) && k++ < 50) secs(F, K, 1); // ride on to the next interval and through it
  const i1 = W.i; secs(F, K, W.dur[i1] + 1); assert.equal(W.ivD, iv0 + 1, 'a whole interval counts');
  while (W.i < W.dur.length - 1) assert.ok(wkSkip(W, F.tr.t, 0)); const s = W.skp;
  assert.equal(wkSkip(W, F.tr.t, 0), false, 'the last step: nothing'); assert.equal(W.skp, s); ev(F, K, F.tr.ts, ['item', 3]); assert.equal(W.i, W.dur.length - 1);
});
test('1.13.1 SKIP in Monkey C: TWork.skip, Flow.wkSkip, the page, the pill (Draw gK0 / gK1 / gKw, FlowDelegate PK_SKIP E_ITEM 3)', () => {
  const rd = f => readFileSync(new URL('../garmin/source/' + f, import.meta.url), 'utf8'), tmc = rd('Trainer.mc'), fmc = rd('Flow.mc'), dmc = rd('Draw.mc'), dg = rd('FlowDelegate.mc');
  for (const s of ['function skip(t as Number, hr as Number) as Boolean', 'skp += s0 + dur[k] - t; s0 = t; i = k + 1;', 'var x = tot - skp - t;']) assert.ok(tmc.includes(s), s);
  for (const s of ['function wkSkip(now as Number)', 'o.add("skip")', 'if (tPage().equals("skip")) { wkSkip(now); }']) assert.ok(fmc.includes(s), s);
  for (const s of ['function trSkip(', '"SKIP STEP|SKIP"', '"Last step"', '$.gK0 = ']) assert.ok(dmc.includes(s), s);
  assert.ok(dg.includes('app.input(E_ITEM, 3);'), 'FlowDelegate: the SKIP pill skips at once');
});

/* ---- 1.13.1 (the owner on the fenix 8: a trainer free ride ended by itself after some minutes, the ride lost): garmin/tests/ZzSmokeTest.mc
 *      smokeTrainerLong, the same 30 minutes in the twin: second by second, the trainer's data several times a second, no GPS ---- */
test('1.13.1 a 30 minute free ride, tick by tick: BLE power / cadence, heart rate, pages, a pause, a lost link; every frame drawn, nothing grows', () => {
  const [F, K] = ride(); assert.equal(F.scr, SCR.TREC); assert.equal(F.wk, null);
  const P = palette(false); let revs = 0, ct = 0, paused = 0, t = F.tr.ts;
  for (let s = 0; s < 1800; s++) {
    t++; const pw = 150 + (s * 37) % 250, cad = 80 + s % 20; revs = (revs + 1) % 65536; ct = (ct + 700) % 65536;
    handle(F, 'ble', t, { k: 'ind', ch: 'ibd', v: [0x44, 0x00, 0xE8, 0x03, (cad * 2) % 256, (cad * 2) >> 8, pw % 256, pw >> 8] });
    handle(F, 'ble', t, { k: 'ind', ch: 'cpm', v: [0x20, 0x00, pw % 256, pw >> 8, revs % 256, revs >> 8, ct % 256, ct >> 8] });
    handle(F, 'hr', t, 120 + s % 50);
    for (let q = 0; q < 5; q++) { handle(F, 'tick', t); radio(F, K, t); }
    if (s % 120 === 60) ev(F, K, t, 'down');
    if (s === 600 || s === 630) ev(F, K, t, 'start');
    if (s >= 600 && s < 630) paused++;
    if (s === 900) handle(F, 'ble', t, { k: 'drop' }); // the link lost: the trainer answers the reconnect (radio)
    const dc = new Dc({ dev: 'fenix8solar47mm' }); screen(dc, F, P, t, null, { hasTouch: true });
    assert.ok(dc.texts.length >= 3, `second ${s}: drawn`); // 1.14.1: the pause list as the native list (title, Resume, Save; Discard below the bezel)
  }
  const R = F.tr; assert.equal(F.scr, SCR.TREC); assert.ok(R, 'still riding');
  assert.ok(Math.abs(R.t - (1800 - paused)) <= 2, `every second counted: ${R.t}`);
  assert.ok(R.s.pw.length <= SER_MAX && R.s.pw.length === R.s.hr.length && R.p30.length <= 30, 'the series stay bounded');
  assert.equal(shown(F.link), 'ready', 'the link came back');
  assert.ok(F.link.act.length < 50, 'no actions pile up');
  ev(F, K, t, 'start'); ev(F, K, t, ['item', listItems(F).indexOf('Save')]); assert.equal(F.scr, SCR.TSUM); assert.ok(F.tbody, 'saved with its upload');
});
test('1.13.1 Monkey C: a trainer ride survives refused device calls; the system closing the app saves the ride first; no frame per BLE notification', () => {
  const rd = f => readFileSync(new URL('../garmin/' + f, import.meta.url), 'utf8'), rec = rd('source/Recorder.mc'), app = rd('source/RideframeApp.mc'), ble = rd('source/TrainerBle.mc'), sm = rd('tests/ZzSmokeTest.mc');
  for (const s of ['catch (e) { System.println("rec: no trainer session"); s = null; }', 'catch (e) { laps = T.lapN; System.println("rec: trainer start / stop / lap"); }', 'catch (e) { System.println("fit: trainer values");',
    'catch (e) { System.println("rec: session not closed"); }']) assert.ok(rec.includes(s), s);
  const st = app.slice(app.indexOf('function onStop('), app.indexOf('function now()')); assert.ok(st.indexOf('recorder.shutdown()') < st.indexOf('Storage.setValue("queue"'), 'onStop: the ride first');
  assert.ok(app.includes('if (!"ind".equals(d["k"])) { navSync(); pending = true; WatchUi.requestUpdate(); }')); assert.ok(ble.includes('if (us == null) { continue; }'));
  assert.ok(sm.includes('function smokeTrainerLong(') && sm.includes('for (var s = 0; s < 1800; s++)'));
});

/* ---- 1.14.0 (the owner): a workout's first page, the reps and sets left at one glance (js/watchtrainer.js wkPos / wkCount / wkLastRep,
 *      js/watchscreens.js trNow; garmin Trainer.mc TWork.posOf / count / lastRep, Draw.mc trNow) ---- */
import { wkPos, wkCount, wkLastRep } from '../js/watchtrainer.js';
import { screen as drawScreen, palette as palOf } from '../js/watchscreens.js';
import { Dc as WDc } from '../js/watchdc.js';
/** every step's counter, in order, neighbours that are the same once */
const counts = W => { const r = []; for (let i = 0; i < W.dur.length; i++) { W.i = i; const c = wkCount(W); if (r.at(-1) !== c) r.push(c); } W.i = 0; return r; };
test('1.14.0 counters: 3 x 13 x 30/15 (sets of reps), 5 x 5 min (reps), a ramp test and one long interval (steps); the server folds flat steps into repeats', () => {
  const B = newWk(wkFallback(250)), c = counts(B);
  assert.deepEqual(c.slice(0, 10), ['STEP 1/11', 'STEP 2/11', 'STEP 3/11', 'STEP 4/11', 'STEP 5/11', 'STEP 6/11', 'STEP 7/11', 'STEP 8/11', 'STEP 9/11', 'SET 1/3, REP 1/13|SET 1/3 REP 1/13|REP 1/13'], 'the warm-up: the workout\'s entries, a repeat counted once');
  assert.ok(c.includes('SET 2/3, REP 7/13|SET 2/3 REP 7/13|REP 7/13') && c.includes('SET 1/3'), 'the rest between the sets: the set'); assert.equal(c.at(-1), 'STEP 11/11', 'the cool-down');
  let last = -1; for (let i = 0; i < B.dur.length; i++) { B.i = i; if (wkLastRep(B)) { assert.equal(last, -1, 'one step only'); last = i; } }
  assert.equal(B.lab[last], '30/15'); assert.deepEqual(wkPos(B, last), [12, 13, 2, 3], 'rep 13/13 of set 3/3 (the float of the last rep is trimmed)');
  // the same workouts as js/workouts.js steps, flat, folded by the server (wkFromRide -> wkCompact), then expanded on the watch
  const hard = s => s.pct >= 100, flat = (n, on, off) => { const r = []; for (let k = 0; k < n; k++) { r.push({ dur: on, pct: 120, label: 'VO2 ' + (k + 1) + '/' + n }); if (k < n - 1) r.push({ dur: off, pct: 50, label: 'Easy' }); } return r; };
  const five = newWk(wkFromRide({ id: '5x5', name: '5 x 5 min', steps: [{ dur: 600, pct: 60, label: 'Warm-up' }, ...flat(5, 300, 300), { dur: 600, pct: 50, label: 'Cool-down' }] }, 250, hard));
  assert.deepEqual(counts(five), ['STEP 1/3', 'REP 1/5', 'REP 2/5', 'REP 3/5', 'REP 4/5', 'REP 5/5', 'STEP 3/3'], '5 x 5 min: reps, no sets');
  const sets = []; for (let s = 0; s < 3; s++) { sets.push(...flat(13, 30, 15)); if (s < 2) sets.push({ dur: 180, pct: 50, label: 'Rest' }); }
  const t313 = newWk(wkFromRide({ id: '313', name: '3 x 13', steps: [{ dur: 600, pct: 60, label: 'Warm-up' }, ...sets] }, 250, hard));
  assert.ok(counts(t313).includes('SET 3/3, REP 13/13|SET 3/3 REP 13/13|REP 13/13'), '3 x 13 flat: folded into sets of reps'); t313.i = t313.dur.length - 1; assert.ok(wkLastRep(t313));
  const ramp = newWk({ id: 'rp', n: 'Ramp test', s: [[1200, 100, 400, 1, 'Ramp']] }); assert.deepEqual(counts(ramp), ['STEP 1/1']); assert.equal(wkLastRep(ramp), false);
  const one = newWk({ id: 'e', n: 'Endurance', s: [[600, 150, null, 0, 'Warm-up'], [3600, 200, null, 1, 'Z2'], [300, 120, null, 0, 'Cool-down']] }); assert.deepEqual(counts(one), ['STEP 1/3', 'STEP 2/3', 'STEP 3/3']);
  // the page: drawn on every watch, the counter on top, the time left, "LAST REP"
  const [F] = wkRide(); const W = F.wk; W.i = last; W.s0 = 0; F.tr.t = 10; F.tr.pg = 0; F.scr = SCR.TREC; wkAt(W, 0);
  for (const dev of ['fenix8solar47mm', 'fr265', 'fenix7pro']) { const dc = new WDc({ dev }); drawScreen(dc, F, palOf(false), 1100, null, { hasTouch: true }); const t = dc.texts.map(x => x.t); assert.ok(t.some(x => /^SET 3\/3/.test(x) || x === 'REP 13/13'), dev + ': the counter ' + t.join(' ')); assert.ok(t.includes('LAST REP'), dev + ': LAST REP'); }
  const tmc = readFileSync(new URL('../garmin/source/Trainer.mc', import.meta.url), 'utf8'), dmc = readFileSync(new URL('../garmin/source/Draw.mc', import.meta.url), 'utf8');
  for (const f of ['js: wkPack(ctx)', 'js: wkPos(W, i)', 'js: wkCount(W)', 'js: wkLastRep(W)', 'ctx.add([r, nn, rc, st] as Array<Number>)', 'if (ctx.size() == 0 && dur.size() > d0) { topN++; }']) assert.ok(tmc.includes(f), 'Trainer.mc ' + f);
  for (const f of ['function trNow(', 'function arcR(', 'linkMarks(dc, F, S, P, now, wn ? S * 0.125 : S * 0.046)']) assert.ok(dmc.includes(f), 'Draw.mc ' + f);
});

/* ---- 1.14.0 (the coordinator, 08.12.): the workout as ridden in the upload (wk, wid, st) for Strava's title and intervals, a lap in the
 *      FIT at every step boundary (TRide.lapN, Recorder.mc). The server's check is a COPY of validateAct / steps of tools/watch-feed.mjs on
 *      the branch origin/strava-workout (5ae3867), only the Strava type list and the 60-day window left out: the branches must be combined ---- */
import { wkSteps, stLen, wkBody, ST_JSON } from '../js/watchtrainer.js';
const FEED = (() => {
  const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().replace(/\s+/g, ' ').slice(0, n);
  const ACT = { id: 1, type: 1, start: 1, duration: 1, moving: 1, dist: 1, climb: 1, hr: 1, maxHr: 1, kcal: 1, power: 0, laps: 0, maxPower: 0, np: 0, kj: 0, cad: 0, s: 0, wk: 0, wid: 0, st: 0 };
  const ST_MAX = 400, ST_HI = [86400, 86400, 86400, 3000, 3, 3000, 250, 250];
  function steps(st) {
    if (st == null) return null;
    if (!Array.isArray(st) || !st.length || st.length > ST_MAX) throw new Error(`st: 1 to ${ST_MAX} steps.`);
    return st.map(x => {
      if (!Array.isArray(x) || x.length < 8 || x.length > 9) throw new Error('st: [at, t, d, w, k, aw, ahr, acad, label?] each.');
      const v = x.slice(0, 8).map((n, i) => { if (typeof n !== 'number' || !Number.isFinite(n) || n < (i === 0 ? -1 : 0) || n > ST_HI[i]) throw new Error(`st: value ${i + 1} out of range.`); return Math.round(n); });
      if (x.length === 9) { if (typeof x[8] !== 'string') throw new Error('st: the label is a string.'); const l = clean(x[8], 24); if (l) v.push(l); }
      return v;
    });
  }
  const SER = { pw: 3000, cad: 250, hr: 250, tgt: 2000 }, SER_MAX = 400;
  function series(s) {
    if (s == null) return null;
    if (typeof s !== 'object' || Array.isArray(s)) throw new Error('s: { dt, pw, cad, hr, tgt }.');
    for (const k of Object.keys(s)) if (k !== 'dt' && !Object.hasOwn(SER, k)) throw new Error(`s: unknown key "${clean(k, 20)}".`);
    if (!Number.isInteger(s.dt) || s.dt < 1 || s.dt > 600) throw new Error('s.dt: 1 to 600 s.');
    const n = Array.isArray(s.pw) ? s.pw.length : -1; if (n < 1 || n > SER_MAX) throw new Error(`s.pw: 1 to ${SER_MAX} values.`);
    const out = { dt: s.dt };
    for (const [k, hi] of Object.entries(SER)) { const a = s[k] ?? (k === 'pw' ? null : Array(n).fill(0)); if (!Array.isArray(a) || a.length !== n) throw new Error(`s.${k}: ${n} values like s.pw.`); if (a.some(v => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > hi)) throw new Error(`s.${k}: 0 to ${hi}.`); out[k] = a.map(Math.round); }
    return out;
  }
  return b => {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'Body must be a JSON object.' };
    for (const k of Object.keys(b)) if (!Object.hasOwn(ACT, k)) return { error: `unknown key "${clean(k, 20)}".` };
    for (const [k, req] of Object.entries(ACT)) if (req && b[k] == null) return { error: k + ' missing.' };
    if (typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(b.id)) return { error: 'id' }; if (b.type !== 'VirtualRide') return { error: 'type' };
    const num = (k, lo, hi) => { const v = b[k]; if (v == null) return 0; if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new Error(`${k}: ${lo} to ${hi}.`); return Math.round(v); };
    try {
      if (typeof b.start !== 'number' || !(b.start > 0)) return { error: 'start: Unix seconds.' };
      const v = { duration: num('duration', 1, 86400), moving: num('moving', 0, 86400), dist: num('dist', 0, 1e6), climb: num('climb', 0, 20000), hr: num('hr', 0, 250), maxHr: num('maxHr', 0, 250), kcal: num('kcal', 0, 20000),
        power: num('power', 0, 3000), laps: num('laps', 0, 1000), maxPower: num('maxPower', 0, 3000), np: num('np', 0, 3000), kj: num('kj', 0, 20000), cad: num('cad', 0, 250), s: series(b.s), st: steps(b.st),
        wk: b.wk == null ? '' : typeof b.wk === 'string' ? clean(b.wk, 60) : null, wid: b.wid == null ? '' : typeof b.wid === 'string' && /^[\w-]{1,64}$/.test(b.wid) ? b.wid : null };
      if (v.wk === null) return { error: 'wk: the workout title (text).' }; if (v.wid === null) return { error: 'wid: a workout id.' };
      if (v.moving > v.duration + 60) return { error: 'moving: at most the duration.' };
      return v;
    } catch (e) { return { error: e.message }; }
  };
})();
test('1.14.0 the upload of a workout ride: wk, wid, st per planned step (pause, +5 offset, skip, ended early) passes the server\'s check; a lap per step boundary', () => {
  const [F, K] = wkRide(); const W = F.wk; handle(F, 'hr', 1005, 140);
  secs(F, K, 100); assert.equal(F.tr.lapN, 0, 'no boundary yet');
  ev(F, K, F.tr.ts, 'start'); assert.equal(F.scr, SCR.PAUSE); secs(F, K, 40); assert.equal(F.tr.t, 100, 'paused: the clock stands'); ev(F, K, F.tr.ts, 'start'); assert.equal(F.scr, SCR.TREC);
  secs(F, K, 50); wp(F); ev(F, K, F.tr.ts, P5); secs(F, K, 30); // the warm-up ramp: 150 s, the last 30 at +5
  skipPg(F); ev(F, K, F.tr.ts, ['item', 3]); assert.equal(W.i, 1, 'skipped the rest of the warm-up'); assert.equal(F.tr.lapN, 1, 'a lap at the skip');
  secs(F, K, 180 + 10); assert.equal(W.i, 2, 'the build ridden through, 10 s of spin'); assert.equal(F.tr.lapN, 2, 'a lap at the step boundary');
  ev(F, K, F.tr.ts, 'start', 'down', 'start'); assert.equal(F.scr, SCR.TSUM, 'Save: ended early');
  const b = F.tbody; assert.equal(b.wk, '30/15, 3 x 13'); assert.equal(b.wid, 'c_30_15_3x13'); assert.equal(b.st.length, W.dur.length, 'one row per planned step');
  const [w0, w1, w2, w3] = b.st;
  assert.deepEqual(w0.slice(0, 3), [0, 180, 480], 'the warm-up from second 0, 180 s ridden (the pause not), 480 planned'); assert.equal(w0[4], 2, 'a warm-up'); assert.equal(w0[8], 'Warm-up');
  assert.deepEqual(w1.slice(0, 3), [180, 180, 180], 'the build from the skip on, all of it'); assert.deepEqual(w2.slice(0, 3), [360, 10, 120], 'the spin: 10 s, then saved');
  assert.equal(w3[0], -1, 'never ridden'); assert.equal(w3[1], 0); assert.ok(b.st.slice(3).every(x => x[0] === -1), 'everything after: -1');
  assert.equal(b.st.reduce((a, x) => a + x[1], 0), b.moving, 'the seconds add up to the moving time');
  assert.ok(w0[6] === 140 && w2[6] === 140, 'the heart rate in each'); assert.equal(w0[5], 0, 'no power from the pretend trainer: 0 = unknown');
  // the warm-up's target held: time-weighted with the +5 of its last 30 s (the ramp 100 -> 188 W over 480 s at 250 W FTP)
  let sum = 0; for (let t = 0; t < 180; t++) sum += wkTarget({ ...W, i: 0, s0: 0, ha: 0, ea: t >= 150 ? 5 : 0 }, t + 1); assert.ok(Math.abs(w0[3] - Math.round(sum / 180)) <= 1, `held ${w0[3]} ~ ${Math.round(sum / 180)}`);
  const v = FEED({ ...b, id: 'w' + b.id.padStart(8, '0'), start: Math.round(Date.now() / 1000) }); assert.ok(!v.error, v.error); assert.equal(v.st.length, W.dur.length); assert.equal(v.wk, b.wk); assert.equal(v.wid, b.wid);
  assert.ok(JSON.stringify(b.st).length === stLen(b.st) && stLen(b.st) <= ST_JSON, 'stLen = the JSON length, under the limit'); assert.ok(JSON.stringify(b).length < 16384, 'the body under 16 KB');
  // a free ride: none of it
  const [G, K2] = ride(); secs(G, K2, 30); ev(G, K2, G.tr.ts, 'start', 'down', 'start'); assert.ok(!('wk' in G.tbody) && !('st' in G.tbody) && G.tr === null); assert.ok(!FEED({ ...G.tbody, id: 'abcdef12', start: 1 }).error);
});
test('1.14.0 the steps\' size: labels go first above ST_JSON, then the steps (wk / wid stay); a workout ended before it started its second step', () => {
  const big = { id: 'big', n: 'B'.repeat(80), s: [[66, [[30, 300, null, 1, 'A long label for the interval'], [15, 100, null, 0, 'Another long recovery label'], [5, 150, null, 0, 'Third long label of a step']], 0]] };
  const W = newWk(big); assert.equal(W.dur.length, 198); const b = wkBody({}, W);
  assert.equal(b.wk.length, 60, 'the title at most 60'); assert.equal(b.wid, 'big'); assert.ok(b.st && b.st.every(x => x.length === 8), 'labels left out'); assert.ok(stLen(b.st) <= ST_JSON);
  const W4 = newWk({ id: 'huge', n: 'H', s: [[100, [[1, 300, null, 1, 'x'], [1, 100, null, 0, 'y'], [1, 300, null, 1, 'x'], [1, 100, null, 0, 'y']], 0]] }); assert.equal(W4.dur.length, 400); W4.sq = W4.dur.map((d, k) => [k * 100, 9999, 1, 300, 1, 299, 160, 95]); const b4 = wkBody({}, W4);
  assert.ok(!('st' in b4) && b4.wk === 'H', 'too big even without labels: no steps, the title stays'); assert.ok(stLen(wkSteps(W4, false)) > ST_JSON);
  const W2 = newWk({ id: 'odd id!', n: '', s: [[60, 100, null, 0, 'Say "hi"'], [60, 200, null, 1, 'B']] }); const b2 = wkBody({}, W2);
  assert.equal(b2.wid, undefined, 'an id the server would refuse is left out'); assert.equal(b2.wk, 'Workout'); assert.deepEqual(b2.st[0], [-1, 0, 60, 100, 0, 0, 0, 0], 'a label with a quote is left out'); assert.equal(b2.st[1][8], 'B');
  const mc = readFileSync(new URL('../garmin/source/Trainer.mc', import.meta.url), 'utf8'), fm = readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8'), rm = readFileSync(new URL('../garmin/source/Recorder.mc', import.meta.url), 'utf8');
  for (const f of ['js: wkStSec(', 'js: wkSteps(', 'js: stLen(', 'js: wkBody(', `const ST_JSON = ${ST_JSON};`, 'var lapN as Number = 0;']) assert.ok(mc.includes(f), 'Trainer.mc ' + f);
  for (const f of ['W.stSec(', 'W.toBody(', 'R.lapN++']) assert.ok(fm.includes(f), 'Flow.mc ' + f);
  assert.ok(rm.includes('T.lapN > laps') && rm.includes('ts.addLap()'), 'Recorder.mc: a lap in the FIT at every step boundary');
});

import { navSub as rowSub } from '../js/watchscreens.js';
const subOf = (F, i) => rowSub(F, i, null, 260);
/* ---- 1.15.1 (27.12.): two trainers in one room (the watch took the one the laptop rode), the account's names for them ---- */
const MINE = 'KICKR CORE 2 5A1F', DAD = 'KICKR CORE 2 9C3E', NICKS = { v: 1, run: {}, ride: {}, tn: { [MINE]: 'Mine', [DAD]: "Papa's trainer" } };
const two = () => fakeKickr({ name: DAD, others: [{ name: MINE, ftms: true, cps: true, rssi: -80 }] }); // dad's answers, mine (weaker) is seen only
const seen = (L, now, ...l) => bleEv(L, now, { k: 'found', list: l.map(([name, rssi, ftms = true]) => ({ name, ftms, cps: true, rssi })) });
const pairs = L => L.act.filter(a => a.k === 'pair').map(a => a.name);
test('1.15.1 more than one trainer around: nothing connects by itself, the one used last is on top; alone: after SEE_S', () => {
  const K = two(), F = fl({ trainer: MINE }); ev(F, K, 1000, ['item', homeItems(F).indexOf('trainer')], ['item', 0]);
  for (let t = 1000; t < 1060; t++) ev(F, K, t, 'tick');
  assert.equal(shown(F.link), 'scan', 'a minute later still the list'); assert.ok(!K.paired); assert.deepEqual(listItems(F), [MINE, DAD, 'Skip'], 'last used first, though weaker');
  ev(F, K, 1060, 'down', 'start'); assert.equal(shown(F.link), 'ready'); assert.equal(F.link.name, DAD); assert.equal(F.link.want, DAD, 'now this one is the last used'); assert.equal(F.link.byHand, false);
  // the second one shows up inside the look around / after it / the only one is another
  const A = newLink(MINE); scan(A, 100); seen(A, 101, [MINE, -50]); linkTick(A, 101 + SEE_S - 1); assert.equal(A.st, 'scan'); seen(A, 103, [DAD, -40]); linkTick(A, 110); assert.equal(A.st, 'scan'); assert.deepEqual(pairs(A), []);
  const B = newLink(MINE); scan(B, 100); linkTick(B, 120); seen(B, 121, [MINE, -50]); linkTick(B, 123); assert.equal(B.st, 'scan', 'counted from the first one seen'); linkTick(B, 124); assert.deepEqual(pairs(B), [MINE]);
  const C = newLink(MINE); scan(C, 100); seen(C, 100, [DAD, -50]); linkTick(C, 200); assert.equal(C.st, 'scan', 'alone, but not the one used last');
  const D = newLink(''); scan(D, 100); seen(D, 100, [DAD, -50]); linkTick(D, 200); assert.equal(D.st, 'scan', 'none used yet: never by itself');
});
test('1.15.1 a chosen trainer that does not connect: back to the list, the one used last is not taken instead', () => {
  const L = newLink(MINE); scan(L, 100); seen(L, 100, [MINE, -50], [DAD, -60]); choose(L, DAD, 105); assert.deepEqual(pairs(L), [DAD]);
  linkTick(L, 105 + CONN_S + 1); assert.equal(L.st, 'scan'); seen(L, 120, [MINE, -50]); for (let t = 120; t < 160; t++) linkTick(L, t);
  assert.equal(L.st, 'scan', 'mine is the only one seen now: still the rider\'s choice'); assert.deepEqual(pairs(L), [DAD]);
});
test('1.15.1 the rows do not swap under the finger: the signal of the first sight, later ones at the end; gen + 1 when shown rows move', () => {
  const L = newLink(''); scan(L, 100); seen(L, 100, [DAD, -60]); assert.equal(L.gen, 0); seen(L, 101, [MINE, -50]); assert.deepEqual(L.list.map(x => x.name), [MINE, DAD]); assert.equal(L.gen, 1, 'a row put before one shown');
  seen(L, 102, [MINE, -90], [DAD, -30]); assert.deepEqual(L.list.map(x => x.name), [MINE, DAD], 'other signals: the same rows'); assert.equal(L.gen, 1);
  seen(L, 110, ['Tacx Neo 2T', -20]); assert.deepEqual(L.list.map(x => x.name), [MINE, DAD, 'Tacx Neo 2T'], 'after the look around: at the end'); assert.equal(L.gen, 1);
});
test('1.15.1 lost in the ride: only this ride\'s trainer, at once, whoever else is around', () => {
  const L = newLink(MINE); scan(L, 100); Object.assign(L, { st: 'lost', ever: true, name: DAD, lostAt: 200, act: [] });
  seen(L, 201, [MINE, -30]); assert.equal(L.st, 'lost'); seen(L, 202, [MINE, -30], [DAD, -80]); assert.deepEqual(pairs(L), [DAD]);
});
test('1.15.1 the account\'s names: rows, sub lines, connected, summary; the upload says which trainer (tr) only to a server that sent "tn"', () => {
  const K = two(), F = fl({ trainer: MINE, cfg: NICKS }); assert.ok(F.cfg.tn, 'the config is kept as it came');
  ev(F, K, 1000, ['item', homeItems(F).indexOf('trainer')], ['item', 0]); assert.deepEqual(listItems(F), ['Mine', "Papa's trainer", 'Skip']);
  assert.equal(subOf(F, 0), `Last used, ${MINE}|${MINE}`); assert.equal(subOf(F, 1), DAD); assert.equal(nickOf(F, 'Tacx'), 'Tacx'); assert.equal(nickOf(F, 'constructor'), 'constructor');
  ev(F, K, 1001, 'down', 'start'); assert.equal(F.link.name, DAD, 'connected by its Bluetooth name'); ev(F, K, 1002, 'start'); assert.equal(F.scr, SCR.TREC);
  for (let t = 1003; t < 1080; t++) ev(F, K, t, 'tick'); ev(F, K, 1080, 'start', 'down', 'start'); assert.equal(F.scr, SCR.TSUM); assert.equal(F.tsum.name, "Papa's trainer"); assert.equal(F.tbody.tr, DAD);
  const [G, K2] = ride(); for (let t = 1006; t < 1080; t++) ev(G, K2, t, 'tick'); ev(G, K2, 1080, 'start', 'down', 'start'); assert.equal(G.scr, SCR.TSUM); assert.ok(!('tr' in G.tbody), 'an older server refuses the key');
  assert.equal(subOf(Object.assign(fl(), { scr: SCR.TSCAN, link: Object.assign(newLink(MINE), { list: [{ name: MINE, ftms: true }] }) }), 0), 'Last used, ERG|Last used');
  const long = 'Wahoo KICKR CORE 2 5A1F', H = Object.assign(fl({ cfg: { ...NICKS, tn: { [long]: 'Jan', ['X'.repeat(20)]: 'X' } } }), { scr: SCR.TSCAN, link: Object.assign(newLink(''), { list: [{ name: long, ftms: true }, { name: 'X'.repeat(20), ftms: true }] }) });
  assert.equal(subOf(H, 0), long + '|CORE 2 5A1F', 'too long: its last words'); assert.equal(subOf(H, 1), 'X'.repeat(20) + '|' + 'X'.repeat(16));
  const mc = f => readFileSync(new URL('../garmin/source/' + f, import.meta.url), 'utf8');
  assert.ok(mc('Trainer.mc').includes(`const T_SEE_S = ${SEE_S};`)); for (const f of ['js: choose(', 'js autoGo']) assert.ok(mc('Trainer.mc').includes(f), f);
  assert.ok(mc('Flow.mc').includes('js: nickOf(') && mc('Flow.mc').includes('["tr"] = link.name') && !mc('Flow.mc').includes('link.want = ""')); assert.ok(mc('Draw.mc').includes('js: tscanSub('));
});

/* ---- 1.15.2 (28.12., the owner: "somewhere the kilometres, for flat terrain, roughly"): the distance of a ride without a route. The same
 *      numbers in garmin/tests/ZzDistanceTest.mc ---- */
import { flatStep, rideRoll } from '../js/watchtrainer.js';
import { step as physStep, defaultParams } from '../js/physics.js';
import { H_D } from '../js/watchflow.js';
const roll = (w, s, R = newRide(0, 100)) => { for (let i = 0; i < s; i++) rideRoll(R, w); return R; };
test('1.15.2 distance: an hour at 100 / 150 / 200 / 250 W on the flat, 0 W none, the speed settles where the phone\'s physics does; a gap rolls on, then stops', () => {
  for (const [w, kmh, m] of [[100, 26.15, 26058], [150, 30.63, 30535], [200, 34.14, 34048], [250, 37.08, 36990]]) {
    const R = roll(w, 3600); assert.ok(Math.abs(R.spd * 3.6 - kmh) < .02, `${w} W: ${R.spd * 3.6}`); assert.ok(Math.abs(R.dst - m) < 3, `${w} W: ${R.dst} m`);
    const p = defaultParams({ riderKg: 75, bikeKg: 9 }); let v = 0, d = 0; for (let i = 0; i < 3600; i++) { v = physStep(v, w, 0, 1, p); d += v; }
    assert.ok(Math.abs(d - R.dst) < 1, 'the phone\'s indoor page rides the same way: ' + d);
  }
  const Z = roll(0, 3600); assert.deepEqual([Z.spd, Z.dst], [0, 0]);
  const G = roll(200, 600), v0 = G.spd, d0 = G.dst; roll(0, 3, G); assert.ok(G.spd > v0 * .9, 'three seconds without data: a little slower'); roll(0, 177, G); assert.equal(G.spd, 0, '0 W for a while: it stands'); assert.ok(G.dst - d0 > 300 && G.dst - d0 < 500, `${G.dst - d0} m rolled out`);
  assert.equal(flatStep(29.9, 100000), 30, 'never faster than 30 m/s');
});
test('1.15.2 distance in the flow: counts with the ride, a pause adds none, the summary, the upload and the history carry it; not without a trainer', async () => {
  const { validateAct, toActivity } = await import('./watch-feed.mjs'), { histEntry, histSub } = await import('../js/watchflow.js');
  const [F, K] = ride(); let t = 1005; const go = (n, w) => { for (let i = 0; i < n; i++) { t++; handle(F, 'ble', t - .5, K.data(w, 90)); handle(F, 'tick', t); } };
  go(600, 200); const want = roll(200, 600).dst, d = F.tr.dst; assert.ok(Math.abs(d - want) < 1, `${d} / ${want}`); assert.ok(d > 5000 && d < 5700);
  ev(F, K, t, 'start'); assert.equal(F.scr, SCR.PAUSE); assert.equal(F.tr.spd, 0); go(60, 200); assert.equal(F.tr.dst, d, 'paused: no metre'); assert.equal(F.tr.spd, 0);
  ev(F, K, t, ['item', 0]); go(60, 200); assert.ok(F.tr.dst > d + 300, 'on again'); const all = Math.round(F.tr.dst);
  ev(F, K, t, 'start', ['item', 1]); assert.equal(F.tsum.d, all); assert.equal(F.tbody.dist, all); assert.equal(F.tbody.climb, 0);
  const h = histEntry(F, 'tr', F.tbody.id, 12281000); assert.equal(h[H_D], all); assert.match(histSub(h), /, 6\.\d km\|/);
  const now = Math.round(Date.now() / 1000), v = await validateAct({ ...F.tbody, id: 'dist123456', start: now - F.tbody.duration - 60 }); assert.equal(v.error, undefined); const r = await toActivity(v); assert.equal(r.distance, all); assert.equal(r.outdoor, false);
  const [S] = ride(); S.tnone = true; assert.ok(!tPages(S).includes('dist'), 'no trainer, no watts: no distance page');
});
test('1.15.2 trainer pages: Distance comes on for a config never changed, a chosen one stays; removed again it stays away; older watches do not get it', () => {
  const D = defaults(), tr = t => validate({ ...D, trainer: t }).cfg.trainer;
  assert.deepEqual(tr({ pages: ['wk', 'body', 'stats'] }), { pages: ['wk', 'body', 'stats', 'dist'], v: 2 }, 'the old default');
  assert.deepEqual(tr({ pages: ['body', 'wk', 'stats'] }), { pages: ['body', 'wk', 'stats'], v: 2 }, 'another order: the rider\'s own');
  assert.deepEqual(tr({ pages: ['wk', 'body', 'stats'], v: 2 }), { pages: ['wk', 'body', 'stats'], v: 2 }, 'taken off since then');
  assert.deepEqual(tr(tr({ pages: ['stats'] })), { pages: ['stats'], v: 2 });
  assert.deepEqual(compact(D, null, '1.15.2').tp, ['wk', 'body', 'stats', 'dist']); assert.deepEqual(compact(D, null, '1.15.1').tp, ['wk', 'body', 'stats']); assert.deepEqual(compact(D).tp, ['wk', 'body', 'stats']);
});
test('1.15.2 Monkey C mirrors: the model, its numbers, the page, the summary, the upload', () => {
  const rd = f => readFileSync(new URL('../garmin/source/' + f, import.meta.url), 'utf8'), tmc = rd('Trainer.mc'), fmc = rd('Flow.mc'), dmc = rd('Draw.mc');
  for (const s of ['function flatStep(v as Float, w as Number) as Float', 'const TV_KG = 84.0;', 'const TV_CRR = 0.004;', 'const TV_CDA = 0.32;', 'function roll(pw as Number) as Void', '"dist" => s["d"]', '"d" => rnd(dst)']) assert.ok(tmc.includes(s), 'Trainer.mc ' + s);
  assert.ok(rd('RouteRide.mc').includes('const RR_RHO = 1.2;') && rd('RouteRide.mc').includes('const RR_DRIVE = 0.975;'));
  for (const s of ['["wk", "body", "stats", "dist"]', 'else { R.roll(p); }', 'R.spd = 0.0;', 'hd = numOf(u["d"])']) assert.ok(fmc.includes(s), 'Flow.mc ' + s);
  for (const s of ['function trDist(', 'id.equals("dist")', 'm > 0 ? "KM" : ""']) assert.ok(dmc.includes(s), 'Draw.mc ' + s);
});
