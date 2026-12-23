// The watch's state machine (js/watchflow.js, mirrored by garmin/source/Flow.mc): transitions, value stepping, undo,
// prefill, record detection, queue and retry. Usage: node --test tools/watchflow-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { newFlow, handle, SCR, MENU, setAcct, ACCT_MAX, END_ROWS, LIST_LAY, DRAG_ROW, curEx, setNo, doneOf, tplOf, saveOffer, pickRows, restLeft, sent, paired, setSetup, clock, homeItems, homeSub, HOME_FIT, HOME_LAY, homeTop, listItems, recPages, routeInfo, setRoute, NEXT_VER, setRoutes, routeFace, routeNav, setConfig, order, planItem, LAP_SECS, RESUME_MS, RESUME_N, PAUSE_MS, autoPause, ERR_ROW, ERR_MAX, PAUSE_ROWS, PAUSE_CONF, CONF_MS, pausedTime, lastSet, lastParts, lastTxt, keepLast, loading, stepOf, dragRow, DRAG_MENU, SWIPE_ROWS, STD_W, workouts, savedW, VERSION, healthBody, HEALTH_KEYS, DEMO_HEALTH, wheelOn, wheelVals, wheelAt, wheelTitle, WHEEL_TITLE, lastUsed, prefillOf, exGroup, GROUPS, PG_RECENT, EX_GROUP, EX_START, recentIdx, rowsOf, KG_STEP, KG_MAX, REPS_MAX, SEC_STEP, SEC_MAX, STD_OLD, altOf } from '../js/watchflow.js';
import { readFileSync } from 'node:fs';
import { FIELDS, defaults, validate, compact, fieldText, zoneOf, MORE, TOP } from '../js/watchfields.js';

const SETUP = { v: 1, unit: 'kg', rest: 90, ex: [
  { id: 'bench', n: 'Bench press', t: 'w', s: [[75, 8], [80, 7], [80, 8]], b: 110 }, // 1.14.2: last time's last set 80 x 8 (the start of the next session)
  { id: 'squat', n: 'Squat', t: 'w', s: [[100, 5]], b: 120 },
  { id: 'pull', n: 'Pull-ups', t: 'bw', s: [[0, 10]], b: 12 },
  { id: 'curl', n: 'Biceps curls', t: 'w' } ] };
let n = 0; const mk = (o = {}) => newFlow(structuredClone(SETUP), { id: () => 'sess' + (++n), scr: SCR.HOME, last: 'kraft', ...o }); // 24.11.: on the start menu, Strength on top (START = Strength)
const go = (F, evs, t = 1000) => { for (const e of evs) typeof e === 'function' ? e(F, t) : Array.isArray(e) ? handle(F, e[0], t, e[1]) : handle(F, e, t); return F; };
/** 1.14.3: on the exercise list, exercise id as a rider picks it: from a group (or Recent) back to the first step if needed, then its row
 *  there (a workout's item, Recent's not used), else its group, then its row (two taps) */
const pk = id => (F, t = 1000) => {
  assert.equal(F.scr, SCR.PICK, 'pk ' + id + ': on the exercise list'); if (F.pgrp >= 0) handle(F, 'back', t);
  const i = F.setup.ex.findIndex(e => e.id === id); assert.ok(i >= 0, 'pk ' + id + ': known');
  let k = pickRows(F).findIndex(r => r[0] === i);
  if (k < 0) { const g = pickRows(F).findIndex(r => r[0] === -1 - exGroup(F.setup.ex[i])); assert.ok(g >= 0, 'pk ' + id + ': its group'); handle(F, 'item', t, g); k = pickRows(F).findIndex(r => r[0] === i); }
  assert.ok(k >= 0, 'pk ' + id + ': its row'); handle(F, 'item', t, k);
};
/** 1.12.: HOME (ride on top) -> START: the power meter step (nothing found: START = SKIP) -> the heart rate step (none: START) -> READY -> START: riding */
const RIDE_GO = ['start', 'start', 'start', 'start'];

