// The watch's Today (tools/watch-today.mjs): the plan's workout of today and the suggestions, pure (todayPick, focusOf, whyOf,
// inputsOf) and against the twin's own check (js/watchflow.js setToday keeps what the server sends). The endpoint: tools/watch-test.mjs.
// Usage: node --test tools/watchtoday-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { todayPick, focusOf, whyOf, inputsOf, WHY_WORDS } from './watch-today.mjs';
import { newFlow, setToday, todayList } from '../js/watchflow.js';

const LIST = { rec30: 30, z2_60: 60, z2_45: 45, thr2x20: 70, c_30_15_3x13: 61 };
const wk = id => LIST[id] ? { id, n: id, min: LIST[id] } : null;
const quality = f => f === 'vo2max' ? 'c_30_15_3x13' : 'thr2x20';
const pick = o => todayPick({ wk, quality, ...o });
const ids = r => r.sug.map(x => x.id);

test('suggestions v1: low readiness or a hard yesterday = recovery + endurance 45; fresh = quality of the focus + endurance 60; else endurance + recovery', () => {
  assert.deepEqual(ids(pick({ score: 40 })), ['rec30', 'z2_45']);
  assert.deepEqual(ids(pick({ score: 80, yKind: 'hard' })), ['rec30', 'z2_45'], 'a hard yesterday wins over a high value');
  assert.equal(pick({ score: 80, yKind: 'very hard' }).sug[0].why, 'Hard yesterday');
  assert.deepEqual(ids(pick({ score: 80, focus: 'threshold' })), ['thr2x20', 'z2_60']);
  assert.deepEqual(ids(pick({ score: 80, focus: 'vo2max' })), ['c_30_15_3x13', 'z2_60']);
  assert.deepEqual(ids(pick({ score: 80, hard2: true })), ['z2_60', 'rec30'], 'a hard day two days ago: no quality');
  assert.deepEqual(ids(pick({ score: 65 })), ['z2_60', 'rec30']);
  assert.deepEqual(ids(pick({ score: null })), ['z2_60', 'rec30'], 'no readiness value: the middle way');
  for (const s of [null, 30, 65, 90]) for (const r of pick({ score: s }).sug) {
    assert.ok(r.why.split(' ').length <= WHY_WORDS && r.why.length > 0, `why "${r.why}"`); assert.equal(r.sp, 'trainer'); assert.ok(r.min > 0); }
  assert.deepEqual(ids(pick({ score: 80, quality: () => null })), ['z2_60'], 'no quality workout: only the one that exists');
  assert.equal(pick({ score: 40, sleep: 12 }).sug.length, 2, 'sleep: accepted, not used yet');
});

test('the planned entry: a ride with a known workout = trainer, a ride without = ride, run, strength (its watch workout), rest / other / done', () => {
  const E = (o) => ({ id: 'p1', day: '2026-12-01', at: 1, ...o });
  assert.deepEqual(pick({ entries: [E({ kind: 'ride', title: 'Threshold day', ref: 'thr2x20' })], score: 80 }).today, { id: 'thr2x20', n: 'Threshold day', min: 70, sp: 'trainer' });
  assert.deepEqual(pick({ entries: [E({ kind: 'ride', title: 'Threshold day', ref: 'thr2x20' })], score: 80 }).sug.map(x => x.id), ['z2_60'], 'the planned one is not suggested again');
  assert.deepEqual(pick({ entries: [E({ kind: 'ride', title: 'Coffee ride', minutes: 120 })] }).today, { id: 'p1', n: 'Coffee ride', sp: 'ride', min: 120 });
  assert.deepEqual(pick({ entries: [E({ kind: 'ride', ref: 'nope' })] }).today, { id: 'p1', n: 'Ride', sp: 'ride', min: 60 }, 'an unknown workout: a ride');
  assert.deepEqual(pick({ entries: [E({ kind: 'run', title: 'Easy run', minutes: 40 })] }).today, { id: 'p1', n: 'Easy run', sp: 'run', min: 40 });
  assert.deepEqual(pick({ entries: [E({ kind: 'strength', title: 'Legs', ref: 'w_legs' })] }).today, { id: 'w_legs', n: 'Legs', sp: 'kraft', min: 45 });
  assert.equal(pick({ entries: [E({ kind: 'ride', done: 'a1' })] }).today, null, 'done already');
  assert.equal(pick({ entries: [E({ kind: 'other', title: 'Yoga' })] }).today, null);
  assert.deepEqual(pick({ entries: [E({ kind: 'rest' })], score: 90 }), { today: null, sug: [] }, 'a planned rest day: nothing suggested');
});

