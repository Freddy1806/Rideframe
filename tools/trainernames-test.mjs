// The trainers' names (js/trainernames.js): what a name may hold, the merge of two copies, the map for the watch, the list, this browser's copy.
// Usage: node --test tools/trainernames-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { btOk, cleanNick, mergeTrainers, nickMap, trainerList, trainerName, noteTrainer, setNick, knownRows, NICK_LEN, NICK_MAX, SEEN_MAX } from '../js/trainernames.js';
import { compact, defaults } from '../js/watchfields.js';

test('a name: at most 16 characters, only what the watch can draw', () => {
  assert.equal(cleanNick("  Papa's   Trainer "), "Papa's Trainer"); assert.equal(cleanNick('Jürgen & Söhne'), 'Jürgen & Söhne'); assert.equal(cleanNick('🚴 Jan <b>"'), 'Jan b');
  assert.equal(cleanNick('A very long trainer name').length, NICK_LEN); assert.equal(cleanNick('A|B\n'), 'AB'); assert.equal(cleanNick(null), '');
  assert.ok(btOk('KICKR CORE 2 5A1F')); for (const x of ['', ' ', 'a\nb', '<b>', 'x'.repeat(41), 5, null, '__proto__']) assert.ok(!btOk(x), String(x));
});
test('merge: per trainer the newest name, removed ones stay removed, junk and future times are harmless', () => {
  const a = { n: { A: { k: 'Mine', at: 10 }, B: { k: 'Dad', at: 30 } }, s: { A: 5 } }, b = { n: { A: { k: '', at: 20 }, B: { k: 'Old', at: 1 } }, s: { A: 9, C: 7 } };
  const m = mergeTrainers(a, b, 100); assert.deepEqual(m, { n: { B: { k: 'Dad', at: 30 }, A: { k: '', at: 20 } }, s: { A: 9, C: 7 } }); assert.deepEqual(mergeTrainers(b, a, 100), m, 'either way round');
  assert.deepEqual(nickMap(m), { B: 'Dad' }); assert.deepEqual(trainerList(m), [{ bt: 'B', k: 'Dad' }, { bt: 'A', k: '' }, { bt: 'C', k: '' }]);
  assert.equal(mergeTrainers({ n: { A: { k: 'x', at: 1e18 } } }, null, 100).n.A.at, 100); for (const x of [null, 5, [], { n: [], s: 'x' }, { n: { A: null } }]) assert.ok(mergeTrainers(x, x));
  const many = { n: {}, s: {} }; for (let i = 1; i < 60; i++) { many.n['T' + i] = { k: 'N' + i, at: i }; many.s['T' + i] = i; }
  const v = mergeTrainers(many, null, 100); assert.equal(Object.keys(v.n).length, SEEN_MAX); assert.equal(Object.keys(v.s).length, SEEN_MAX); assert.deepEqual(Object.keys(nickMap(v)), ['T59', 'T58', 'T57', 'T56', 'T55', 'T54', 'T53', 'T52']);
});
test('the watch config carries the names from 1.15.1 on, at most 8 x 16 characters more', () => {
  const tn = { A: 'Mine' }; assert.deepEqual(compact(defaults(), null, '1.15.1', tn).tn, tn); for (const v of [null, '1.15.0', '27.11.7', 'x']) assert.ok(!('tn' in compact(defaults(), null, v, tn)), String(v));
});
test('this browser: a trainer connected is known, named, renamed, cleared; at most 8 names; the rows are escaped', () => {
  const S = {}; globalThis.localStorage = { getItem: k => S[k] ?? null, setItem: (k, v) => { S[k] = v; } };
  try {
    noteTrainer('KICKR & 5A1F'); assert.equal(trainerName('KICKR & 5A1F'), 'KICKR & 5A1F'); assert.ok(knownRows().includes('KICKR &amp; 5A1F')); assert.equal(knownRows('KICKR & 5A1F'), '');
    assert.ok(setNick('KICKR & 5A1F', 'Mine')); assert.equal(trainerName('KICKR & 5A1F'), 'Mine'); assert.ok(setNick('KICKR & 5A1F', 'Jan')); assert.equal(trainerName('KICKR & 5A1F'), 'Jan', 'twice in one moment: the later one');
    for (let i = 1; i < NICK_MAX; i++) assert.ok(setNick('T' + i, 'N' + i)); assert.equal(setNick('T9', 'N9'), false); assert.ok(setNick('T1', 'M1'), 'a rename still goes');
    assert.ok(setNick('T1', '')); assert.equal(trainerName('T1'), 'T1'); assert.ok(setNick('T9', 'N9')); assert.equal(trainerName(''), 'Trainer');
  } finally { delete globalThis.localStorage; }
});