test('start -> picker -> set screen, prefilled from last session', () => {
  const F = mk(); assert.equal(F.scr, SCR.HOME);
  go(F, ['start']); assert.equal(F.scr, SCR.SMODE, '23.11.7: Free and the workouts (the standard ones at least)'); assert.equal(F.start, 1000);
  go(F, ['start']); assert.equal(F.scr, SCR.PICK); assert.deepEqual(listItems(F), ['Legs', 'Back', 'Chest', 'Arms'], '1.14.3: the groups that have exercises (nothing done lately: no Recent)');
  go(F, [['item', 2]]); assert.equal(F.pgrp, GROUPS.indexOf('Chest')); assert.deepEqual(listItems(F), ['Bench press'], 'Chest: its exercises');
  go(F, ['start']); assert.equal(F.scr, SCR.SET); assert.equal(curEx(F).id, 'bench');
  assert.deepEqual([F.kg, F.reps, F.focus, setNo(F)], [80, 8, 0, 1]);
});
test('picker wraps with UP / DOWN and swipes, START or a tap selects', () => {
  const F = go(mk(), ['start', 'start', 'up']); assert.equal(F.sel, 3);
  go(F, ['down', 'swipeUp']); assert.equal(F.sel, 3, '23.11.7: a swipe (no drag events) moves 3 rows, no wrap'); go(F, ['swipeDown']); assert.equal(F.sel, 0);
  go(F, [['item', 1], 'start']); assert.equal(curEx(F).id, 'pull', 'Back, then its first'); assert.equal(F.focus, 1, 'bodyweight starts on reps'); assert.deepEqual([F.kg, F.reps], [0, 10]);
  const G = go(mk(), ['start', 'start', pk('curl')]); assert.equal(curEx(G).id, 'curl'); assert.deepEqual([G.kg, G.reps], [20, 8], 'never done: start values');
});
test('value stepping: 2.5 kg, 10 kg held, reps ±1 / ±5, limits', () => {
  const F = go(mk(), ['start', 'start', pk('bench')]);
  go(F, ['up']); assert.equal(F.kg, 82.5); go(F, ['upHold', 'upHold']); assert.equal(F.kg, 102.5); go(F, ['down', 'down']); assert.equal(F.kg, 97.5);
  go(F, ['start']); assert.equal(F.focus, 1, 'START on the weight: on to the reps'); assert.equal(F.sets.length, 0, 'nothing logged yet');
  go(F, ['up', 'up']); assert.equal(F.reps, 10); go(F, ['downHold']); assert.equal(F.reps, 5);
  go(F, [['focus', 0], 'swipeDown']); assert.equal(F.kg, 95, 'swipe down counts down');
  for (let i = 0; i < 20; i++) handle(F, 'downHold', 1000); assert.equal(F.kg, 0);
  go(F, [['focus', 1]]); for (let i = 0; i < 30; i++) handle(F, 'upHold', 1000); assert.equal(F.reps, 100);
  for (let i = 0; i < 300; i++) handle(F, 'upHold', 1000); go(F, [['focus', 0]]); for (let i = 0; i < 60; i++) handle(F, 'upHold', 1000); assert.equal(F.kg, 500);
});
test('23.11. set screen: touch picks the field, START weight -> reps -> logged, START held switches, DONE logs at once', () => {
  const F = go(mk(), ['start', 'start', pk('bench')]); assert.equal(F.focus, 0);
  go(F, [['focus', 1]]); assert.equal(F.focus, 1, 'tap on the reps'); go(F, [['focus', 0]]); assert.equal(F.focus, 0, 'tap on the weight');
  go(F, ['startHold']); assert.equal(F.focus, 1, 'START held: reps'); go(F, ['startHold']); assert.equal(F.focus, 0, 'and back'); assert.equal(F.scr, SCR.SET);
  go(F, ['start']); assert.equal(F.focus, 1); assert.equal(F.scr, SCR.SET); go(F, ['start']); assert.equal(F.scr, SCR.REST, 'second START logs'); assert.equal(F.sets.length, 1);
  go(F, ['tap']); assert.equal(F.focus, 0, 'next set: weight first again (1.13.2: a tap ends the rest)');
  go(F, ['done']); assert.equal(F.scr, SCR.REST, 'the DONE pill logs from the weight too'); assert.equal(F.sets.length, 2);
  const B = go(mk(), ['start', 'start', pk('pull')]); assert.equal(B.focus, 1); go(B, ['start']); assert.equal(B.scr, SCR.REST, 'bodyweight: one START logs');
  const T = newFlow({ ex: [{ id: 'plank', n: 'Plank', t: 'time' }] }, { scr: SCR.HOME, last: 'kraft' }); go(T, ['start', 'start', pk('plank'), 'startHold']); assert.equal(T.focus, 1, 'timed: only seconds');
});
// 1.14.2 (the owner 18.12.): a tap on the weight / the reps opens the firmware's wheel for it (garmin/source/Wheel.mc); its accept is
// 'setval' [column, value] with the buttons' limits, BACK on it changes nothing (no event at all); the focus stays the tapped one
test('1.14.2 set screen wheel: a tap opens the tapped value\'s wheel, its values, its start, setval clamps like the buttons, cancel changes nothing', () => {
  const F = go(mk(), ['start', 'start', pk('bench')]); assert.equal(curEx(F).id, 'bench'); assert.deepEqual([F.kg, F.reps, F.focus], [80, 8, 0]);
  go(F, [['focus', 1]]); assert.equal(wheelOn(F), 1, 'a tap on the reps: the reps wheel'); go(F, [['focus', 0]]); assert.equal(wheelOn(F), 0, 'on the weight: the weight wheel');
  const kv = wheelVals(F, 0); assert.equal(kv.length, KG_MAX / KG_STEP + 1, '0 .. 500 in 2.5'); assert.deepEqual([kv[0], kv[1], kv.at(-1)], [0, 2.5, 500]);
  assert.ok(kv.every((v, i) => i === 0 || v > kv[i - 1]), 'smallest first'); assert.equal(kv[wheelAt(kv, F.kg)], 80, 'opens on the weight now');
  assert.equal(wheelTitle(F, 0), 'Bench press · kg'); assert.equal(wheelTitle(F, 1), 'Reps');
  const rv = wheelVals(F, 1); assert.equal(rv.length, REPS_MAX); assert.deepEqual([rv[0], rv.at(-1)], [1, 100]); assert.equal(rv[wheelAt(rv, F.reps)], 8);
  go(F, [['setval', [0, 102.5]]]); assert.deepEqual([F.kg, F.focus, F.scr], [102.5, 0, SCR.SET], 'the weight, the focus kept, still the set screen');
  go(F, [['focus', 1], ['setval', [1, 12]]]); assert.deepEqual([F.reps, F.focus, F.kg], [12, 1, 102.5], 'the reps, the weight untouched');
  go(F, [['setval', [0, 9999]]]); assert.equal(F.kg, KG_MAX, 'clamped like the buttons'); go(F, [['setval', [0, -5]]]); assert.equal(F.kg, 0);
  go(F, [['setval', [1, 500]]]); assert.equal(F.reps, REPS_MAX); go(F, [['setval', [1, -3]]]); assert.equal(F.reps, 0);
  go(F, [['setval', [0, 21.256]]]); assert.equal(F.kg, 21.26, 'kg to 0.01 like kgStep'); assert.equal(F.focus, 1, 'setval never moves the focus');
  go(F, [['setval', null], ['setval', [0]], ['setval', [0, null]]]); assert.deepEqual([F.kg, F.reps], [21.26, 0], 'a broken event changes nothing');
  const before = JSON.stringify([F.kg, F.reps, F.focus, F.scr, F.sets.length]); go(F, [['focus', 1]]); /* the wheel opens, BACK on it: no event */
  assert.equal(JSON.stringify([F.kg, F.reps, F.focus, F.scr, F.sets.length]), before, 'cancel = no change');
  go(F, ['up']); assert.equal(F.reps, 1, 'the buttons go on from the wheel\'s value'); go(F, [['focus', 0], 'up']); assert.equal(F.kg, 23.76);
  const G = go(mk(), ['start', 'start', pk('bench')]); go(G, [['setval', [0, 21]]]); const g = wheelVals(G, 0);
  assert.equal(g.length, KG_MAX / KG_STEP + 2, 'a weight off the 2.5 grid gets its own place'); assert.deepEqual(g.slice(8, 11), [20, 21, 22.5]); assert.equal(g[wheelAt(g, 21)], 21);
  go(G, ['back']); assert.equal(G.scr, SCR.PICK); assert.equal(wheelOn(G), -1, 'no wheel off the set screen'); go(G, [['setval', [0, 50]]]); assert.equal(G.kg, 21, 'setval only on the set screen');
});
test('1.14.2 set screen wheel: bodyweight +kg, timed seconds (any tap), a long name only the unit', () => {
  const B = go(mk(), ['start', 'start', pk('pull')]); assert.equal(curEx(B).id, 'pull'); assert.equal(wheelTitle(B, 0), 'Pull-ups · +kg');
  go(B, [['focus', 0]]); assert.equal(wheelOn(B), 0); assert.equal(wheelVals(B, 0)[wheelAt(wheelVals(B, 0), B.kg)], 0, 'BW = 0');
  go(B, [['setval', [0, 10]]]); assert.equal(B.kg, 10);
  const T = newFlow({ ex: [{ id: 'plank', n: 'Plank', t: 'time' }] }, { scr: SCR.HOME, last: 'kraft' }); go(T, ['start', 'start', pk('plank')]);
  go(T, [['focus', 0]]); assert.equal(T.focus, 1, 'timed: a tap anywhere is the seconds'); assert.equal(wheelOn(T), 1); assert.equal(wheelTitle(T, 1), 'Seconds');
  const tv = wheelVals(T, 1); assert.equal(tv.length, SEC_MAX / SEC_STEP); assert.deepEqual([tv[0], tv.at(-1)], [5, 600]); assert.equal(tv[wheelAt(tv, T.reps)], 60);
  go(T, [['setval', [1, 37]]]); assert.equal(T.reps, 37); const t2 = wheelVals(T, 1); assert.deepEqual(t2.slice(6, 9), [35, 37, 40], '37 s: its own place'); assert.equal(t2[wheelAt(t2, 37)], 37);
  go(T, [['setval', [1, 9999]]]); assert.equal(T.reps, SEC_MAX);
  T.holdAt = 1000; assert.equal(wheelOn(T), -1, 'the hold clock running (watch): no wheel'); go(T, [['setval', [1, 20]]]); assert.equal(T.reps, SEC_MAX, 'and its seconds kept');
  const L = newFlow({ ex: [{ id: 'x', n: 'Incline dumbbell press', t: 'w' }] }, { scr: SCR.HOME, last: 'kraft' }); go(L, ['start', 'start', pk('x')]);
  assert.ok('Incline dumbbell press · kg'.length > WHEEL_TITLE); assert.equal(wheelTitle(L, 0), 'kg', 'too long: the unit alone');
});
test('23.11. BACK goes back: set -> exercise list -> another exercise; rest -> list; the list with sets asks before anything is lost', () => {
  const F = go(mk(), ['start', 'start', pk('pull')]); assert.equal(curEx(F).id, 'pull'); go(F, ['done']); assert.equal(F.scr, SCR.REST);
  go(F, ['back']); assert.equal(F.scr, SCR.PICK, 'BACK in the rest: the exercise list'); assert.equal(F.pgrp, PG_RECENT, '1.14.3: in Recent'); assert.equal(listItems(F)[F.sel], 'Pull-ups', 'on the exercise just done');
  go(F, [pk('bench')]); assert.equal(curEx(F).id, 'bench', 'Pull-ups -> Bench press'); go(F, ['back']); assert.equal(F.scr, SCR.PICK, 'BACK on a set: the exercise list'); assert.equal(F.pgrp, GROUPS.indexOf('Chest'), 'its group'); assert.equal(listItems(F)[F.sel], 'Bench press');
  go(F, ['back']); assert.equal(F.scr, SCR.PICK); assert.equal(F.pgrp, -1, '1.14.3: BACK in a group: the groups'); assert.equal(listItems(F)[F.sel], 'Chest', 'on that group');
  assert.equal(F.sets.length, 1, 'nothing lost on the way'); go(F, ['back']); assert.equal(F.scr, SCR.END, 'BACK on the list with sets: the end question'); assert.deepEqual(listItems(F), ['Keep training', 'Finish & save', 'Discard']);
  go(F, ['back']); assert.equal(F.scr, SCR.PICK, 'BACK = keep training'); go(F, ['back', 'back', 'down', 'down', 'start']); assert.equal(F.scr, SCR.END); assert.deepEqual(listItems(F), ['Keep', 'Discard 1 set'], 'Discard asks once more');
  go(F, ['back']); assert.equal(F.scr, SCR.END); assert.ok(!F.endConf); assert.equal(F.sel, 2); go(F, ['start', 'down', 'start']); assert.equal(F.scr, SCR.HOME, 'discarded'); assert.equal(F.queue.length, 0); assert.equal(F.start, 0);
  const G = go(mk(), ['start', 'start', pk('bench'), 'done', 'back', 'back', 'back']); go(G, [['item', 1]]); assert.equal(G.scr, SCR.SUM, 'Finish & save'); assert.equal(G.queue.length, 1); // 1.14.3: BACK x3 = the group, the top list, END
  const H = go(mk(), ['start', 'start', pk('bench'), 'back']); assert.equal(H.scr, SCR.PICK); go(H, ['back', 'back']); assert.equal(H.scr, SCR.SMODE, 'no sets: straight back to the strength list, nothing to ask'); assert.equal(H.start, 0); // 1.14.3: from its group, then the groups
  go(H, ['back']); assert.equal(H.scr, SCR.HOME);
  const K = go(mk(), ['start', 'start', pk('bench'), 'done', 'swipeRight']); assert.equal(K.scr, SCR.PICK, 'swipe right = BACK');
});
test('23.11. lists follow a dragged finger (scroll) without wrapping; swipes step; the summary pages too', () => {
  const F = go(mk(), ['start', 'start']); go(F, [['scroll', 2]]); assert.equal(F.sel, 2); go(F, [['scroll', 9]]); assert.equal(F.sel, 3, 'stops at the end'); go(F, [['scroll', -9]]); assert.equal(F.sel, 0, 'and at the top');
  go(F, ['swipeUp']); assert.equal(F.sel, 3, 'a swipe: 3 rows'); go(F, ['swipeUp']); assert.equal(F.sel, 3, 'clamped'); go(F, ['swipeDown']); assert.equal(F.sel, 0);
  const H = newFlow(structuredClone(SETUP), {}); go(H, [['scroll', 3]]); assert.equal(H.sel, 3, 'the start menu too');
  const S = go(mk(), ['start', 'start', pk('bench'), 'done', 'back', pk('squat'), 'done', 'menu']); go(S, [['item', S.menu.indexOf(MENU.FIN)]]); assert.equal(S.scr, SCR.SUM); assert.equal(S.sel, 0);
  go(S, ['swipeUp']); assert.equal(S.sel, 1, 'swipe up: the next page'); go(S, [['scroll', 5]]); assert.equal(S.sel, 2, 'two exercises: three pages'); go(S, ['down']); assert.equal(S.sel, 0, 'buttons wrap');
});
test('set done -> rest with the rest setting, auto return with a vibration, next set prefilled from the last set', () => {
  const F = go(mk(), ['start', 'start', pk('bench'), 'up']); F.cues = [];
  handle(F, 'done', 1010); assert.equal(F.scr, SCR.REST); assert.deepEqual(F.sets, [{ ex: 'bench', kg: 82.5, reps: 8, t: 10 }]); assert.deepEqual(F.cues, ['set']);
  assert.equal(restLeft(F, 1010), 90); assert.equal(restLeft(F, 1050.2), 50);
  handle(F, 'tick', 1099); assert.equal(F.scr, SCR.REST);
  handle(F, 'tick', 1100); assert.equal(F.scr, SCR.SET); assert.deepEqual(F.cues, ['set', 'pre', 'work'], '1.14.5: the 3-2-1 tick at 1 s (one tick sampled here), then the round\'s work cue'); assert.equal(setNo(F), 2); assert.deepEqual([F.kg, F.reps], [82.5, 8]);
});
test('rest: a tap skips without a cue (1.13.2: START = the pause screen), UP / DOWN ±15 s, BACK goes to the exercise list', () => {
  const F = go(mk(), ['start', 'start', pk('bench'), 'done']); F.cues = [];
  go(F, ['up'], 1000); assert.equal(restLeft(F, 1000), 105); go(F, ['down', 'down'], 1000); assert.equal(restLeft(F, 1000), 75);
  go(F, ['start'], 1000); assert.equal(F.scr, SCR.PAUSE, '1.13.2: START stops the session'); go(F, ['back'], 1000); assert.equal(F.scr, SCR.REST, 'BACK = Resume'); F.cues = [];
  go(F, ['tap'], 1001); assert.equal(F.scr, SCR.SET); assert.deepEqual(F.cues, []);
  go(F, ['done', 'back']); assert.equal(F.scr, SCR.PICK); assert.equal(F.sel, 0); assert.equal(F.restEnd, 0, 'the rest is over');
  go(F, ['start']); assert.equal(F.scr, SCR.SET, 'START on the list: the exercise again'); assert.equal(setNo(F), 3);
});
test('zero reps is not a set', () => { const F = go(mk(), ['start', 'start', pk('bench'), 'start', 'downHold', 'downHold']); F.cues = []; go(F, ['start']); assert.equal(F.scr, SCR.SET); assert.equal(F.sets.length, 0); assert.deepEqual(F.cues, ['error']); });
test('record: flashes when a set beats the stored best and the session so far, once per new high', () => {
  const F = go(mk(), ['start', 'start', pk('bench')]); // bench best e1RM 110
  F.kg = 100; F.reps = 3; go(F, ['done']); assert.equal(F.flash, null, '110 is not more than 110'); assert.ok(!F.sets[0].pr);
  go(F, ['tap']); F.kg = 100; F.reps = 5; F.cues = []; handle(F, 'done', 1000); assert.equal(F.flash.k, 'pr'); assert.ok(F.sets[1].pr); assert.deepEqual(F.cues, ['pr']); // 116.7
  handle(F, 'tap', 1001); assert.equal(F.flash, null, 'first tap clears the flash'); assert.equal(F.scr, SCR.REST);
  F.flash = { k: 'pr', until: 1004 }; handle(F, 'start', 1001); assert.equal(F.flash, null); assert.equal(F.scr, SCR.PAUSE, '1.13.4: START during a PR flash on the rest still pauses'); handle(F, 'back', 1001); assert.equal(F.scr, SCR.REST);
  handle(F, 'tick', 1004); go(F, ['tap'], 1005); F.kg = 100; F.reps = 5; handle(F, 'done', 1006); assert.equal(F.flash, null, 'same again: no flash');
  handle(F, 'tick', 1009.5); assert.equal(F.flash, null);
  const G = go(mk(), ['start', 'start', pk('curl')]); G.kg = 200; G.reps = 1; go(G, ['done']); assert.equal(G.flash, null, 'no stored best: no record');
  const H = go(mk(), ['start', 'start', pk('pull')]); H.reps = 13; go(H, ['start']); assert.equal(H.flash.k, 'pr', 'bodyweight: more reps');
  const K = go(mk(), ['start', 'start', pk('bench')]); K.kg = 110; K.reps = 1; handle(K, 'done', 1000); handle(K, 'tick', 1003); assert.equal(K.flash, null, 'equal is no record');
});
test('menu on BACK hold or swipe left: change exercise, undo, finish', () => {
  const F = go(mk(), ['start', 'start', pk('bench'), 'done', 'tap', 'done']); // two bench sets, resting
  assert.equal(F.sets.length, 2); go(F, ['menu']); assert.equal(F.scr, SCR.MENU); assert.deepEqual(F.menu, [MENU.EX, MENU.UNDO, MENU.FIN, MENU.PAUSE]);
  go(F, ['back']); assert.equal(F.scr, SCR.REST, 'BACK closes the menu'); go(F, ['swipeLeft', 'down', 'start']); // undo
  assert.equal(F.sets.length, 1); assert.equal(F.scr, SCR.SET); assert.deepEqual([F.kg, F.reps], [80, 8]); assert.equal(setNo(F), 2);
  go(F, ['menu', 'start']); assert.equal(F.scr, SCR.PICK); assert.equal(F.pgrp, PG_RECENT, '1.14.3: Change exercise: Recent, on bench'); assert.equal(listItems(F)[F.sel], 'Bench press'); go(F, [pk('squat')]); assert.equal(curEx(F).id, 'squat'); assert.deepEqual([F.kg, F.reps], [100, 5]);
  const G = go(mk(), ['start', 'start', pk('bench'), 'menu']); assert.deepEqual(G.menu, [MENU.EX, MENU.FIN, MENU.PAUSE], 'no undo without sets');
  go(G, ['down', 'start']); assert.equal(G.scr, SCR.HOME, 'finish without sets saves nothing'); assert.equal(G.queue.length, 0);
  const S = go(mk(), ['menu']); assert.deepEqual(S.menu, [MENU.HIST, MENU.CUES, MENU.SYNC, MENU.CONN, MENU.REPAIR], '1.14.0: History & settings (1.14.5: Round cues)'); go(S, ['down', 'down', 'down', 'start']); assert.equal(S.scr, SCR.MENU, 'Connected only says so'); assert.deepEqual(S.out, []);
  go(S, ['up', 'start']); assert.deepEqual(S.out.map(o => o.k), ['setup', 'send']); assert.equal(S.scr, SCR.HOME);
});
test('undo of a set of another exercise goes back to that exercise', () => {
  const F = go(mk(), ['start', 'start', pk('bench'), 'done', 'back', pk('squat')]); assert.equal(curEx(F).id, 'squat');
  go(F, ['menu', 'down', 'start']); assert.equal(curEx(F).id, 'bench'); assert.equal(F.sets.length, 0);
});
test('finish: session into the queue with seconds, summary with heart rate and every set; send ok -> saved', () => {
  const F = mk(); handle(F, 'start', 1000); handle(F, 'start', 1000); handle(F, 'hr', 1000, 95); pk('bench')(F, 1001); handle(F, 'done', 1060); handle(F, 'hr', 1070, 140);
  handle(F, 'tap', 1100); handle(F, 'down', 1100); handle(F, 'done', 1120); handle(F, 'menu', 1200); handle(F, 'down', 1200); handle(F, 'down', 1200); handle(F, 'start', 1300);
  assert.equal(F.scr, SCR.SUM); assert.equal(F.queue.length, 1);
  const q = F.queue[0]; assert.deepEqual(q, { id: q.id, start: 1000, duration: 300, sets: [{ ex: 'bench', kg: 80, reps: 8, t: 60 }, { ex: 'bench', kg: 77.5, reps: 8, t: 120 }], hr: { avg: 118, max: 140 } });
  assert.deepEqual({ ...F.sum, id: 0 }, { id: 0, dur: 300, sets: 2, vol: 1260, exs: 1, prs: 0, st: 'sending', hr: { avg: 118, max: 140 }, ex: [{ id: 'bench', n: 'Bench press', t: 'w', s: [[80, 8, 0], [77.5, 8, 0]] }], at: 1000 });
  assert.deepEqual(F.out.slice(-2), [{ k: 'send' }, { k: 'hist', w: 'sum' }]); assert.ok(F.cues.includes('done'));
  sent(F, q.id, 'ok'); assert.equal(F.sum.st, 'saved'); assert.equal(F.queue.length, 0);
  handle(F, 'start', 1301); assert.equal(F.scr, SCR.SAVEQ, 'done: save it as a workout?'); assert.deepEqual(listItems(F), ['Save as workout', 'No']);
  handle(F, 'start', 1302); assert.equal(F.scr, SCR.HOME); assert.equal(F.sets.length, 0);
  const N = mk(); go(N, ['start', 'start', pk('bench'), 'done', 'menu']); go(N, [['item', N.menu.indexOf(MENU.FIN)]]); assert.equal(N.sum.hr, null, 'no heart rate: none in the summary');
});
test('queue: no phone -> queued and kept, retried later, refused -> dropped', () => {
  const F = go(mk(), ['start', 'start', pk('bench'), 'done', 'menu', 'down', 'down', 'start']); const id = F.queue[0].id;
  sent(F, id, 'retry'); assert.equal(F.sum.st, 'queued'); assert.equal(F.queue.length, 1);
  go(F, ['start', 'down', 'start', 'start', 'start', pk('bench'), 'start', 'done', 'menu', 'down', 'down', 'start']); assert.equal(F.queue.length, 2, 'second session queues behind');
  sent(F, id, 'ok'); assert.deepEqual(F.queue.map(s => s.id), [F.sum.id]); sent(F, F.sum.id, 'drop'); assert.equal(F.queue.length, 0); assert.equal(F.sum.st, 'failed');
  const G = newFlow(SETUP, { queue: [{ id: 'old1' }] }); assert.equal(G.queue.length, 1, 'a stored queue survives a restart');
});
test('pairing: 6 digits with UP / DOWN / START, BACK one digit back, wrong code -> retry, ok -> start + setup', () => {
  const F = newFlow(null, { paired: false }); assert.equal(F.scr, SCR.HOME, '1.14.0: not paired: the start list too'); go(F, ['menu']); assert.deepEqual(F.menu, [MENU.HIST, MENU.CUES, MENU.PAIR]); go(F, ['down', 'down', 'start']); assert.equal(F.scr, SCR.PAIR);
  go(F, ['up', 'up', 'start', 'down', 'start', 'start', 'back', 'up', 'start', 'start', 'start', 'up']);
  assert.deepEqual(F.pair.d, [2, 9, 1, 0, 0, 1]); assert.equal(F.pair.i, 5);
  go(F, [['focus', 0], 'up', ['focus', 5], 'start']); assert.equal(F.pair.st, 'sending'); assert.deepEqual(F.out.at(-1), { k: 'pair', code: '391001' });
  go(F, ['up']); assert.equal(F.pair.d[5], 1, 'no input while sending');
  paired(F, false); assert.equal(F.pair.st, 'fail'); go(F, ['up']); assert.equal(F.pair.st, 'enter'); assert.equal(F.pair.d[5], 2);
  go(F, ['start']); paired(F, true, SETUP); assert.equal(F.scr, SCR.HOME, 'paired: the start menu'); assert.ok(F.paired); assert.deepEqual(F.out.slice(-2).map(o => o.k), ['setup', 'send']);
  const G = newFlow(null, { paired: false }); go(G, ['menu', 'down', 'down', 'start', 'back']); assert.equal(G.scr, SCR.MENU, '1.14.0: BACK on the code: History & settings'); go(G, ['back']); assert.equal(G.scr, SCR.HOME); go(G, ['back']); assert.deepEqual(G.out, [{ k: 'exit' }]);
  const H = mk(); go(H, ['start']); assert.equal(H.scr, SCR.SMODE); const E = newFlow({ ex: [] }, { scr: SCR.HOME, last: 'kraft' }); go(E, ['start']); assert.equal(E.scr, SCR.SMODE, 'empty setup: the standard workouts are there'); go(E, ['start']); assert.equal(E.scr, SCR.PICK, 'Free: the list (loading)'); assert.ok(loading(E)); assert.deepEqual(E.out, [{ k: 'setup' }]); setSetup(E, structuredClone(SETUP)); assert.ok(!loading(E)); assert.deepEqual(listItems(E), ['Legs', 'Back', 'Chest', 'Arms'], 'it fills when the setup comes (1.14.3: its groups)');
});
test('glance opens the app; new setup keeps the current exercise; clock', () => {
  const F = mk(); F.scr = SCR.GLANCE; go(F, ['tap']); assert.equal(F.scr, SCR.HOME); F.sel = 0;
  go(F, ['start', 'start', pk('squat')]); setSetup(F, { ex: [SETUP.ex[1], SETUP.ex[0]], rest: 60 }); assert.equal(curEx(F).id, 'squat'); assert.equal(F.cur, 0);
  assert.equal(clock(65), '1:05'); assert.equal(clock(3725), '1:02:05');
});

