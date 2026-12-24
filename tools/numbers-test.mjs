// The rider's numbers (js/numbers.js): times and merging, zones, held heart rate, fitness test results. node --test tools/numbers-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../js/numbers.js';
import { workoutById } from '../js/workouts.js';

test('a changed number gets its time, the others keep theirs', () => {
  const st = { ftp: 260, hrMax: 180, riderKg: 82 }; assert.deepEqual(N.stampNumbers(st, { ftp: 250, hrMax: 180, riderKg: 82 }, 1000), ['ftp']);
  assert.deepEqual(st.numAt, { ftp: 1000 }); assert.equal(st.ftpSrc, 'entered');
  assert.deepEqual(N.stampNumbers(st, structuredClone(st), 2000), [], 'a theme change stamps nothing');
});
test('the newest value of each number wins, whichever device it is from', () => {
  const phone = { ftp: 262, hrMax: 178, theme: 'light', numAt: { ftp: 2000, hrMax: 10 } }, laptop = { ftp: 250, hrMax: 181, theme: 'dark', numAt: { ftp: 1000, hrMax: 3000 } };
  assert.equal(N.mergeNumbers(phone, laptop), true); assert.equal(phone.ftp, 262); assert.equal(phone.hrMax, 181); assert.equal(phone.theme, 'light'); assert.equal(phone.numAt.hrMax, 3000);
});
test('a cleared max heart rate stays cleared on the other device', () => { const a = { hrMax: 190, numAt: { hrMax: 1 } }; N.mergeNumbers(a, { numAt: { hrMax: 5 } }); assert.ok(!('hrMax' in a)); });
test('settings from before the times: own value stays, missing ones are filled, tie takes the newer settings', () => {
  const a = { ftp: 200 }; N.mergeNumbers(a, { ftp: 250, hrMax: 180 }); assert.deepEqual([a.ftp, a.hrMax], [200, 180]); N.mergeNumbers(a, { ftp: 250 }, true); assert.equal(a.ftp, 250);
});
test('weight: a weigh-in newer than the typed value wins and the other way round', () => {
  const a = { riderKg: 80, numAt: { kg: 100 } }; N.mergeNumbers(a, { riderKg: 81.4, riderKgAt: 200 }); assert.equal(a.riderKg, 81.4);
  const b = { riderKg: 80, numAt: { kg: 300 } }; N.mergeNumbers(b, { riderKg: 81.4, riderKgAt: 200 }); assert.equal(b.riderKg, 80);
});
test('only checked numbers go over the line', () => { const p = N.pickNumbers({ ftp: 9999, hrMax: 180, theme: 'x', numAt: { hrMax: 9e15 } }, 1000); assert.ok(!('ftp' in p) && !('theme' in p)); assert.equal(p.hrMax, 180); assert.equal(p.numAt.hrMax, 61000); });
test('zones', () => {
  const z = N.powerZones(200); assert.equal(z.length, 7); assert.deepEqual([z[3].lo, z[3].hi, z[6].hi], [180, 209, null]);
  assert.deepEqual(N.hrZones(180).map(x => [x.lo, x.hi]), [[90, 107], [108, 125], [126, 143], [144, 161], [162, 180]]); assert.equal(N.hrZoneOf(162, 180), 'Z5'); assert.equal(N.hrZoneOf(185, 180), 'Z5'); assert.equal(N.hrZoneOf(60, 180), null);
});
const S = (n, w, hr) => Array.from({ length: n }, (_, i) => [i + 1, 0, typeof w === 'function' ? w(i) : w, 30, 90, typeof hr === 'function' ? hr(i) : hr]);
test('a single strap spike is no max heart rate', () => { assert.equal(N.heldHr(S(200, 100, i => i === 50 ? 220 : 150)), 150); assert.equal(N.heldHr(S(200, 100, i => i >= 100 && i < 106 ? 181 : 150)), 181); });
test('test results', () => { const o = N.testOutcome('ramp', S(300, i => i >= 200 && i < 260 ? 300 : 150, 170)); assert.equal(o.w, 225); assert.equal(o.best, 300); assert.equal(N.testOutcome('ftp20', S(1000, 300, 170)).w, 0); assert.equal(N.testOutcome('ftp20', S(1203, 200, 170)).w, 190); });
test('easy test: the line from easy stages meets the maximum; estimated max widens the range; no line without enough', () => {
  const st = [60, 80, 100, 120].map(w => ({ w, hr: 85 + w * .45 })); const r = N.easyResult(st, 165, true); assert.equal(r.w, Math.round((165 - 85) / .45 * .75)); assert.ok(r.lo < r.w && r.hi > r.w && r.hi - r.lo > N.easyResult(st, 165).hi - N.easyResult(st, 165).lo);
  assert.equal(N.easyResult(st.slice(0, 2), 165).w, 0); assert.equal(N.easyResult([60, 80, 100].map(w => ({ w, hr: 120 })), 165).w, 0, 'a strap that does not move');
  assert.equal(N.hrFromAge(1965, Date.parse('2026-12-24')), 165); assert.deepEqual(N.maxHrOf({ hrMax: 180, birthYear: 1965 }), { v: 180, est: false }); assert.equal(N.maxHrOf({}), null);
});
test('test base: the own FTP, else a careful guess', () => { assert.equal(N.testBase({ ftp: 230, riderKg: 80 }), 230); assert.equal(N.testBase({ ftp: 250, riderKg: 80 }), 160); assert.equal(N.testBase({ ftp: 250, riderKg: 80, ftpSrc: 'entered' }), 250); assert.equal(N.testBase({ ftp: 250, riderKg: 82 }, { w: 268 }), 270); });
test('ramp: the warm-up runs into the first step without a jump, exhaustion comes 10 to 15 min after it with the right FTP', () => {
  const st = workoutById('ramp').steps; assert.equal(st[0].dur, 600); assert.equal(st[0].pct2, st[1].pct); const n = st.slice(1).findIndex(x => x.pct > 100 / .75); assert.ok(n >= 10 && n <= 15, n);
});
test('the automatic FTP step waits two weeks after a test', () => { assert.ok(N.ftpFresh({ ftpSrc: 'test', ftpSrcAt: 1e12 }, 1e12 + 864e5)); assert.ok(!N.ftpFresh({ ftpSrc: 'test', ftpSrcAt: 1e12 }, 1e12 + 15 * 864e5)); assert.ok(!N.ftpFresh({ ftpSrc: 'rides', ftpSrcAt: 1e12 }, 1e12)); });