test('the focus: the plan\'s ride workouts around today lean to VO2max or threshold (the default)', () => {
  const cat = { thr2x20: 'threshold', ss3x10: 'threshold', vo2_4x4: 'vo2max', c_30_15_3x13: 'vo2max' }, c = id => cat[id] || null;
  assert.equal(focusOf([], c), 'threshold');
  assert.equal(focusOf([{ kind: 'ride', ref: 'vo2_4x4' }, { kind: 'ride', ref: 'c_30_15_3x13' }, { kind: 'ride', ref: 'thr2x20' }], c), 'vo2max');
  assert.equal(focusOf([{ kind: 'ride', ref: 'vo2_4x4' }, { kind: 'ride', ref: 'thr2x20' }], c), 'threshold', 'a tie: threshold');
  assert.equal(focusOf([{ kind: 'run', ref: 'vo2_4x4' }], c), 'threshold', 'only rides count');
});

test('why: at most three words, never empty', () => {
  assert.equal(whyOf('Fresh legs today, go'), 'Fresh legs today'); assert.equal(whyOf(''), 'Today'); assert.equal(whyOf('  Easy  '), 'Easy');
});

test('inputs: yesterday\'s and the day before\'s hardness, form only with recent training, the sleep input for later', () => {
  const now = new Date(2026, 11, 1, 9).getTime(), d = (k, h = 18) => new Date(2026, 11, 1 - k, h).getTime();
  const acts = [{ date: d(1), duration: 3600, p: 160 }, { date: d(2), duration: 3600, p: 40 }, { date: d(20), duration: 3600, p: 50 }], ld = a => a.p;
  const F = { empty: false, ctl: 40, tsb: -5, hist: 60 };
  const I = inputsOf(acts, ld, null, F, now); assert.equal(I.yKind, 'hard'); assert.equal(I.hard2, true); assert.equal(I.x.load.y, 160); assert.equal(I.x.form, -5);
  const J = inputsOf([{ ...acts[0], date: d(3) }, acts[1]], ld, null, F, now); assert.equal(J.yKind, 'rest', 'nothing yesterday'); assert.equal(J.hard2, false, 'the hard day was three days ago');
  assert.equal(inputsOf([], ld, null, { empty: true }, now).yKind, 'rest');
  assert.equal(inputsOf([], ld, null, { empty: true }, now, 72).x.sleep, 72, 'a sleep score given: one more readiness input');
  const h = { days: [{ day: '2026-12-01', rhr: 50 }, { day: '2026-11-30', rhr: 55 }, { day: '2026-11-29', rhr: 55 }, { day: '2026-11-28', rhr: 55 }], latest: { bb: { v: 80, day: '2026-12-01' } } };
  const K = inputsOf([], ld, h, { empty: true }, now); assert.equal(K.x.bb, 80); assert.deepEqual(K.x.rhr, { v: 50, avg: 55 });
});

test('the twin keeps what the server sends (setToday): the planned workout\'s shape; 1.14.1: the suggestions are ignored (the owner: not on the watch for now)', () => {
  const r = pick({ score: 80, entries: [{ id: 'p1', day: 'x', kind: 'run', title: 'Easy run' }] }), F = newFlow({});
  assert.ok(r.sug.length > 0, 'the server still sends suggestions');
  setToday(F, r.today, [...r.sug, { id: 'z2_45', n: 'Endurance 45 min', sp: 'trainer', min: 45, why: 'Easy aerobic', s: [[2700, 160, null, 0, '']], c: 'e' }]);
  assert.equal(todayList(F).length, 1, 'only the planned workout'); assert.deepEqual(F.today, r.today); assert.ok(!('sug' in F));
  const W = { id: 'z2_45', n: 'Endurance 45 min', sp: 'trainer', min: 45, s: [[2700, 160, null, 0, '']], c: 'e' };
  setToday(F, W, r.sug); assert.deepEqual(F.today, W, 'a planned workout not in the list keeps its steps and category');
});