/* ---- 18.11.: start menu, run / ride / other recording, route page, segment popup, workouts ---- */
const CFG = () => compact({ ...defaults(), more: ['Basketball', 'Yoga'], workouts: [{ id: 'w1', name: 'Push day', items: [{ ex: 'bench', sets: 2, reps: 6, kg: 85, rest: 120 }, { ex: 'curl', sets: 1, reps: 12, kg: 0, rest: 45 }, { ex: 'plank', sets: 1, reps: 60, kg: 0, rest: 0 }] }] });
const fl = (o = {}) => newFlow({ ...structuredClone(SETUP), ex: [...structuredClone(SETUP.ex), { id: 'plank', n: 'Plank', t: 'time' }], top: ['squat', 'curl'], recent: ['pull'] }, { id: () => 'x' + (++n), cfg: CFG(), ...o });
const move = (F, secs, v, x = {}, t0 = 2000) => { for (let i = 0; i < secs; i++) handle(F, 'sample', t0 + i, { v, hr: 150, cad: 170, pw: 240, up: .1, ...x }); return F; };
test('start menu layout: all four rows at once, 64 px touch rows on 416 px, nothing outside the round screen', () => {
  assert.equal(HOME_FIT, 4); for (let sel = 0; sel < 4; sel++) assert.equal(homeTop(sel, 4), 0, 'four entries never scroll');
  assert.equal(homeTop(5, 7), 2, 'a longer list keeps the selection on the last row'); assert.equal(homeTop(6, 7), 3);
  const L = HOME_LAY, r = L.h / 2, half = L.w / 2 - r; assert.ok(L.dy * 416 >= 64, `row step ${L.dy * 416} px`); assert.ok(L.h * 280 >= 32);
  for (let i = 0; i < HOME_FIT; i++) { const y = L.y0 + i * L.dy - .5; // the pill: a rect with half-circle ends; its farthest point from the centre
    assert.ok(Math.hypot(half, Math.abs(y)) + r <= .5 - .02, `row ${i} pill inside the circle`);
    const yt = Math.abs(y) + r, hw = Math.sqrt(.25 - yt * yt); assert.ok(.25 - .045 >= .5 - hw && .33 + .45 <= .5 + hw, `row ${i}: icon and text inside the circle at the pill edge`); }
  assert.ok(L.y0 - L.dy / 2 > L.logo + .02 && L.y0 + (HOME_FIT - .5) * L.dy < L.pts - .02, 'logo and week points clear of the rows');
  const hp = Math.sqrt(.25 - (L.pts - .5 + .03) ** 2); assert.ok(hp * 2 > .5, 'the points line has room at its y');
});
test('start menu: run, ride, indoor trainer, strength, more with the last used on top; BACK leaves the app', () => {
  const F = fl(); assert.equal(F.scr, SCR.HOME); assert.deepEqual(listItems(F), ['Run', 'Ride', 'Indoor trainer', 'Strength', 'More', 'History & settings'], '1.14.0: the sports, More, History & settings');
  const G = fl({ last: 'kraft' }); assert.deepEqual(homeItems(G), ['kraft', 'run', 'ride', 'trainer', 'more', 'set']); go(G, ['start']); assert.equal(G.scr, SCR.SMODE, '24.11.: Strength opens the choice at once (no ready screen)'); assert.ok(G.start > 0, 'the session clock runs');
  go(G, ['back']); assert.equal(G.scr, SCR.HOME); go(G, ['up']); assert.equal(G.sel, 5, 'wraps'); go(G, ['swipeDown']); assert.equal(G.sel, 2, 'a swipe: 3 rows'); go(G, ['up', 'up']); assert.equal(G.sel, 0);
  go(G, ['swipeRight']); assert.equal(G.scr, SCR.HOME); assert.ok(!G.out.some(o => o.k === 'exit'), '1.13.6: a swipe right never leaves the app');
  go(G, ['back']); assert.deepEqual(G.out.at(-1), { k: 'exit' });
  assert.deepEqual(homeItems(fl({ last: 'trainer' })).slice(0, 2), ['trainer', 'run'], 'the trainer used last is on top');
  go(F, [['item', 4]]); assert.equal(F.scr, SCR.MORE); assert.deepEqual(listItems(F), ['Basketball', 'Yoga']); go(F, ['back']); assert.equal(F.scr, SCR.HOME);
  go(F, ['menu']); assert.equal(F.scr, SCR.MENU); assert.deepEqual(F.menu, [MENU.HIST, MENU.CUES, MENU.SYNC, MENU.CONN, MENU.REPAIR]); go(F, ['back']); assert.equal(F.scr, SCR.HOME);
  go(F, [['item', 5]]); assert.equal(F.scr, SCR.MENU, '1.14.0: the History & settings row opens it'); go(F, ['back']); assert.equal(F.scr, SCR.HOME); assert.equal(F.sel, 5, 'back on its row');
  assert.deepEqual(homeItems(fl({ last: 'more' })), ['run', 'ride', 'trainer', 'kraft', 'more', 'set'], '1.14.0: More stays the last sport row');
});
test('run: ready, data pages from the config, values tick, UP / DOWN switch pages, no auto lap (1.13.4), BACK = lap banner', () => {
  const F = fl(); go(F, ['start']); assert.equal(F.scr, SCR.READY); assert.equal(F.sp, 'run');
  go(F, ['back']); assert.equal(F.scr, SCR.HOME); go(F, ['start']); handle(F, 'start', 2000); assert.equal(F.scr, SCR.REC); assert.deepEqual(F.cues, ['start']); assert.equal(F.last, 'run');
  assert.deepEqual(recPages(F), [['pace', 'dist', 'time', 'hr'], ['lapPace', 'lapDist', 'avgPace', 'hrZone']], 'no route loaded: no route page');
  move(F, 300, 3.125); const R = F.rec; assert.equal(R.t, 300); assert.equal(R.d, 937.5);
  assert.deepEqual(['pace', 'dist', 'time', 'hr', 'avgPace', 'hrZone', 'cadence', 'climb'].map(k => fieldText(k, R, 0)), ['5:20', '0.94', '5:00', '150', '5:20', 'Z3', '170', '30']);
  F.cues = []; move(F, 3000, 3.125, {}, 2300); assert.equal(F.rec.laps.length, 0, '1.13.4: no auto lap, not at 1 km, not at 10 km'); assert.equal(F.flash, null); assert.deepEqual(F.cues, []);
  handle(F, 'back', 5300); assert.equal(F.rec.laps.length, 1, 'BACK = a lap'); assert.equal(F.flash.k, 'lap'); assert.equal(F.flash.n, 1); assert.deepEqual(F.cues, ['lap']);
  assert.equal(fieldText('lapDist', F.rec, 0), '0.00', 'lap distance starts again'); assert.equal(fieldText('lapTime', F.rec, 0), '0:00');
  handle(F, 'tick', 5300 + LAP_SECS); assert.equal(F.flash, null, 'the banner goes after 5 s');
  go(F, ['down']); assert.equal(F.rec.pg, 1); go(F, ['down']); assert.equal(F.rec.pg, 0, 'wraps'); go(F, ['swipeUp']); assert.equal(F.rec.pg, 1, 'swipe up = next page');
  go(F, ['back']); assert.equal(F.rec.laps.length, 2, 'BACK = manual lap'); assert.ok(F.flash);
  go(F, ['back']); assert.equal(F.rec.laps.length, 2, 'BACK while the lap banner shows only closes it (garmin/tests/ZzPauseTest.mc pauseBackLap)'); assert.equal(F.flash, null);
});
test('1.13.2 pause list: START stops, Resume / Save / Discard (asks: Keep / Discard), BACK = Resume; auto pause stops the clock on the bike', () => {
  const F = fl(); go(F, ['start', 'start']); move(F, 60, 3); F.cues = [];
  go(F, ['start']); assert.equal(F.scr, SCR.PAUSE); assert.equal(F.rec.st, 'pause'); assert.deepEqual(F.cues, ['stop']); assert.equal(pausedTime(F), 60);
  assert.deepEqual(listItems(F), PAUSE_ROWS); assert.deepEqual(PAUSE_ROWS, ['Resume', 'Save', 'Discard']); assert.equal(F.sel, 0, 'Resume selected');
  move(F, 30, 3); assert.equal(F.rec.t, 60, 'paused: nothing counts'); go(F, ['back']); assert.equal(F.scr, SCR.REC, 'BACK = Resume'); assert.equal(F.rec.st, 'run');
  go(F, ['start']); go(F, ['start']); assert.equal(F.scr, SCR.REC, 'START, START: paused and resumed');
  go(F, ['start', 'swipeRight']); assert.equal(F.scr, SCR.REC, 'a swipe right is BACK: Resume');
  go(F, ['start', 'down', 'start']); assert.equal(F.scr, SCR.RSUM, 'Save: saved at once'); assert.equal(F.rsum.t, 60); assert.equal(Math.round(F.rsum.d), 180); assert.deepEqual(F.out.slice(-2).map(o => o.k), ['saveAct', 'hist'], 'the native save first, then the history'); assert.equal(F.rec, null); assert.equal(F.cues.at(-1), 'done');
  go(F, ['start']); assert.equal(F.scr, SCR.HOME);
  const G = fl({ last: 'ride' }); go(G, RIDE_GO); assert.equal(G.sp, 'ride'); assert.deepEqual(recPages(G)[0], ['time', 'power3s', 'speed', 'hr', 'dist'], '1.12.: the new main page');
  move(G, 40, 9); move(G, 20, .3, {}, 2040); assert.equal(G.rec.t, 40, 'auto pause below 0.7 m/s'); assert.ok(G.rec.auto); assert.equal(G.scr, SCR.REC, 'auto pause is not the pause screen'); move(G, 1, 9, {}, 2060); assert.equal(G.rec.t, 40, '1.13.4: one fast sample does not resume'); assert.ok(G.rec.auto); move(G, RESUME_N - 1, 9, {}, 2061); assert.ok(!G.rec.auto, 'RESUME_N in a row resume'); assert.equal(G.rec.t, 41, 'the sample that resumes counts');
  assert.equal(fieldText('speed', G.rec, 0), '32.4'); assert.equal(fieldText('power3s', G.rec, 0), '240'); assert.equal(fieldText('np', G.rec, 0), '240'); assert.equal(fieldText('avgPower', G.rec, 0), '240');
  go(G, ['start', 'up', 'start']); assert.equal(G.scr, SCR.PAUSE, 'Discard (UP wraps to it) asks first'); assert.ok(G.pz.conf); assert.deepEqual(listItems(G), PAUSE_CONF); assert.equal(G.sel, 0, 'Keep selected');
  go(G, ['back']); assert.ok(!G.pz.conf, 'BACK: Keep'); assert.equal(G.scr, SCR.PAUSE); assert.deepEqual(listItems(G), PAUSE_ROWS); assert.ok(G.rec);
  go(G, [['item', 2], 'start']); assert.equal(G.scr, SCR.PAUSE, 'START on Keep: kept'); assert.ok(!G.pz.conf); assert.equal(G.sel, 0);
  go(G, [['item', 2], 'down', 'start']); assert.equal(G.scr, SCR.HOME, 'Discard, Discard: gone'); assert.equal(G.rec, null); assert.ok(!G.out.some(o => o.k === 'saveAct'));
});
test('1.13.4 auto pause: pauses at once below PAUSE_MS; an arm-move blip of 1 or 2 s does not resume, riding resumes after RESUME_N s; nothing else changes', () => {
  assert.ok(RESUME_MS >= 2 * PAUSE_MS && RESUME_N === 3, 'a clear gap between pause and resume, three samples in a row');
  const R = { auto: false, mv: 0 };
  autoPause(R, true, 5); assert.ok(!R.auto); autoPause(R, true, .5); assert.ok(R.auto, 'below PAUSE_MS: paused at once');
  for (const v of [2.4, 0, 2.4, 2.4, .2, 1.4, 1.4, 1.4]) { autoPause(R, true, v); assert.ok(R.auto, `a blip (${v}) does not resume`); }
  autoPause(R, true, 4); autoPause(R, true, 4); assert.ok(R.auto); autoPause(R, true, 4); assert.ok(!R.auto && R.mv === 0, 'the third sample in a row resumes');
  autoPause(R, false, 0); assert.ok(!R.auto, 'switched off: never paused');
  const G = fl({ last: 'ride' }); go(G, RIDE_GO); move(G, 40, 9); const d0 = G.rec.d; move(G, 10, 0, {}, 2040); assert.ok(G.rec.auto); assert.equal(G.rec.t, 40);
  move(G, 1, 2.5, {}, 2050); move(G, 2, 0, {}, 2051); move(G, 2, 3, {}, 2053); move(G, 1, .4, {}, 2055);
  assert.ok(G.rec.auto, 'arm moves of 1 and 2 s at a stop: still paused'); assert.equal(G.rec.t, 40, 'no seconds counted'); assert.equal(G.rec.d, d0, 'no metres counted');
  move(G, 3, 9, {}, 2056); assert.ok(!G.rec.auto, 'riding: resumed within 3 s'); assert.equal(G.rec.t, 41); assert.equal(G.rec.d, d0 + 9);
  move(G, 30, 9, {}, 2059); assert.equal(G.rec.t, 71); assert.equal(G.rec.d, d0 + 31 * 9, 'then every second counts as before'); assert.equal(G.rec.laps.length, 0, 'no auto lap');
  const H = fl(); go(H, ['start', 'start']); move(H, 20, .2); assert.ok(!H.rec.auto && H.rec.t === 20, 'a run without auto pause (the default) counts standing too');
  const mc = readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8'), fm = readFileSync(new URL('../garmin/source/Fields.mc', import.meta.url), 'utf8');
  assert.match(mc, new RegExp(`const RESUME_MS = ${RESUME_MS};`)); assert.match(mc, new RegExp(`const RESUME_N = ${RESUME_N};`)); assert.match(mc, /function autoPause\(R as Rec, on as Boolean, v as Float\)/);
  assert.ok(!/flag\("lap"\)|lapM\(/.test(mc), 'Monkey C: no auto lap'); assert.ok(!/"lap" =>/.test(fm), 'Monkey C: no "lap" flag in the built-in config');
  assert.match(mc, /const ERR_ROW = "Error: ";/); assert.match(mc, new RegExp(`const ERR_MAX = ${ERR_MAX};`));
});
test('1.13.4 the crash guard\'s last error: the first row of the start menu, START on it clears it (errClr); at most ERR_MAX characters', () => {
  const F = fl({ err: 'onTick: UnexpectedTypeException ' + 'x'.repeat(100) }); assert.equal(F.err.length, ERR_MAX);
  go(F, ['menu']); assert.equal(F.scr, SCR.MENU); assert.equal(F.menu.length, 6); assert.ok(F.menu[5].startsWith(ERR_ROW + 'onTick: Unexpected'), '1.14.0: the error row last'); assert.deepEqual(F.menu.slice(0, 5), [MENU.HIST, MENU.CUES, MENU.SYNC, MENU.CONN, MENU.REPAIR]);
  go(F, [['item', 5]]); assert.equal(F.err, ''); assert.equal(F.scr, SCR.HOME); assert.deepEqual(F.out.at(-1), { k: 'errClr' });
  go(F, ['menu']); assert.deepEqual(F.menu, [MENU.HIST, MENU.CUES, MENU.SYNC, MENU.CONN, MENU.REPAIR], 'read: gone');
  const G = fl({ err: 42 }); assert.equal(G.err, '', 'not a text: none');
});
test('1.13.2 BACK on a recording is a lap and never ends anything; START after a lap (its banner) still stops; no hold to finish', () => {
  const F = fl(); go(F, ['start', 'start']); move(F, 60, 3);
  for (let i = 0; i < 5; i++) go(F, ['back']); assert.equal(F.scr, SCR.REC, 'BACK five times: still recording'); assert.ok(F.rec.laps.length >= 1);
  go(F, ['menu', 'swipeLeft']); assert.equal(F.scr, SCR.REC, 'BACK held / MENU / swipe left: nothing');
  go(F, ['back']); assert.ok(F.flash || F.rec.lpg, 'a lap shows'); go(F, ['start']); assert.equal(F.scr, SCR.PAUSE, 'START during the lap banner stops at once'); assert.equal(F.flash, null);
  handle(F, 'tick', 1010); handle(F, 'tick', 1100); assert.equal(F.scr, SCR.PAUSE, 'nothing ends by itself on the pause screen');
});
test('1.13.2 the pause screen drops taps for CONF_MS after it opens or changes step; a tap on Discard always asks', () => {
  const F = fl(); go(F, ['start', 'start']); move(F, 30, 3); F.ms = 10000; go(F, ['start']); assert.equal(F.pz.ms, 10000);
  handle(F, 'item', 1000, [2, 10000 + CONF_MS - 1]); assert.equal(F.pz.conf, false, 'a tap right after the pause: dropped'); assert.equal(F.scr, SCR.PAUSE);
  handle(F, 'item', 1000, [2, 10000 + CONF_MS]); F.ms = 10800; assert.ok(F.pz.conf, 'later: taken; Discard asks (never discards at once)'); assert.ok(F.rec);
  const t = F.pz.ms; handle(F, 'item', 1000, [1, t + CONF_MS - 1]); assert.ok(F.rec, 'a second tap on the confirm\'s Discard within CONF_MS: dropped'); assert.equal(F.scr, SCR.PAUSE);
  handle(F, 'item', 1000, [1, t + CONF_MS]); assert.equal(F.scr, SCR.HOME, 'then it discards'); assert.equal(F.rec, null);
});
/** the four recording modes on the watch, each brought to its recording state; returns [flow, what resumes] */
const MODES4 = {
  run: () => { const F = fl(); go(F, ['start', 'start']); move(F, 30, 3); return [F, SCR.REC]; },
  ride: () => { const F = fl({ last: 'ride' }); go(F, RIDE_GO); move(F, 30, 9); return [F, SCR.REC]; },
  more: () => { const F = fl({ last: 'more' }); go(F, [['item', 4], 'start', 'start']); assert.equal(F.sp, 'other'); move(F, 30, 0); return [F, SCR.REC]; },
  strength: () => { const F = fl({ last: 'kraft' }); go(F, ['start', 'start', pk('pull')]); assert.equal(F.scr, SCR.SET); go(F, ['done']); assert.equal(F.scr, SCR.REST); return [F, SCR.REST]; },
  workout: () => { const F = fl({ last: 'kraft' }); go(F, ['start', 'down', 'start']); assert.ok(F.plan); go(F, ['done']); assert.equal(F.scr, SCR.REST); return [F, SCR.REST]; },
};
/** run / ride / more: START; strength: START on the rest, or the menu's Pause (alt) */
const doPause = (F, t = 1000, alt = false) => { if (F.rec || !alt) handle(F, 'start', t); else { handle(F, 'menu', t); handle(F, 'item', t, F.menu.indexOf(MENU.PAUSE)); } };
for (const [k, mk4] of Object.entries(MODES4)) test(`1.13.2 pause in every mode (${k}): the same list; resume, save, discard with Keep / Discard`, () => {
  let [F, back] = mk4(); const strength = !F.rec;
  doPause(F, 1000); assert.equal(F.scr, SCR.PAUSE); assert.equal(F.cues.at(-1), 'stop'); assert.deepEqual(listItems(F), PAUSE_ROWS);
  if (strength) { const left = F.restEnd - 1000; handle(F, 'tick', 1000 + 500); assert.equal(F.scr, SCR.PAUSE, 'the rest does not run out while paused');
    handle(F, 'start', 1500); assert.equal(F.scr, back, 'Resume: where it was'); assert.equal(F.restEnd - 1500, left, 'the rest goes on from where it stopped'); assert.equal(F.pauseT, 500, 'the session clock stopped');
    doPause(F, 1500, true); assert.equal(F.scr, SCR.PAUSE, 'the menu\'s Pause: the same screen'); assert.deepEqual(listItems(F), PAUSE_ROWS); handle(F, 'back', 1500); assert.equal(F.scr, back); }
  else { move(F, 20, 3, {}, 1100); const t = F.rec.t; handle(F, 'start', 1200); assert.equal(F.scr, back); assert.equal(F.rec.t, t, 'nothing counted while paused'); }
  doPause(F, 2000); handle(F, 'down', 2000); handle(F, 'down', 2000); handle(F, 'start', 2000); assert.ok(F.pz.conf, 'Discard: confirm');
  handle(F, 'tick', 2014); assert.equal(F.scr, SCR.PAUSE, 'nothing ends by itself'); handle(F, 'start', 2014); assert.ok(!F.pz.conf, 'Keep');
  handle(F, 'down', 2020); handle(F, 'start', 2020);
  if (strength) { assert.equal(F.scr, SCR.SUM, 'Save: the session is saved'); assert.equal(F.queue.length, 1); assert.equal(F.queue[0].duration, 500, 'its time without the pauses (1000 to 2000, 500 s of it paused)'); }
  else { assert.equal(F.scr, SCR.RSUM, 'Save: saved'); assert.deepEqual(F.out.slice(-2).map(o => o.k), ['saveAct', 'hist']); }
  [F] = mk4(); doPause(F, 3000); handle(F, 'item', 3000, 2); assert.ok(F.pz.conf, 'Discard asks'); handle(F, 'item', 3000, 1);
  assert.equal(F.scr, SCR.HOME, 'discarded'); assert.equal(F.rec, null); assert.equal(F.queue.length, 0); assert.ok(!F.out.some(o => o.k === 'saveAct'));
});
test('route page: only with a route and the switch on; position, distance left, next turn', () => {
  const F = fl(); go(F, ['start', 'start']); assert.equal(routeInfo(F), null); assert.equal(recPages(F).length, 2, 'an older watch\'s form, no route: no route page');
  setRoute(F, { name: 'Loop', len: 5000, pts: [[0, 0], [1, 1]], turns: [{ at: 800, dir: 'L', txt: 'Main St' }, { at: 2600, dir: 'R' }] });
  assert.equal(recPages(F).length, 3); assert.equal(recPages(F)[2], 'route'); move(F, 250, 3.2);
  const ri = routeInfo(F); assert.ok(Math.abs(ri.pos - .16) < 1e-9 && Math.abs(ri.left - 4200) < 1e-6 && ri.turn.dir === 'R' && Math.abs(ri.turn.in - 1800) < 1e-6, JSON.stringify(ri));
  move(F, 200, 3.2, {}, 2250); move(F, 2000, 3.2, {}, 2450); assert.equal(routeInfo(F).turn, null); assert.equal(routeInfo(F).pos, 1); assert.equal(routeInfo(F).left, 0);
  const D = defaults(); D.sports.run.scr = D.sports.run.scr.filter(x => x.f[0] !== 'map');
  const G = fl(); setConfig(G, compact(D, null, NEXT_VER)); setRoute(G, F.route); go(G, ['start', 'start']); assert.equal(recPages(G).length, 2, 'no map screen: no route page');
  const H = fl(); setConfig(H, compact(defaults(), null, NEXT_VER)); go(H, ['start', 'start']); assert.equal(recPages(H)[2], 'map', '1.12.2: the map screen (the track) also without a route');
  setRoute(H, F.route); assert.equal(recPages(H)[2], 'map', 'with a route it shows the route'); assert.equal(recPages(H).length, 3);
});
test('segment popup: warning, live delta, result for 5 s; BACK closes it first; switched off = nothing', () => {
  const F = fl({ last: 'ride' }); go(F, RIDE_GO); F.cues = [];
  handle(F, 'seg', 3000, { k: 'warn', name: 'Col climb', len: 2400, eta: 30 }); assert.equal(F.seg.k, 'warn'); assert.deepEqual(F.cues, ['seg']);
  handle(F, 'seg', 3005, { k: 'warn', name: 'Col climb', len: 2400, eta: 25 }); assert.equal(F.seg.eta, 25); assert.deepEqual(F.cues, ['seg'], 'one cue per stage');
  handle(F, 'seg', 3030, { k: 'live', name: 'Col climb', len: 2400, done: 300, delta: -4, need: 10.6 }); assert.equal(F.seg.k, 'live'); assert.equal(F.cues.length, 2);
  go(F, ['back']); assert.ok(F.seg.hide); assert.equal(F.rec.laps.length, 0, 'BACK closed the popup, no lap');
  handle(F, 'seg', 3031, { k: 'live', name: 'Col climb', len: 2400, done: 310, delta: -3, need: 10.6 }); assert.ok(F.seg.hide, 'stays closed while live');
  handle(F, 'seg', 3200, { k: 'end', name: 'Col climb', len: 2400, time: 241, delta: -5, pr: true }); assert.ok(!F.seg.hide); assert.equal(F.cues.at(-1), 'pr');
  handle(F, 'tick', 3204); assert.ok(F.seg); handle(F, 'tick', 3205); assert.equal(F.seg, null, 'result for 5 s');
  const G = fl(); setConfig(G, compact({ ...defaults(), sports: { ...defaults().sports, run: { ...defaults().sports.run, segWarn: false, vibrate: false } } })); go(G, ['start', 'start']);
  handle(G, 'seg', 3000, { k: 'warn', name: 'x', len: 1, eta: 30 }); assert.equal(G.seg, null); assert.deepEqual(G.cues, [], 'vibration off: no cues while recording');
  const H = fl(); handle(H, 'seg', 3000, { k: 'warn', name: 'x', len: 1, eta: 30 }); assert.equal(H.seg, null, 'not recording: nothing');
});
test('more: the sports from the phone, one fixed page, no route', () => {
  const F = fl(); setRoute(F, { len: 1000, pts: [[0, 0], [1, 1]] }); go(F, [['item', 4], 'down', 'start']); assert.equal(F.scr, SCR.READY); assert.deepEqual([F.sp, F.type], ['other', 'Yoga']);
  go(F, ['back']); assert.equal(F.scr, SCR.MORE); go(F, ['start', 'start']); assert.equal(F.scr, SCR.REC); assert.deepEqual(recPages(F), [['hr', 'time', 'clock', 'kcal']]);
  move(F, 600, 0); assert.equal(F.rec.t, 600, 'no auto pause for other sports'); assert.equal(fieldText('time', F.rec, 0), '10:00'); assert.ok(F.rec.kcal > 50);
  assert.equal(F.last, 'more'); go(F, ['start', 'down', 'start', 'start']); assert.deepEqual(homeItems(F)[4], 'more', '1.14.0: More stays after the sports');
  const E = newFlow(null, { cfg: { ...CFG(), more: [] } }); go(E, [['item', 4]]); assert.equal(E.scr, SCR.MORE); go(E, ['start']); assert.equal(E.scr, SCR.MORE, 'empty list: nothing to start'); go(E, ['back']); assert.equal(E.scr, SCR.HOME);
});
test('strength: Exercises or a saved workout in one list; free = recent, then top 20, then the rest', () => {
  const F = fl({ last: 'kraft' }); go(F, ['start']); assert.equal(F.scr, SCR.SMODE); assert.deepEqual(listItems(F), ['Free session', 'Free', 'Push day', 'Pull day', 'Leg day', 'Upper body', 'Lower body', 'Full body', 'One-arm pull-up', 'One-arm push-up'], '23.11.7: the saved Push day hides the standard one');
  go(F, ['start']); assert.equal(F.scr, SCR.PICK); assert.deepEqual(listItems(F), ['Recent', 'Legs', 'Back', 'Chest', 'Arms', 'Core'], '1.14.3: Recent, then the groups that have exercises');
  go(F, ['start']); assert.equal(F.pgrp, PG_RECENT); assert.deepEqual(listItems(F), ['Pull-ups'], 'Recent: done lately');
  go(F, ['back', ['item', 2]]); assert.deepEqual(listItems(F), ['Pull-ups'], 'Back: the same exercise in its group'); go(F, ['back']); assert.equal(listItems(F)[F.sel], 'Back', 'BACK: on its group');
  go(F, [pk('pull')]); assert.equal(curEx(F).id, 'pull'); go(F, ['done', 'back']); assert.equal(F.scr, SCR.PICK); assert.equal(F.pgrp, PG_RECENT); assert.equal(listItems(F)[F.sel], 'Pull-ups', 'the list opens on the current exercise (in Recent)');
  go(F, ['start']); assert.equal(curEx(F).id, 'pull', 'one START: the same exercise again');
  const G = mk(); go(G, ['start']); assert.equal(G.scr, SCR.SMODE, '23.11.7: no saved workouts: still the list (Free + the standard ones)'); assert.equal(listItems(G).length, 10); assert.equal(G.sel, 1, '1.14.0: on Exercises (Free); Free session one up');
  assert.deepEqual(order({ ex: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], top: ['c', 'zz'], recent: ['b'] }), [1, 2, 0]);
  const S = fl({ last: 'kraft' }); go(S, ['start', 'back']); assert.equal(S.scr, SCR.HOME, 'BACK on the choice: the start menu, Strength on top'); assert.equal(S.start, 0); assert.equal(listItems(S)[S.sel], 'Strength');
  const T = fl({ last: 'kraft' }); go(T, ['start', 'start', 'back']); assert.equal(T.scr, SCR.SMODE, 'BACK on the exercises without sets: the choice again (workouts or exercises)'); assert.equal(T.start, 0);
  assert.equal(T.sel, 1); handle(T, 'item', 2000, 2); assert.equal(T.start, 2000, 'a new start'); assert.ok(T.plan);
});
test('workout: guided set by set with its kg, reps and rest, next exercise, timed plank, done at the end', () => {
  const F = fl({ last: 'kraft' }); go(F, ['start']); assert.equal(F.scr, SCR.SMODE);
  handle(F, 'item', 5000, 2); assert.equal(F.scr, SCR.SET); assert.equal(curEx(F).id, 'bench'); assert.deepEqual([F.kg, F.reps, setNo(F)], [80, 8, 1], '1.14.2: the last used numbers (last time 80 x 8), not the plan\'s 85 x 6'); assert.equal(F.start, 1000, 'the session started on the strength screen');
  handle(F, 'done', 5060); assert.equal(F.scr, SCR.REST); assert.equal(F.restLen, 120, 'rest from the workout'); assert.deepEqual(F.plan, { w: 0, i: 0, on: true, skip: [] }); assert.equal(F.sets[0].pi, 0);
  handle(F, 'tick', 5180); assert.equal(F.scr, SCR.SET); assert.deepEqual([curEx(F).id, F.kg, F.reps, setNo(F)], ['bench', 80, 8, 2]);
  go(F, ['down']); handle(F, 'done', 5200); assert.equal(F.sets.at(-1).kg, 77.5); handle(F, 'tap', 5201); assert.equal(curEx(F).id, 'curl', 'next exercise after its sets');
  assert.deepEqual([F.kg, F.reps, setNo(F)], [20, 12, 1], 'no kg in the plan: from history, else a start value'); assert.deepEqual(planItem(F), ['curl', 1, 12, 0, 45]);
  go(F, ['menu']); assert.deepEqual(F.menu, [MENU.EX, MENU.SKIP, MENU.UNDO, MENU.FIN, MENU.PAUSE]); go(F, ['down', 'down', 'start']); assert.equal(curEx(F).id, 'bench', 'undo goes back into the plan');
  assert.deepEqual([setNo(F), F.kg], [2, 77.5]); handle(F, 'done', 5300); handle(F, 'tap', 5301);
  handle(F, 'done', 5350); assert.equal(F.restLen, 45); handle(F, 'tap', 5351);
  assert.equal(curEx(F).id, 'plank'); assert.equal(curEx(F).t, 'time'); assert.equal(F.focus, 1); assert.equal(F.reps, 60); go(F, ['up']); assert.equal(F.reps, 65, 'seconds in 5 s steps');
  handle(F, 'start', 5420); assert.equal(F.scr, SCR.SUM, 'the last planned set ends the workout'); assert.equal(F.queue.at(-1).sets.length, 4); assert.deepEqual(F.queue.at(-1).sets.at(-1), { ex: 'plank', kg: 0, reps: 65, t: 4420 });
  assert.equal(F.saveq, null, 'done as planned: no question'); go(F, ['start']); assert.equal(F.scr, SCR.HOME);
  const G = fl({ last: 'kraft' }); go(G, ['start', 'down', 'start', 'menu']); go(G, ['down', 'start']); assert.equal(curEx(G).id, 'curl', 'skip exercise');
  go(G, ['menu', 'start']); assert.equal(G.scr, SCR.PICK); assert.ok(G.plan, 'change exercise keeps the workout'); assert.deepEqual(listItems(G).slice(0, 3), ['Bench press', 'Biceps curls', 'Plank'], 'its exercises first');
  const H = newFlow({ ex: [{ id: 'bench', n: 'Bench press', t: 'w' }], workouts: [{ id: 'q', n: 'Q', it: [['my_new', 1, 5, 40, 60, 'Thai kick']] }] }, { scr: SCR.HOME, last: 'kraft' });
  go(H, ['start', 'down', 'start']); assert.equal(curEx(H).id, 'my_new'); assert.equal(curEx(H).n, 'Thai kick', 'unknown exercise: added with its name'); assert.deepEqual([H.kg, H.reps], [40, 5]);
});
test('23.11. inside a workout: BACK -> its exercise list (not the workouts), jump to another item, a free exercise in between, back into the plan', () => {
  const F = fl({ last: 'kraft' }); go(F, ['start', 'down', 'start']); assert.equal(curEx(F).id, 'bench');
  go(F, ['back']); assert.equal(F.scr, SCR.PICK, 'BACK: the exercise list'); assert.deepEqual(pickRows(F).slice(0, 3).map(r => r[1]), [0, 1, 2], 'the workout items first');
  assert.deepEqual(listItems(F), ['Bench press', 'Biceps curls', 'Plank', 'Recent', 'Legs', 'Back', 'Chest', 'Arms', 'Core'], '1.14.3: then Recent (not in the plan) and the groups');
  go(F, [['item', 1]]); assert.equal(curEx(F).id, 'curl'); assert.deepEqual([F.kg, F.reps], [20, 12]); go(F, ['done']); assert.equal(F.sets[0].pi, 1);
  assert.equal(F.scr, SCR.REST); assert.equal(planItem(F)[0], 'plank', 'curl done (1 set): on to the next open item');
  go(F, ['back', pk('pull')]); assert.equal(curEx(F).id, 'pull'); assert.equal(planItem(F), null, 'a free exercise in between'); go(F, ['done']); assert.equal(F.sets.at(-1).pi, undefined); assert.equal(F.restLen, 90);
  go(F, ['tap']); assert.equal(curEx(F).id, 'pull', 'the rest returns to the free exercise');
  go(F, ['back']); assert.equal(F.pgrp, PG_RECENT, '1.14.3: BACK from a free exercise opens the step that holds it'); assert.equal(pickRows(F)[F.sel][0], F.setup.ex.findIndex(e => e.id === 'pull'));
  go(F, ['back']); assert.equal(F.pgrp, -1, 'BACK: the top list'); go(F, [['item', 0]]); assert.equal(curEx(F).id, 'bench'); assert.deepEqual([F.kg, F.reps, setNo(F)], [80, 8, 1], 'back into the plan (1.14.2: on the last used numbers)');
  go(F, ['done', 'tap', 'done']); assert.equal(F.scr, SCR.REST); assert.equal(planItem(F)[0], 'plank'); go(F, ['tap', 'done']);
  assert.equal(F.scr, SCR.SUM, 'every planned set done: finished'); assert.ok(F.saveq, 'a free exercise was added: ask'); assert.deepEqual(F.saveq.rows, ['Update Push day', 'Save as new', 'No']);
  assert.deepEqual(F.saveq.it, [['curl', 1, 12, 20, 45], ['pull', 1, 10, 0, 90], ['bench', 2, 8, 80, 120], ['plank', 1, 60, 0, 90]], 'the session in the order done');
  const D = fl({ last: 'kraft' }); go(D, ['start', 'down', 'start', 'done', 'back']); go(D, [['item', 0]]); assert.equal(setNo(D), 2, 'a done set counts when the item is picked again');
});
test('23.11. save as workout: free session -> asked, saved on the watch and queued for the account; unchanged saved workout -> not asked; update and new', () => {
  const F = fl({ last: 'kraft' }); n = 0; go(F, ['start', 'start', pk('pull'), 'done', 'tap', 'done', 'back', pk('squat'), 'done', 'menu']); go(F, [['item', F.menu.indexOf(MENU.FIN)]]);
  assert.equal(F.scr, SCR.SUM); assert.deepEqual(F.saveq.rows, ['Save as workout', 'No']); assert.equal(F.saveq.n, 'Pull-ups + Squat');
  assert.deepEqual(F.saveq.it, [['pull', 2, 10, 0, 90], ['squat', 1, 5, 100, 90]]);
  go(F, ['start']); assert.equal(F.scr, SCR.SAVEQ); const q0 = F.queue.length; go(F, ['start']); assert.equal(F.scr, SCR.HOME);
  assert.equal(F.queue.length, q0 + 1); const t = F.queue.at(-1); assert.ok(t.tpl && /^w/.test(t.tpl.id)); assert.deepEqual({ ...t.tpl, id: 0 }, { id: 0, n: 'Pull-ups + Squat', it: [['pull', 2, 10, 0, 90], ['squat', 1, 5, 100, 90]] });
  assert.deepEqual(F.out.slice(-2), [{ k: 'tpl' }, { k: 'send' }]); assert.deepEqual(listItems({ ...F, scr: SCR.SMODE }).slice(0, 4), ['Free session', 'Free', 'Push day', 'Pull-ups + Squat'], 'on the watch at once, before the standard ones');
  go(F, ['start']); handle(F, 'item', 3000, 3); assert.equal(curEx(F).id, 'pull'); go(F, ['done', 'tap', 'done']); assert.equal(F.scr, SCR.REST); go(F, ['tap', 'start']); assert.equal(curEx(F).id, 'squat'); go(F, ['done']);
  assert.equal(F.scr, SCR.SUM); assert.equal(F.saveq, null, 'the saved workout done as saved: no question'); go(F, ['start']); assert.equal(F.scr, SCR.HOME);
  const U = fl({ last: 'kraft' }); go(U, ['start', 'down', 'start', 'done', 'menu']); go(U, [['item', U.menu.indexOf(MENU.FIN)]]); assert.deepEqual(U.saveq.rows, ['Update Push day', 'Save as new', 'No'], 'workout ended early: changed');
  go(U, ['start', 'start']); assert.equal(U.queue.at(-1).tpl.id, 'w1', 'Update keeps the id'); assert.equal(U.queue.at(-1).tpl.n, 'Push day'); assert.deepEqual(U.cfg.w[0].it, [['bench', 1, 8, 80, 120]]);
  const V = fl({ last: 'kraft' }); go(V, ['start', 'down', 'start', 'done', 'menu']); go(V, [['item', V.menu.indexOf(MENU.FIN)], 'start', 'down', 'start']); assert.notEqual(V.queue.at(-1).tpl.id, 'w1', 'Save as new: a new id'); assert.equal(V.cfg.w.length, 2);
  const X = fl({ last: 'kraft' }); go(X, ['start', 'start', pk('pull'), 'done', 'menu']); go(X, [['item', X.menu.indexOf(MENU.FIN)], 'start', 'down', 'start']); assert.equal(X.scr, SCR.HOME); assert.ok(!X.queue.some(s => s.tpl), 'No: nothing saved');
  const Y = fl({ last: 'kraft' }); go(Y, ['start', 'start', pk('pull'), 'done', 'menu']); go(Y, [['item', Y.menu.indexOf(MENU.FIN)], 'start', 'back']); assert.equal(Y.scr, SCR.HOME, 'BACK on the question = No'); assert.ok(!Y.queue.some(s => s.tpl));
  const Z = mk(); Z.cfg.w = Array.from({ length: 30 }, (_, i) => ({ id: 'z' + i, n: 'Z' + i, it: [['bench', 1, 5, 50, 60]] })); go(Z, ['start', 'start', pk('bench'), 'done', 'menu']); go(Z, [['item', Z.menu.indexOf(MENU.FIN)]]); assert.equal(Z.saveq, null, '30 workouts: full, not asked');
  const T = tplOf({ ...mk(), sets: [{ ex: 'pull', kg: 0, reps: 140, t: 1 }, { ex: 'bench', kg: 81.3, reps: 5, t: 2 }] }); assert.deepEqual(T, [['pull', 1, 100, 0, 90], ['bench', 1, 5, 81.25, 90]], 'inside the editor limits');
});
test('23.11. front squat is one of the standard exercises; the list layout keeps 44 px touch rows on the 260 px fenix 8', () => {
  assert.ok(TOP.some(e => e.id === 'frontsquat' && e.n === 'Front squat' && e.t === 'w'));
  const rows = LIST_LAY.rows.map(r => r[1]); for (let k = 0; k < 3; k++) { const lo = k ? (rows[k - 1] + rows[k]) / 2 : LIST_LAY.count + .04, hi = (rows[k] + rows[k + 1]) / 2; assert.ok((hi - lo) * 260 >= 43.9, `row ${LIST_LAY.rows[k][0]}: ${((hi - lo) * 260).toFixed(1)} px`); }
  const m = LIST_LAY.menu.map(r => r[1]); assert.ok((m[1] - m[0]) * 260 >= 44); assert.ok(DRAG_ROW * 260 >= 20);
});
test('watchfields: defaults pass the check, compact form, field texts, top 20, more sports', () => {
  assert.deepEqual(validate(defaults()).cfg, defaults()); assert.equal(TOP.length, 21); assert.equal(new Set(TOP.map(e => e.id)).size, 21);
  assert.ok(MORE.includes('Basketball') && MORE.includes('IceSkate') && !MORE.includes('Run') && !MORE.includes('Swim') && !MORE.includes('WeightTraining') && !MORE.includes('VirtualRide'));
  for (const sp of ['run', 'ride', 'swim', 'other']) for (const p of defaults().sports[sp].scr) assert.ok(p.f.every(f => FIELDS[sp][f]?.demo || f === 'map') && p.lay === p.f.length);
  const c = compact(defaults()); assert.deepEqual(Object.keys(c), ['v', 'run', 'ride', 'other', 'more', 'tp', 'w']); assert.deepEqual(c.tp, ['wk', 'body', 'stats']); assert.deepEqual(c.more[0], ['Walk', 'Walk']);
  assert.deepEqual([zoneOf(100), zoneOf(120), zoneOf(140), zoneOf(160), zoneOf(180), zoneOf(0)], [1, 2, 3, 4, 5, 0]);
  const R = { t: 3725, d: 12345, v: 0, hr: 0, cad: 0, pw: 0, p3: [], pwSum: 0, np4: 0, npN: 0, gain: 0, kcal: 1234.4, lapT0: 3600, lapD0: 12000 };
  assert.deepEqual(['time', 'lapTime', 'pace', 'dist', 'lapPace', 'kcal', 'hr', 'np', 'avgSpeed'].map(k => fieldText(k, R, 0)), ['1:02:05', '2:05', '--:--', '12.35', '6:02', '1,234', '--', '--', '11.9']);
  assert.match(fieldText('clock', R, Date.UTC(2026, 0, 1, 9, 5) / 1000), /^\d{1,2}:05$/);
});

test('route choice (19.11.): READY asks for the list, UP / DOWN opens it, None or a route, the route page follows the watch', () => {
  const F = newFlow(structuredClone(SETUP), { id: () => 'x' }); F.out = [];
  go(F, ['start']); assert.equal(F.scr, SCR.READY); assert.deepEqual(F.out, [{ k: 'routes' }]); F.out = [];
  go(F, ['down']); assert.equal(F.scr, SCR.RPICK); assert.deepEqual(listItems(F), ['None']); assert.deepEqual(F.out, [{ k: 'routes' }], 'still unknown: asked again'); F.out = [];
  setRoutes(F, [{ id: 'a', name: 'Lake', dist: 4200, climb: 30 }, { id: '', name: 'bad' }, { id: 'b', name: 'Hill', dist: 9000 }]);
  assert.deepEqual(listItems(F), ['None', 'Lake', 'Hill']);
  go(F, ['down', 'down', 'start']); assert.equal(F.scr, SCR.READY); assert.equal(F.routeId, 'b'); assert.deepEqual(F.out, [{ k: 'route', id: 'b' }]); F.out = [];
  // the answer of GET /api/watch/route: a 1 km line north, then 1 km east, one right turn
  const p = []; for (let i = 0; i <= 10; i++) p.push([47 + i * .0009, 8]); for (let i = 1; i <= 10; i++) p.push([47.009, 8 + i * .00132]);
  const r = routeFace({ id: 'b', name: 'Hill', dist: 2000, p, turns: [[1000, 'R'], [-5, 'L']] }); setRoute(F, r);
  assert.equal(r.pts.length, 21); assert.ok(r.pts.every(([u, v]) => u >= -1e-9 && u <= 1 + 1e-9 && v >= -1e-9 && v <= 1 + 1e-9), 'inside the box');
  assert.deepEqual(r.turns, [{ at: 1000, dir: 'R', txt: 'Turn right' }]); assert.ok(r.pts[0][1] > r.pts[10][1], 'north up');
  go(F, ['up']); assert.equal(F.scr, SCR.RPICK); assert.equal(F.sel, 2, 'the chosen route is selected'); go(F, ['back']); assert.equal(F.scr, SCR.READY);
  go(F, ['start']); assert.equal(F.scr, SCR.REC); assert.ok(recPages(F).includes('map'));
  assert.deepEqual(routeInfo(F), { pos: 0, left: 2000, turn: { dir: 'R', in: 1000, txt: 'Turn right' }, off: 0 });
  routeNav(F, 600, 0); assert.equal(routeInfo(F).turn.in, 400);
  routeNav(F, 600, 87.4); const ri = routeInfo(F); assert.equal(ri.off, 87); assert.equal(ri.turn, null, 'off the route: no turn');
  // None: no route page next time
  const G = newFlow(structuredClone(SETUP), { id: () => 'y' }); go(G, ['start']); setRoutes(G, [{ id: 'a', name: 'Lake' }]); setRoute(G, r); G.routeId = 'a';
  go(G, ['down', 'up', 'start']); assert.equal(G.routeId, null); assert.equal(G.route, null); go(G, ['start']); assert.ok(!recPages(G).includes('route') && !G.route, 'the map screen shows the track');
  // other sports have no route choice
  const H = newFlow(structuredClone(SETUP), { id: () => 'z' }); H.scr = SCR.READY; H.sp = 'other'; go(H, ['down']); assert.equal(H.scr, SCR.READY);
});

// 24.11. (Freddy on his fenix 8): last time's sets on the set screen and in the exercise list, kept fresh without a phone
test('last time: the set with the same number, past the count its final set, first time nothing', () => {
  const F = go(mk(), ['start', 'start', pk('bench')]); assert.equal(curEx(F).id, 'bench');
  assert.deepEqual(lastSet(F), [75, 8], 'set 1'); go(F, ['start', 'start', 'tap']); assert.equal(setNo(F), 2); assert.deepEqual(lastSet(F), [80, 7], 'set 2');
  go(F, ['start', 'start', 'tap']); assert.deepEqual(lastSet(F), [80, 8], 'set 3'); go(F, ['start', 'start', 'tap']); assert.equal(setNo(F), 4); assert.deepEqual(lastSet(F), [80, 8], 'set 4: last time had 3, its final one');
  assert.equal(lastSet(F, F.setup.ex.find(e => e.id === 'curl')), null, 'never done: nothing');
  assert.deepEqual(lastSet(F, F.setup.ex.find(e => e.id === 'pull')), [0, 10]);
});
test('last time, short: a weight only when it changes, bodyweight reps, timed clock, cut at whole sets', () => {
  assert.deepEqual(lastParts('w', [[80, 8], [80, 8], [75, 10], [75, 9]]), ['80×8', '8', '75×10', '9']);
  assert.deepEqual(lastParts('w', [[82.5, 8], [102.25, 3]]), ['82.5×8', '102.3×3']);
  assert.deepEqual(lastParts('bw', [[0, 10], [5, 8], [5, 6]]), ['10', '+5×8', '+5×6']);
  assert.deepEqual(lastParts('time', [[0, 60], [0, 45]]), ['1:00', '0:45']);
  assert.deepEqual(lastParts('w', undefined), []);
  assert.equal(lastTxt('w', [[80, 8], [80, 8], [80, 6]]), 'Last 80×8 · 8 · 6');
  assert.equal(lastTxt('bw', [[0, 10], [0, 9]]), 'Last 10 · 9 reps');
  assert.equal(lastTxt('bw', [[0, 10], [5, 9]]), 'Last 10 · +5×9');
  assert.equal(lastTxt('time', [[0, 60]]), 'Last 1:00');
  assert.equal(lastTxt('w', [[80, 8], [75, 10], [70, 12]], 2), 'Last 80×8 · 75×10 …', 'fewer than all: the dots');
  assert.equal(lastTxt('w', [[80, 8], [75, 10]], 0), 'Last 80×8 …', 'at least one set');
  assert.equal(lastTxt('w', []), '');
});
test('a finished session is last time at once: setup updated, kept (out keep), best raised, recent and last', () => {
  const F = go(mk(), ['start', 'start', pk('bench')]); F.kg = 85; F.reps = 6; go(F, ['start', 'start'], 1100); go(F, ['tap'], 1200); F.kg = 85; F.reps = 5; go(F, ['start', 'start'], 1300);
  go(F, ['back', pk('pull')], 1400); assert.equal(curEx(F).id, 'pull'); F.reps = 13; go(F, ['start'], 1500);
  go(F, ['menu'], 1600); go(F, [['item', F.menu.indexOf(MENU.FIN)]], 1600); assert.equal(F.scr, SCR.SUM);
  assert.ok(F.out.some(o => o.k === 'keep'), 'the app stores the setup');
  const ex = id => F.setup.ex.find(e => e.id === id);
  assert.deepEqual(ex('bench').s, [[85, 6], [85, 5]], "today's sets replace last time's"); assert.equal(ex('bench').b, 110, 'best kept (85 × 6 = 102 < 110)');
  assert.deepEqual(ex('pull').s, [[0, 13]]); assert.equal(ex('pull').b, 13, 'best raised (13 reps)');
  assert.deepEqual(ex('squat').s, [[100, 5]], 'not done: unchanged'); assert.deepEqual(F.setup.recent.slice(0, 2), ['bench', 'pull']); assert.deepEqual(F.setup.last, { at: 1000, sets: 3, n: '' });
  assert.equal(F.list[0], F.setup.ex.findIndex(e => e.id === 'bench'), 'the free list: done just now first');
  assert.deepEqual(ex('bench').ls, [85, 5], '1.14.2: its last set'); assert.deepEqual(ex('pull').ls, [0, 13]); assert.equal(ex('squat').ls, undefined);
  // the next session, no phone: set 1 shows today's first set, and starts on today's last set (1.14.2)
  go(F, ['back']); if (F.scr === SCR.SAVEQ) go(F, ['back']); assert.equal(F.scr, SCR.HOME); go(F, ['start', 'start'], 2000); assert.equal(F.pgrp, -1); assert.equal(listItems(F)[0], 'Recent', '1.14.3: Recent on top'); go(F, ['start'], 2000); assert.deepEqual(listItems(F), ['Bench press', 'Pull-ups'], 'Recent: done just now first'); go(F, ['start'], 2000); assert.equal(curEx(F).id, 'bench'); assert.deepEqual(lastSet(F), [85, 6]); assert.deepEqual([F.kg, F.reps], [85, 5], 'prefilled from the last set used');
});
test('a setup from the server that does not have a queued session yet: the queued sets stay last time', () => {
  const sess = { id: 'q1', start: 5000, duration: 600, sets: [{ ex: 'squat', kg: 110, reps: 4, t: 10 }, { ex: 'squat', kg: 110, reps: 3, t: 200 }] };
  const F = mk({ queue: [sess, { id: 't1', tpl: { id: 'w1', n: 'X', it: [['squat', 1, 1, 0, 60]] } }] });
  assert.deepEqual(F.setup.ex.find(e => e.id === 'squat').s, [[110, 4], [110, 3]], 'at start (the cached setup)');
  setSetup(F, structuredClone(SETUP)); assert.deepEqual(F.setup.ex.find(e => e.id === 'squat').s, [[110, 4], [110, 3]], 'a fresh server setup: still the queued session');
  sent(F, 'q1', 'ok'); setSetup(F, structuredClone(SETUP)); assert.deepEqual(F.setup.ex.find(e => e.id === 'squat').s, [[100, 5]], 'once sent, the server is the truth');
  const st = { ex: [{ id: 'plank', n: 'Plank', t: 'time', s: [[0, 30]], b: 30 }] }; keepLast(st, { start: 1, sets: [{ ex: 'plank', kg: 0, reps: 75 }, { ex: 'nope', kg: 1, reps: 1 }] });
  assert.deepEqual(st.ex[0].s, [[0, 75]]); assert.equal(st.ex[0].b, 75); assert.deepEqual(st.recent, ['plank', 'nope']);
});

/* ---- 1.14.0: no wheel (nothing follows a finger): kg / reps by the UP / DOWN keys, a swipe, or a tap on the column (focus) ---- */
test('1.14.0 the set screen: a wheel event changes nothing; UP / DOWN and swipes step the focused column one step; a tap moves the focus', () => {
  const F = go(mk(), ['start', 'start', pk('bench')]); F.reps = 9; assert.equal(F.focus, 0); const kg = F.kg;
  go(F, [['wheel', [1, 3]]]); assert.deepEqual([F.reps, F.kg, F.focus], [9, kg, 0], 'no wheel');
  go(F, [['focus', 1], 'up', 'up', 'swipeUp']); assert.equal(F.reps, 12, 'two UP and a swipe up: one rep each'); go(F, ['down', 'swipeDown']); assert.equal(F.reps, 10);
  go(F, [['focus', 0], 'up']); assert.equal(F.kg, kg + 2.5, 'kg by its step'); assert.equal(F.scr, SCR.SET); assert.equal(F.sets.length, 0, 'stepping never logs a set');
  assert.equal(stepOf(F, 0, -1, false), kg, 'stepOf: the neighbour below');
});
test('lists in the twin: a row step = the row distance as drawn (the preview\'s mouse moves rows one by one), a swipe moves 3 rows', () => {
  assert.equal(dragRow(SCR.PICK), .2); assert.equal(dragRow(SCR.SUM), .2); assert.equal(dragRow(SCR.MENU), DRAG_MENU); assert.equal(dragRow(SCR.END), DRAG_MENU); assert.equal(dragRow(SCR.HOME), HOME_LAY.dy);
  const rows = LIST_LAY.rows.map(r => r[1]), menu = LIST_LAY.menu.map(r => r[1]);
  assert.ok(Math.abs(dragRow(SCR.PICK) - (rows[2] - rows[0]) / 2) < .02, 'a list row step = the mean distance of the rows around the selected one');
  assert.ok(Math.abs(DRAG_MENU - (menu[1] - menu[0])) < .001, 'a menu row step = the menu row distance'); assert.equal(SWIPE_ROWS, 3);
  const F = fl({ last: 'kraft' }); go(F, ['start', 'swipeUp']); assert.equal(F.sel, 4, 'strength list (on Exercises, row 1): a swipe 3 rows'); go(F, ['swipeUp', 'swipeUp', 'swipeUp']); assert.equal(F.sel, 9, 'clamped at the end, no wrap');
  go(F, ['swipeDown', 'swipeDown', 'swipeDown']); assert.equal(F.sel, 0);
});
test('standard workouts: built in, sensible sets, reps and rest; kg 0; the same in Flow.mc', () => {
  assert.deepEqual(STD_W.map(w => w.n), ['Push day', 'Pull day', 'Leg day', 'Upper body', 'Lower body', 'Full body', 'One-arm pull-up', 'One-arm push-up']);
  const top = new Map(TOP.map(e => [e.id, e]));
  for (const w of STD_W) { assert.ok(w.std && /^std-/.test(w.id)); assert.ok(w.it.length >= 4 && w.it.length <= 7, w.n);
    for (const [ex, k, r, kg, rest, nm, t, alt] of w.it) { const e = top.get(ex); if (e) { assert.equal(nm, e.n); assert.equal(t, e.t); } else { assert.match(w.id, /^std-oap/); assert.ok(nm.length <= 18 && ['w', 'bw', 'time'].includes(t), `${w.n}: ${ex}`); }
      assert.ok(alt === undefined || (alt === 1 && /^std-oap/.test(w.id)), `${w.n}: ${ex} alternates (1.14.4: the one-arm workouts only)`);
      assert.ok(k >= 2 && k <= 4 && kg === 0 && rest >= (alt ? 30 : 60) && rest <= 120 && (t === 'time' ? r >= 5 && r <= 60 : r >= 3 && r <= 15), `${w.n}: ${ex} ${k}×${r} ${rest}s`); } }
  // the same six in garmin/source/Flow.mc stdWorkouts, item by item
  const mc = readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8');
  for (const w of STD_W) { assert.ok(mc.includes(`stdW("${w.id}", "${w.n}", [`), `Flow.mc has ${w.n}`);
    for (const x of w.it) assert.ok(mc.includes(JSON.stringify(x).replace(/,/g, ', ')), `Flow.mc: ${w.n} ${JSON.stringify(x)}`); }
  assert.match(mc, new RegExp(`RF_VERSION = "${VERSION.replace(/\./g, '\\.')}"`), 'the version is the same on the watch');
});
// 1.14.2 (the owner 18.12. 12:47): every exercise always starts on the weight and reps last used for it: in a session the previous set
// of that exercise, else the last set of its last session (ls; an old setup without it: the last of s), in every path (Exercises, a
// workout row, offline); only an exercise never done takes a workout row's numbers or the start value; the wheels open on them
test('1.14.2 the set screen starts on the last used numbers of that exercise, in every path; the wheels open on them', () => {
  const wk = F => [wheelVals(F, 0)[wheelAt(wheelVals(F, 0), F.kg)], wheelVals(F, 1)[wheelAt(wheelVals(F, 1), F.reps)]];
  // Exercises -> an exercise: the last set of last time (not its first); then the previous set; another exercise and back: its own
  const F = go(mk(), ['start', 'start', pk('bench')]); assert.equal(curEx(F).id, 'bench'); assert.deepEqual([F.kg, F.reps], [80, 8], 'last time 75x8, 80x7, 80x8: its last');
  assert.deepEqual(wk(F), [80, 8], 'the wheels open on them');
  go(F, ['up', 'up', ['focus', 1], 'down', 'done', 'tap']); assert.deepEqual([F.kg, F.reps, setNo(F)], [85, 7, 2], 'set 2: the set just done');
  go(F, ['back', pk('squat')]); assert.equal(curEx(F).id, 'squat'); assert.deepEqual([F.kg, F.reps], [100, 5]); go(F, [['setval', [0, 102.5]], ['setval', [1, 4]], 'done', 'back']); go(F, [pk('bench')]); // 102.5 x 4: no record (no flash)
  assert.equal(curEx(F).id, 'bench'); assert.deepEqual([F.kg, F.reps], [85, 7], 'back to bench: its previous set'); assert.deepEqual(wk(F), [85, 7]);
  // more than 6 sets last time: s keeps the first 6, ls the last one
  const st = structuredClone(SETUP); keepLast(st, { start: 5, sets: [60, 70, 80, 90, 95, 97.5, 100].map(kg => ({ ex: 'bench', kg, reps: 3 })) });
  assert.equal(st.ex[0].s.length, 6); assert.deepEqual(st.ex[0].ls, [100, 3]); assert.deepEqual(lastUsed(st.ex[0]), [100, 3]);
  const S7 = newFlow(st, { scr: SCR.HOME, last: 'kraft' }); go(S7, ['start', 'start', pk('bench')]); assert.deepEqual([S7.kg, S7.reps], [100, 3], 'the 7th set, not the 6th');
  assert.deepEqual(lastUsed({ s: [[50, 5], [55, 4]] }), [55, 4], 'an old setup without ls: the last of s'); assert.equal(lastUsed({ id: 'x' }), null);
  // a workout row: the last used numbers win over the plan's; a never done exercise takes the row's (kg 0: the start value)
  const W = fl({ last: 'kraft' }); go(W, ['start']); handle(W, 'item', 5000, 2); assert.equal(curEx(W).id, 'bench'); assert.deepEqual([W.kg, W.reps], [80, 8], 'Push day says 85 x 6: last used 80 x 8');
  go(W, ['done', 'tap', 'done', 'tap']); assert.equal(curEx(W).id, 'curl'); assert.deepEqual([W.kg, W.reps], [20, 12], 'curl never done: the start weight, the row\'s reps');
  const Q = newFlow({ ex: [{ id: 'bench', n: 'Bench press', t: 'w' }], workouts: [{ id: 'q', n: 'Q', it: [['bench', 1, 5, 40, 60]] }] }, { scr: SCR.HOME, last: 'kraft' });
  go(Q, ['start', 'down', 'start']); assert.deepEqual([Q.kg, Q.reps], [40, 5], 'never done: the row\'s numbers');
  // never done, free: the start values (weights 20 x 8, bodyweight 10, timed 60 s)
  const N = go(mk(), ['start', 'start', pk('curl')]); assert.equal(curEx(N).id, 'curl'); assert.deepEqual([N.kg, N.reps], [20, 8]);
  // a session saved offline (not paired: queued): the next one starts on its last set; the server's older setup does not undo it
  const O = mk({ paired: false }); go(O, ['start', 'start', pk('bench'), ['setval', [0, 90]], ['setval', [1, 4]], 'done', 'menu']); go(O, [['item', O.menu.indexOf(MENU.FIN)]]);
  assert.equal(O.queue.length, 1); go(O, ['back']); if (O.scr === SCR.SAVEQ) go(O, ['back']);
  setSetup(O, structuredClone(SETUP)); assert.deepEqual(O.setup.ex[0].ls, [90, 4], 'the queued session goes over the server\'s setup');
  go(O, ['start', 'start', pk('bench')]); assert.equal(curEx(O).id, 'bench'); assert.deepEqual([O.kg, O.reps], [90, 4]); assert.deepEqual(wk(O), [90, 4]);
  // the server's setup with ls (tools/watch-api.mjs): it is the start
  const L = newFlow({ ex: [{ id: 'bench', n: 'Bench press', t: 'w', s: [[60, 10]], ls: [72.5, 6] }] }, { scr: SCR.HOME, last: 'kraft' });
  go(L, ['start', 'start', pk('bench')]); assert.deepEqual([L.kg, L.reps], [72.5, 6]); assert.deepEqual(prefillOf(L, curEx(L)), [72.5, 6]);
});
test('standard workouts: no account, no phone: Strength lists Free + the six; Push day walks through its plan with last time\'s or start values', () => {
  const F = newFlow({ ex: [] }, { scr: SCR.HOME, last: 'kraft', paired: false }); F.scr = SCR.HOME; go(F, ['start']); assert.equal(F.scr, SCR.SMODE);
  assert.deepEqual(listItems(F), ['Free session', 'Free', 'Push day', 'Pull day', 'Leg day', 'Upper body', 'Lower body', 'Full body', 'One-arm pull-up', 'One-arm push-up']);
  go(F, ['down', 'start']); assert.equal(F.scr, SCR.SET); assert.deepEqual([curEx(F).id, curEx(F).n, F.kg, F.reps, setNo(F)], ['bench', 'Bench press', 20, 6, 1], 'kg 0: the start value; the plan\'s reps');
  assert.deepEqual(listItems({ ...F, scr: SCR.PICK }).slice(0, 6), ['Bench press', 'Overhead press', 'Incline bench press', 'Dips', 'Lateral raise', 'Triceps pushdown'], 'its exercises are added to the empty setup');
  assert.equal(F.setup.ex.find(e => e.id === 'dip').t, 'bw', 'with their type');
  let t = 1000; for (let i = 0; i < 4; i++) { handle(F, 'done', t += 10); assert.equal(F.restLen, 120); handle(F, 'tap', t += 1); }
  assert.equal(curEx(F).id, 'ohp', 'four sets of bench, then the overhead press'); assert.equal(F.reps, 8);
  const G = fl({ last: 'kraft' }); go(G, ['start']); const i = listItems(G).indexOf('Leg day'); go(G, [['item', i]]); assert.equal(curEx(G).id, 'squat'); assert.deepEqual([G.kg, G.reps], [100, 5], '1.14.2: last time\'s last set (100 x 5), not the plan\'s reps');
});
test('standard workouts: unchanged = not asked; changed = saved under its name, then it replaces the standard one; not counted in the 30', () => {
  const F = fl({ last: 'kraft' }); go(F, ['start']); go(F, [['item', listItems(F).indexOf('Full body')]]);
  for (let k = 0; k < 15; k++) { assert.equal(F.scr, SCR.SET, 'set ' + k); handle(F, 'done', 2000 + k); for (let j = 0; j < 3 && F.scr === SCR.REST; j++) handle(F, 'tap', 2000 + k); } // a record flash takes one touch first
  assert.equal(F.scr, SCR.SUM); assert.equal(F.saveq, null, 'a standard workout done as planned: not asked');
  const G = fl({ last: 'kraft' }); go(G, ['start']); go(G, [['item', listItems(G).indexOf('Pull day')], 'done', 'menu']); go(G, [['item', G.menu.indexOf(MENU.FIN)]]);
  assert.deepEqual(G.saveq.rows, ['Save as workout', 'No'], 'changed (ended early)'); assert.equal(G.saveq.n, 'Pull day'); assert.equal(G.saveq.w, null);
  go(G, ['start', 'start']); assert.equal(G.queue.at(-1).tpl.n, 'Pull day'); assert.ok(!/^std-/.test(G.queue.at(-1).tpl.id), 'a new id in the account');
  const W = workouts(G); assert.equal(W.filter(w => w.n === 'Pull day').length, 1, 'only once'); assert.ok(!W.find(w => w.n === 'Pull day').std, 'the saved one');
  assert.equal(savedW(G).length, 2); assert.ok(!G.queue.some(q => q.tpl && /^std-/.test(q.tpl.id)), 'standard ones are never uploaded by themselves');
  const Z = mk(); Z.cfg.w = Array.from({ length: 29 }, (_, i) => ({ id: 'z' + i, n: 'Z' + i, it: [['bench', 1, 5, 50, 60]] })); go(Z, ['start']); assert.equal(workouts(Z).length, 37);
  go(Z, ['start', pk('bench'), 'done', 'menu']); go(Z, [['item', Z.menu.indexOf(MENU.FIN)]]); assert.deepEqual(Z.saveq.rows, ['Save as workout', 'No'], '29 saved + 6 standard: room for one more');
});
test('standard workouts: the server knows every exercise by name and type (a hold stays seconds)', async () => {
  const { catalog, toRecord } = await import('./watch-api.mjs');
  const info = new Map((await catalog()).map(e => [e.k, e]));
  for (const w of STD_W) for (const it of w.it) {
    const r = toRecord({ start: 1, sets: [{ ex: it[0], kg: 0, reps: it[2], t: 1 }] }, info, []), x = r.ex[0];
    assert.equal(x.t, it[6], `${w.n}: ${it[0]} type`); assert.notEqual(x.n, it[0], `${w.n}: ${it[0]} has a name`);
    if (it[6] === 'time') assert.equal(x.sets[0].s, it[2], 'seconds'); else assert.equal(x.sets[0].r, it[2], 'reps');
  }
});

test('25.11.: the recovery snapshot (healthBody = garmin/source/Health.mc healthSnapshot): only real values, rounded, the local day', () => {
  const t = Math.round(new Date(2026, 10, 25, 7, 12).getTime() / 1000), h = healthBody(DEMO_HEALTH, t);
  assert.deepEqual(h, { day: '2026-11-25', t, ss: 84, bb: 78, rt: 540, st: 22, rhr: 47, v2r: 53, v2b: 55, rr: 13.4, spo2: 97, steps: 2310, ts: 'Productive' });
  assert.deepEqual(healthBody({ sleepScore: null, bodyBattery: 101, restingHr: 52.6, stress: NaN, vo2Run: '50', trainingStatus: '  ', respiration: 14.26 }, t), { day: '2026-11-25', t, rhr: 53, rr: 14.3 },
    'null, out of range, NaN, text numbers and an empty status are left out');
  assert.equal(healthBody({}, t), null, 'nothing to send'); assert.equal(healthBody(null, t), null);
  assert.equal(healthBody({ steps: 5 }, Math.round(new Date(2026, 0, 1, 0, 5).getTime() / 1000)).day, '2026-01-01', 'the watch\'s local day');
  // the watch sends the same keys with the same ranges
  const mc = readFileSync(new URL('../garmin/source/Health.mc', import.meta.url), 'utf8');
  for (const [k, , lo, hi] of HEALTH_KEYS) { if (k === 'ss') continue; // the sleep score cannot be read by a watch-app (Complications are for watch faces); it comes another way
    if (k === 'rt') { assert.match(mc, /"rt"\] = \(h as Number\) \* 60/); continue; }
    if (k === 'rhr') { assert.match(mc, /restingHeartRate, 25, 150, false/); continue; }
    assert.match(mc, new RegExp(`(hPut\\(d, "${k}", hNum\\([^;]*, ${lo}, ${hi}, (true|false)\\)|"${k}"\\] = )`), k + ' with the same range on the watch'); }
  assert.doesNotMatch(mc, /Complications\./); assert.match(mc, /d\["day"\]/); assert.match(mc, /d\["t"\] = now\.value\(\)/);
  const app = readFileSync(new URL('../garmin/source/RideframeApp.mc', import.meta.url), 'utf8'); assert.match(app, /sendHealth\(\); refresh\(\);/, 'sent at every start');
  const man = readFileSync(new URL('../garmin/manifest.xml', import.meta.url), 'utf8'); for (const p of ['UserProfile', 'SensorHistory']) assert.match(man, new RegExp(`uses-permission id="${p}"`)); assert.doesNotMatch(man, /ComplicationSubscriber/);
});

test('1.14.0 pairing rows: paired = Connected (the account as its line), Sync now, Pair again; not paired = Pair with phone; the same in Monkey C', () => {
  const F = newFlow(null, { id: () => 'x', acct: 'Gary ' + 'x'.repeat(60) }); assert.equal(F.acct.length, ACCT_MAX);
  go(F, ['menu']); assert.deepEqual(F.menu, [MENU.HIST, MENU.CUES, MENU.SYNC, MENU.CONN, MENU.REPAIR]);
  go(F, ['up', 'start']); assert.equal(F.scr, SCR.PAIR, 'Pair again: the code screen'); go(F, ['back']); assert.equal(F.scr, SCR.MENU, 'BACK: still paired, History & settings'); assert.ok(F.paired);
  const U = newFlow(null, { id: () => 'x', paired: false }); assert.equal(U.scr, SCR.HOME); assert.equal(homeSub(U, 'set'), MENU.PAIR, 'the settings row says Pair with phone'); paired(U, true, null, 'Ann'); assert.equal(U.acct, 'Ann'); assert.equal(U.scr, SCR.HOME);
  U.paired = false; U.scr = SCR.HOME; go(U, ['menu']); assert.deepEqual(U.menu, [MENU.HIST, MENU.CUES, MENU.PAIR], 'not paired: History, Round cues, Pair with phone'); assert.equal(homeSub(U, 'set'), MENU.PAIR);
  setAcct(U, 7); assert.equal(U.acct, '', 'not a text: none');
  const rd = f => readFileSync(new URL('../garmin/source/' + f, import.meta.url), 'utf8'), mc = rd('Flow.mc'), app = rd('RideframeApp.mc'), api = rd('Api.mc');
  for (const t of ['const M_CONN = "Connected";', 'const M_REPAIR = "Pair again";', `const ACCT_MAX = ${ACCT_MAX};`, 'if (paired) { r.add(M_SYNC); r.add(M_CONN); r.add(M_REPAIR); }', 'else { r.add(M_PAIR); }', 'M_PAIR.equals(item) || M_REPAIR.equals(item)']) assert.ok(mc.includes(t), 'Flow.mc ' + t);
  assert.ok(api.includes('"/api/watch/me"') && app.includes('api.account(method(:onMe));') && app.includes('f.setAcct(Application.Storage.getValue("name"));') && app.includes('flow.setAcct((data as Dictionary)["name"]); keepName();'));
});

import { FREE_SESS, AREAS, AREA_KEYS, AREA_Q, SMODE_SEL, histEntry, histSub } from '../js/watchflow.js';
import { validate as apiValidate, AREAS as API_AREAS } from './watch-api.mjs';
test('1.14.0 Free session: one row starts a timed recording; START = the pause list; Save asks once what was trained (Done / Skip / BACK); the upload passes the API', () => {
  const F = fl({ last: 'kraft' }); go(F, ['start']); assert.equal(F.scr, SCR.SMODE); assert.equal(F.sel, SMODE_SEL); assert.equal(listItems(F)[0], FREE_SESS);
  handle(F, 'item', 2000, 0); assert.equal(F.scr, SCR.KREC); assert.ok(F.free); assert.equal(F.start, 2000); assert.deepEqual(F.out.at(-1), { k: 'krec' }, 'the native strength activity');
  handle(F, 'hr', 2100, 120); handle(F, 'hr', 2200, 150);
  for (const e of ['back', 'tap', 'up', 'down', 'menu', 'swipeLeft', 'swipeRight', 'swipeUp']) { handle(F, e, 2300); assert.equal(F.scr, SCR.KREC, e + ': nothing'); }
  handle(F, 'start', 3000); assert.equal(F.scr, SCR.PAUSE); assert.equal(pausedTime(F), 1000);
  handle(F, 'item', 3100, 0); assert.equal(F.scr, SCR.KREC, 'Resume'); assert.equal(F.pauseT, 100);
  handle(F, 'start', 3300); const q0 = F.queue.length; handle(F, 'item', 3400, 1);
  assert.equal(F.scr, SCR.AREAS); assert.equal(F.queue.length, q0, 'nothing queued before the answer'); assert.deepEqual(listItems(F), [...AREAS, 'Done', 'Skip']);
  handle(F, 'item', 3410, 2); handle(F, 'item', 3410, 0); handle(F, 'item', 3410, 3); handle(F, 'item', 3410, 0); assert.equal(F.areas, 12, 'Legs, Core; Push on and off');
  handle(F, 'item', 3420, 6); assert.equal(F.scr, SCR.SUM); assert.equal(F.queue.length, q0 + 1);
  const s = F.queue.at(-1); assert.deepEqual({ ...s, id: 0 }, { id: 0, start: 2000, duration: 3400 - 2000 - 200, sets: [], free: true, areas: ['legs', 'core'], hr: { avg: 135, max: 150 } });
  assert.deepEqual(F.sum.areas, ['Legs', 'Core']); assert.ok(F.sum.free); assert.equal(F.saveq, null, 'no Save as workout'); assert.ok(!F.free);
  assert.deepEqual(F.out.slice(-2), [{ k: 'send' }, { k: 'hist', w: 'sum' }]);
  const v = apiValidate({ ...s, id: 'free123456', start: Math.round(Date.now() / 1000) - 3000 }); assert.ok(!v.error, v.error); assert.deepEqual(v.areas, ['legs', 'core']); assert.deepEqual(API_AREAS, AREA_KEYS, 'the watch and the API name the same areas');
  const e = histEntry(F, 'sum', s.id, 12081230); assert.ok(!/sets/.test(histSub(e)), 'the history: no "0 sets"');
  go(F, ['start']); assert.equal(F.scr, SCR.HOME);
  const G = fl({ last: 'kraft' }); go(G, ['start', 'up', 'start']); assert.equal(G.scr, SCR.KREC, 'UP, START: Free session by the buttons');
  handle(G, 'start', 1100); handle(G, 'item', 1100, 1); handle(G, 'item', 1100, 4); handle(G, 'back', 1100);
  assert.equal(G.scr, SCR.SUM); assert.deepEqual(G.queue.at(-1).areas, [], 'BACK: saved, no areas'); assert.ok(!apiValidate({ ...G.queue.at(-1), id: 'free123457', start: Math.round(Date.now() / 1000) - 300 }).error);
  const H = fl({ last: 'kraft' }); go(H, ['start', 'up', 'start']); handle(H, 'start', 1100); handle(H, 'item', 1100, 1); handle(H, 'item', 1100, 7); assert.equal(H.scr, SCR.SUM); assert.deepEqual(H.queue.at(-1).areas, [], 'Skip');
  const D = fl({ last: 'kraft' }); go(D, ['start', 'up', 'start']); const dq = D.queue.length; handle(D, 'start', 1100); handle(D, 'item', 1100, 2); handle(D, 'item', 1100, 1);
  assert.equal(D.scr, SCR.HOME); assert.equal(D.queue.length, dq, 'Discard: nothing'); assert.ok(!D.free);
  assert.equal(AREA_Q, 'What did you train?');
  const fmc = readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8'), nmc = readFileSync(new URL('../garmin/source/Nav.mc', import.meta.url), 'utf8'), amc = readFileSync(new URL('../garmin/source/RideframeApp.mc', import.meta.url), 'utf8');
  for (const x of ['const FREE_SESS = "Free session";', 'const AREA_KEYS = ["push", "pull", "legs", "core", "full", "mobility"];', 'function freeEnd(', 'function freeGo(', 'if (s == S_KREC) { if (ev == E_START) { pause(now); } return; }', 'const SMODE_SEL = 1;']) assert.ok(fmc.includes(x), 'Flow.mc ' + x);
  assert.ok(nmc.includes('new WatchUi.ToggleMenuItem(AREAS[i], null, i,') && nmc.includes('function areaSync()'), 'Nav.mc: the Menu2 of toggles');
  assert.ok(amc.includes('else if (k == O_KREC) { if (rec == null) { startRecording(true); } }') && amc.includes('flow.scr == S_AREAS'), 'RideframeApp.mc: the native recording, paused while asked');
});
/* ---- 1.14.3 the exercise list in groups ---- */
test('1.14.3 every standard exercise has exactly one group, from one table; lateral raise is a standard exercise (Shoulders, 7.5 kg x 12)', () => {
  const std = new Set([...TOP.map(e => e.id), ...STD_W.flatMap(w => w.it.map(x => x[0])), ...STD_OLD.map(x => x[0])]); // 1.14.4: the retired one-arm exercises keep their group
  for (const id of std) assert.ok(GROUPS.slice(0, 6).includes(EX_GROUP[id]), id + ': a group (not Other)');
  for (const id of Object.keys(EX_GROUP)) assert.ok(std.has(id), id + ': in the table but not a standard exercise');
  assert.deepEqual(GROUPS, ['Legs', 'Shoulders', 'Back', 'Chest', 'Arms', 'Core', 'Other']);
  const lat = TOP.find(e => e.id === 'lateral'); assert.deepEqual([lat.n, lat.t], ['Lateral raise', 'w']); assert.equal(EX_GROUP.lateral, 'Shoulders');
  for (const g of ['Legs', 'Shoulders', 'Back', 'Chest', 'Arms']) assert.ok(TOP.some(e => EX_GROUP[e.id] === g), g + ': has standard exercises');
  const F = newFlow({ ex: [{ id: 'lateral', n: 'Lateral raise', t: 'w' }] }, { scr: SCR.HOME, last: 'kraft' }); go(F, ['start', 'start']);
  assert.deepEqual(listItems(F), ['Shoulders']); go(F, ['start']); assert.deepEqual(listItems(F), ['Lateral raise']); go(F, ['start']);
  assert.deepEqual([curEx(F).id, F.kg, F.reps], ['lateral', 7.5, 12], 'never done: its own start values');
  assert.deepEqual(prefillOf(F, { id: 'lateral', t: 'w', ls: [10, 10] }), [10, 10], 'done before: the last used numbers win');
});
test('1.14.3 own exercises: the server\'s group, else Other; unknown groups are Other', () => {
  assert.equal(GROUPS[exGroup({ id: 'my1', g: 'Legs' })], 'Legs'); assert.equal(GROUPS[exGroup({ id: 'my2', g: 'Full body' })], 'Other');
  assert.equal(GROUPS[exGroup({ id: 'my3' })], 'Other'); assert.equal(GROUPS[exGroup({ id: 'bench', g: 'Legs' })], 'Chest', 'the table wins for standard ones');
  assert.equal(exGroup(null), GROUPS.indexOf('Other'));
  const F = newFlow({ ex: [{ id: 'bench', n: 'Bench press', t: 'w' }, { id: 'my1', n: 'Sled push', t: 'w', g: 'Legs' }, { id: 'my2', n: 'Thai kick', t: 'bw' }] }, { scr: SCR.HOME, last: 'kraft' });
  go(F, ['start', 'start']); assert.deepEqual(listItems(F), ['Legs', 'Chest', 'Other'], 'only groups with exercises, in the fixed order');
  go(F, ['start']); assert.deepEqual(listItems(F), ['Sled push']);
});
test('1.14.3 two steps: BACK in a group = the groups on its row, BACK there = the strength list (no sets) or END (sets); MENU on both; the same exercise again in 1 input', () => {
  const F = fl({ last: 'kraft' }); go(F, ['start', 'start']); assert.equal(F.scr, SCR.PICK); assert.equal(F.pgrp, -1);
  assert.deepEqual(listItems(F), ['Recent', 'Legs', 'Back', 'Chest', 'Arms', 'Core'], 'Recent on top, then the groups');
  go(F, [['item', 4]]); assert.equal(F.pgrp, GROUPS.indexOf('Arms')); assert.deepEqual(listItems(F), ['Biceps curls']); assert.equal(F.sel, 0);
  go(F, ['menu']); assert.equal(F.scr, SCR.MENU, 'MENU in a group'); go(F, ['back']); assert.deepEqual([F.scr, F.pgrp], [SCR.PICK, GROUPS.indexOf('Arms')], 'the menu returns to the group');
  go(F, ['back']); assert.deepEqual([F.scr, F.pgrp, listItems(F)[F.sel]], [SCR.PICK, -1, 'Arms'], 'BACK: the groups, on Arms');
  go(F, ['menu']); assert.equal(F.scr, SCR.MENU, 'MENU on the groups'); go(F, ['back']); assert.equal(F.pgrp, -1);
  go(F, ['back']); assert.equal(F.scr, SCR.SMODE, 'no sets: the strength list');
  const G = fl({ last: 'kraft' }); go(G, ['start', 'start', pk('curl'), 'done']); assert.equal(G.sets.length, 1);
  go(G, ['back']); assert.deepEqual([G.scr, G.pgrp, listItems(G)[G.sel]], [SCR.PICK, PG_RECENT, 'Biceps curls'], 'after a set: Recent, on it');
  assert.deepEqual(listItems(G), ['Biceps curls', 'Pull-ups'], 'Recent: this session first, then done lately');
  go(G, ['start']); assert.equal(curEx(G).id, 'curl', 'one START: the same exercise'); assert.equal(setNo(G), 2);
  go(G, ['back', 'back']); assert.deepEqual([G.pgrp, listItems(G)[G.sel]], [-1, 'Recent']); go(G, ['back']); assert.equal(G.scr, SCR.END, 'sets: END');
  go(G, ['back']); assert.deepEqual([G.scr, G.pgrp], [SCR.PICK, PG_RECENT], 'BACK on END = keep training: on the exercise again');
});
test('1.14.3 Recent: at most 8, no repeats, unknown ids left out; the first step has no Recent row when all of it is in the running workout', () => {
  const ex = Array.from({ length: 12 }, (_, i) => ({ id: 'e' + i, n: 'E' + i, t: 'w' }));
  const F = newFlow({ ex, recent: ['e1', 'e1', 'zz', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9'] }, { scr: SCR.HOME, last: 'kraft' });
  assert.deepEqual(recentIdx(F), [1, 2, 3, 4, 5, 6, 7, 8]); F.sets = [{ ex: 'e9' }, { ex: 'e0' }]; assert.deepEqual(recentIdx(F).slice(0, 3), [0, 9, 1], 'this session newest first');
  const P = newFlow({ ex: [{ id: 'bench', n: 'Bench press', t: 'w' }, { id: 'curl', n: 'Biceps curls', t: 'w' }], recent: ['bench'] }, { scr: SCR.HOME, last: 'kraft', cfg: { ...CFG(), w: [{ id: 'w1', n: 'Push day', it: [['bench', 1, 5, 50, 60]] }] } });
  go(P, ['start', 'down', 'start', 'back']); assert.equal(P.scr, SCR.PICK); assert.equal(P.pgrp, -1, 'a workout item: the first step');
  assert.deepEqual(listItems(P), ['Bench press', 'Chest', 'Arms'], 'bench is in the plan: no Recent row; then the groups');
});
test('1.14.3 Monkey C: the same group table, start values and steps as js (Flow.mc EXG_ID / EXG_G / EXS_*, Nav.keyOf per step, Draw pickTitle / grpSub)', () => {
  const fmc = readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8'), nmc = readFileSync(new URL('../garmin/source/Nav.mc', import.meta.url), 'utf8'), dmc = readFileSync(new URL('../garmin/source/Draw.mc', import.meta.url), 'utf8');
  const arr = name => { const m = fmc.match(new RegExp('const ' + name + ' = \\[([^\\]]*)\\];')); assert.ok(m, 'Flow.mc ' + name); return JSON.parse('[' + m[1].replace(/\s+/g, ' ') + ']'); };
  const ids = arr('EXG_ID'), gs = arr('EXG_G'); assert.equal(ids.length, gs.length, 'EXG_ID and EXG_G: one group each');
  assert.deepEqual(Object.fromEntries(ids.map((id, i) => [id, GROUPS[gs[i]]])), EX_GROUP, 'the same table');
  assert.deepEqual(arr('GROUPS'), GROUPS); assert.deepEqual(arr('EXS_ID'), Object.keys(EX_START)); assert.deepEqual(arr('EXS_ID').map((id, i) => [arr('EXS_KG')[i], arr('EXS_R')[i]]), Object.values(EX_START));
  for (const x of ['const G_OTHER = 6;', 'const PG_RECENT = ' + PG_RECENT + ';', 'const RECENT_LAB = "Recent";', 'const RECENT_MAX = 8;', 'function exGroup(e) as Number {', 'function recentIdx() as Array<Number> {', 'function rowsOf(g as Number) as Array<Array<Number>> {',
    'function pickUp() as Void {', 'else if (s == S_PICK) { if (pgrp >= 0) { pickUp(); } else { pickBack(); } }', 'if (x < 0) { pgrp = -1 - x; sel = 0; }', 'lkGrp == pgrp', 'pgrp = -1; sel = 0; scr = S_HOME;']) assert.ok(fmc.includes(x), 'Flow.mc ' + x);
  assert.equal(fmc.split('if (pgrp >= 0) { pickUp(); } else { pickBack(); }').length - 1, 2, 'BACK on PICK in both places (an empty list too)');
  assert.ok(nmc.includes('flow.pgrp.toString()'), 'Nav.keyOf: a new menu per step');
  for (const x of ['function pickTitle(F as Flow) as Array {', 'function grpSub(F as Flow, g as Number) as String {', 'if (s == S_PICK) { return pickTitle(F); }', 'if (rows[k][0] < 0) { return grpSub(F, -1 - rows[k][0]); }']) assert.ok(dmc.includes(x), 'Draw.mc ' + x);
});
/* ---- 1.14.4 the owner's one-arm plans: the arms alternate set by set ---- */
// the order a rider goes through: [exercise, kg, reps / seconds on the set screen, SET n OF m, rest after it (0 = the end)]
const OA_PULL = [['pull', 0, 10, 1, 2, 60], ['pull', 0, 10, 2, 2, 60], // SETUP: pull done before (last 0 x 10)
  ...[1, 2, 3].flatMap(n => [['oap_hold_r', 0, 10, n, 3, 30], ['oap_hold_l', 0, 10, n, 3, 60]]),
  ...[1, 2, 3].flatMap(n => [['oap_negr_r', 0, 4, n, 3, 60], ['oap_negr_l', 0, 4, n, 3, 90]]),
  ['wpull', 5, 5, 1, 3, 120], ['wpull', 5, 5, 2, 3, 120], ['wpull', 5, 5, 3, 3, 0]];
const OA_PUSH = [['push', 0, 10, 1, 2, 60], ['push', 0, 10, 2, 2, 60],
  ...[1, 2, 3].flatMap(n => [['oapu_hold_r', 0, 10, n, 3, 30], ['oapu_hold_l', 0, 10, n, 3, 60]]),
  ...[1, 2, 3].flatMap(n => [['oapu_negr_r', 0, 4, n, 3, 60], ['oapu_negr_l', 0, 4, n, 3, 90]]),
  ['wpush', 10, 8, 1, 3, 120], ['wpush', 10, 8, 2, 3, 120], ['wpush', 10, 8, 3, 3, 0]];
const oaStart = id => { const F = go(mk(), ['start']); const w = workouts(F).findIndex(x => x.id === id); assert.ok(w >= 0, id); go(F, [['item', w + 2]]); return F; };
for (const [id, name, plan, names] of [['std-oapull', 'One-arm pull-up', OA_PULL, ['Pull-ups', 'OA lock-off right', 'OA lock-off left', 'Negatives right', 'Negatives left', 'Weighted pull-ups']],
  ['std-oapush', 'One-arm push-up', OA_PUSH, ['Push-ups', 'OA hold right', 'OA hold left', 'Negatives right', 'Negatives left', 'Weighted push-ups']]]) {
  test(`1.14.4 ${name}: walked set by set, the arms alternate, the rests as planned, it ends by itself, the summary counts`, () => {
    const F = oaStart(id), W = workouts(F)[F.plan.w]; assert.equal(W.n, name); assert.equal(F.scr, SCR.SET);
    assert.deepEqual(W.it.map(x => x[5]), names); assert.deepEqual(W.it.map((x, j) => altOf(F, j)), [-1, 2, 1, 4, 3, -1], 'right <-> left, twice');
    let t = 2000;
    plan.forEach(([ex, kg, r, no, of, rest], k) => {
      const m = `${name} set ${k + 1} (${ex} ${no}/${of})`;
      assert.equal(F.scr, SCR.SET, m); assert.equal(curEx(F).id, ex, m); assert.deepEqual([F.kg, F.reps], [kg, r], m + ': prefilled'); assert.equal(setNo(F), no, m); assert.equal(planItem(F)[1], of, m);
      if (curEx(F).t === 'time') F.reps = r + 3; // the hold clock: logged 3 s after its cue (watch only; the twin logs the number)
      handle(F, 'done', t);
      if (!rest) return;
      assert.equal(F.scr, SCR.REST, m); assert.equal(F.restLen, rest, m + ': rest'); assert.equal(restLeft(F, t), rest, m);
      handle(F, 'tick', t + rest - 1); assert.equal(F.scr, SCR.REST, m + ': not yet'); t += rest; handle(F, 'tick', t); t += 15;
    });
    assert.equal(F.scr, SCR.SUM, 'the last weighted set ends the workout'); assert.equal(F.plan, null);
    const q = F.queue.at(-1); assert.deepEqual(q.sets.map(s => s.ex), plan.map(p => p[0]), 'every set in the planned order');
    assert.deepEqual(q.sets.map(s => s.reps), plan.map(p => p[0].includes('hold') ? p[2] + 3 : p[2]), 'the seconds held as logged');
    assert.deepEqual([F.sum.sets, F.sum.exs], [17, 6]); assert.deepEqual(F.sum.ex.map(x => [x.n, x.s.length]), names.map((n, i) => [n, i === 0 ? 2 : 3]));
    assert.equal(F.saveq, null, 'done as planned: no "Save as workout?"');
  });
}
test('1.14.4 the one-arm list: one row per arm with its count; picking the left arm first goes on with the right; a skipped arm is left out', () => {
  const F = oaStart('std-oapull'); go(F, ['back']); assert.equal(F.scr, SCR.PICK);
  assert.deepEqual(listItems(F).slice(0, 6), ['Pull-ups', 'OA lock-off right', 'OA lock-off left', 'Negatives right', 'Negatives left', 'Weighted pull-ups']);
  assert.deepEqual(pickRows(F).slice(0, 6).map(r => r[1]), [0, 1, 2, 3, 4, 5], 'each row its own item');
  go(F, [['item', 2]]); assert.equal(curEx(F).id, 'oap_hold_l'); handle(F, 'done', 1000); assert.equal(F.restLen, 60, 'the left arm\'s rest');
  handle(F, 'tick', 1060); assert.equal(curEx(F).id, 'oap_hold_r', 'then the right arm'); assert.equal(setNo(F), 1);
  handle(F, 'done', 1070); assert.equal(F.restLen, 30); handle(F, 'tick', 1100); assert.equal(curEx(F).id, 'oap_hold_l'); assert.equal(setNo(F), 2);
  // undo: back on the right arm's set, then on again to the left
  go(F, ['menu']); go(F, [['item', F.menu.indexOf(MENU.UNDO)]]); assert.equal(curEx(F).id, 'oap_hold_r'); assert.equal(setNo(F), 1); handle(F, 'done', 1200); handle(F, 'tick', 1230); assert.equal(curEx(F).id, 'oap_hold_l');
  // Skip exercise on the left arm: on to the next open item (the negatives, alternating); the right arm's last hold comes after the rest
  go(F, ['menu']); go(F, [['item', F.menu.indexOf(MENU.SKIP)]]); assert.equal(curEx(F).id, 'oap_negr_r', 'the next open item');
  handle(F, 'done', 1300); assert.equal(F.restLen, 60); handle(F, 'tick', 1360); assert.equal(curEx(F).id, 'oap_negr_l', 'the negatives alternate');
  go(F, ['back']); go(F, [['item', 1]]); assert.equal(curEx(F).id, 'oap_hold_r'); assert.equal(setNo(F), 2);
  handle(F, 'done', 1400); assert.equal(F.restLen, 30); handle(F, 'tick', 1430); assert.equal(curEx(F).id, 'oap_hold_r', 'the left arm is skipped: the right arm again'); assert.equal(setNo(F), 3);
  handle(F, 'done', 1440); handle(F, 'tick', 1470); assert.equal(curEx(F).id, 'oap_negr_r', 'done: the next open item (the right negatives, 1 of 3 done)');
});
test('1.14.4 a timed workout row aims at its planned seconds (the hold logged longer does not raise the next target); off the plan the last used numbers', () => {
  const F = oaStart('std-oapush'); go(F, ['done', 'tap', 'done', 'tap']); assert.equal(curEx(F).id, 'oapu_hold_r'); assert.equal(F.reps, 10);
  F.reps = 14; go(F, ['done', 'tap']); assert.equal(curEx(F).id, 'oapu_hold_l'); go(F, ['done', 'tap']); assert.equal(curEx(F).id, 'oapu_hold_r'); assert.equal(F.reps, 10, 'the plan\'s 10 s, not the 14 s held');
  assert.deepEqual(prefillOf(F, { id: 'oapu_hold_r', t: 'time', ls: [0, 14] }), [0, 10]);
  const G = go(mk(), ['start', 'start']); setSetup(G, { ...structuredClone(SETUP), ex: [...structuredClone(SETUP).ex, { id: 'oapu_hold_r', n: 'OA hold right', t: 'time', ls: [0, 14] }] });
  go(G, [pk('oapu_hold_r')]); assert.equal(G.reps, 14, 'not in a workout: the last used seconds (1.14.2)');
  const H = oaStart('std-oapull'); go(H, ['back', pk('wpull')]); assert.deepEqual([H.kg, H.reps], [5, 5], 'weighted pull-ups never done: 5 kg x 5 added');
});
test('1.14.4 the new exercises: names fit the watch, one type each, a group; the server knows the old ones too; Flow.mc alternates the same way', () => {
  const nw = { oap_negr_l: ['Negatives left', 'bw', 'Back'], oap_negr_r: ['Negatives right', 'bw', 'Back'], wpull: ['Weighted pull-ups', 'w', 'Back'],
    oapu_negr_l: ['Negatives left', 'bw', 'Chest'], oapu_negr_r: ['Negatives right', 'bw', 'Chest'], wpush: ['Weighted push-ups', 'w', 'Chest'],
    oap_hold_l: ['OA lock-off left', 'time', 'Back'], oap_hold_r: ['OA lock-off right', 'time', 'Back'], oapu_hold_l: ['OA hold left', 'time', 'Chest'], oapu_hold_r: ['OA hold right', 'time', 'Chest'] };
  for (const [k, [n, t, g]] of Object.entries(nw)) { const it = STD_W.flatMap(w => w.it).find(x => x[0] === k); assert.deepEqual([it[5], it[6], EX_GROUP[k]], [n, t, g], k); assert.ok(n.length <= 18); }
  assert.deepEqual(EX_START.wpull, [5, 5]); assert.deepEqual(EX_START.wpush, [10, 8]);
  for (const [k, , t] of STD_OLD) assert.ok(!STD_W.some(w => w.it.some(x => x[0] === k)) && EX_GROUP[k] && ['bw', 'time'].includes(t), k + ': retired, grouped');
  const fmc = readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8');
  for (const x of ['function altOf(j as Number) as Number {', 'function altNext() as Number {', 'var an = altNext(); // 1.14.4', 'if (an >= 0) { p[1] = an; }',
    'if (it != null && "time".equals(t)) { if (id.equals(it[0]) && numOf(it[2]) > 0) { return [0.0, numOf(it[2])]; } }']) assert.ok(fmc.includes(x), 'Flow.mc ' + x);
});
test('1.14.4 the rest between the arms names the other arm: "NEXT: <name>" where it fits, else the name alone (never cut to "LE.")', async () => {
  const { Dc } = await import('../js/watchdc.js'), { screen, palette } = await import('../js/watchscreens.js');
  for (const dev of ['fenix8solar47mm', 'fenix7pro', 'fr265s', 'fr265']) for (const [id, n, nx] of [['std-oapull', 2, 'OA LOCK-OFF LEFT'], ['std-oapull', 8, 'NEGATIVES LEFT'], ['std-oapush', 2, 'OA HOLD LEFT']]) {
    const F = oaStart(id); let t = 2000; for (let k = 0; k < n; k++) { handle(F, 'done', t); t += F.restLen; handle(F, 'tick', t); }
    handle(F, 'done', t); assert.equal(F.scr, SCR.REST);
    const dc = new Dc({ dev }); screen(dc, F, palette(dev.startsWith('fr')), t + 5, null, { hasTouch: true });
    assert.ok(dc.texts.some(x => x.t === nx || x.t === 'NEXT: ' + nx), `${dev} ${id}: ${dc.texts.map(x => x.t).join(' / ')}`);
  }
});
