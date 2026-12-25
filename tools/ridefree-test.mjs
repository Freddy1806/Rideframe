// 25.12.: a rider's speed and distance stood still for 1 h 40 at 80 W on a 6-10 % climb, on a route nobody had picked.
// Usage: node --test tools/ridefree-test.mjs   (no browser)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { step, defaultParams } from '../js/physics.js';
import { axisTicks } from '../js/ivview.js';
import { rodeSteps, testFtp, rideTest, estimateFTP } from '../js/stats.js';
import { rideStats, zoneTimes, ridePageHTML, lastRideHTML } from '../js/ridepage.js';
import { makeRealTrack } from '../js/routes.js';

const ride = (w, g, kg, secs, v = 0, dt = 1 / 30) => { const p = defaultParams({ riderKg: kg - 10.5, bikeKg: 10.5 }); let d = 0; for (let i = 0; i < secs / dt; i++) { v = step(v, w, g, dt, p); d += v * dt; } return { v, d }; };

test('whoever pedals moves: no standstill on any climb, from a stop or rolling', () => {
  for (const kg of [60, 90, 120, 150]) for (const g of [0, 3, 6.3, 7.2, 10, 15, 20]) for (const w of [25, 50, 80, 150]) for (const v0 of [0, 3]) for (const dt of [1 / 60, 1 / 30, .25]) {
    const r = ride(w, g, kg, 120, v0, dt); assert.ok(r.v > 0.05 && r.d > 5, `${w} W ${kg} kg ${g} %: ${r.v} m/s, ${r.d} m`);
  }
});
test('the crawl costs what it should: never faster than the watts allow; more watts are never slower', () => {
  const p = defaultParams({ riderKg: 109.5, bikeKg: 10.5 });
  for (const g of [6.3, 7.2, 10]) { let last = 0; for (let w = 20; w <= 200; w += 10) { const { v } = ride(w, g, 120, 300);
    assert.ok(v * 120 * 9.81 * Math.sin(Math.atan(g / 100)) <= w * p.drivetrain * 1.01, `${w} W ${g} %: ${v}`); assert.ok(v >= last - 1e-6, `${w} W ${g} %`); last = v; } }
});
test('without watts nothing moves uphill, and the flat is unchanged', () => {
  assert.equal(ride(0, 7, 120, 60).v, 0); const f = ride(150, 0, 85, 600).v * 3.6; assert.ok(f > 25 && f < 38, String(f));
});
test('every real route loads (roads without an edge used to throw: Coast Road and Reine were missing)', () => {
  for (const f of fs.readdirSync(new URL('../assets/dem/', import.meta.url)).filter(f => f.endsWith('.json') && !/^insel_(map|net)/.test(f))) {
    const t = makeRealTrack(JSON.parse(fs.readFileSync(new URL('../assets/dem/' + f, import.meta.url)))); assert.ok(t.length > 1000, f);
  }
});

test('chart axis always reaches past the values (one tick only = a line across the whole page)', () => {
  const ticks = (lo, hi) => { const r = hi - lo || 1, raw = r / 4, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p, st = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p, out = []; for (let k = Math.ceil(lo / st) * st; k <= hi + 1e-9; k += st) out.push(k); return out; };
  for (let a = 3; a < 400; a += 7) for (const d of [0, .5, 1, 3, 7, 11, 24, 48, 90, 200]) { const lo = Math.max(0, a - 5), hi = a + d + 5, t = axisTicks(lo, hi, ticks); assert.ok(t.length >= 2 && t.length < 14 && t[0] <= lo + 1e-6 && t.at(-1) >= hi - 1e-6, `${lo} ${hi}: ${t}`); }
  const one = axisTicks(71, 81, () => [80]); assert.ok(one[0] <= 71 && one.at(-1) >= 81);
});
const samples = (n, w) => Array.from({ length: n }, (_, i) => [i + 1, i * 6, w(i), 21.6, 80, 110]);
const step1 = t => [{ l: 'Warm-up', t: 176, at: 0 }, { l: 'Step 1', t, at: t ? 176 : null }];
test('a test stopped in the warm-up gives no FTP and no intervals; a ridden one does', () => {
  const r = { id: 'a', date: Date.now() - 1e6, duration: 3600, workout: 'Ramp test (FTP) (ended early)', workoutId: 'ramp', ftpTest: 125, samples: samples(3600, () => 80), wSteps: step1(0) };
  assert.equal(rodeSteps(r), false); assert.equal(testFtp(r), 0); assert.equal(rideTest(r), 0); assert.ok(!estimateFTP([r])?.test);
  const ok = { ...r, wSteps: step1(600) }; assert.equal(testFtp(ok), 125); assert.equal(rideTest(ok), 60); assert.equal(estimateFTP([ok]).w, 125);
  assert.equal(testFtp({ ftpTest: 200 }), 200, 'rides from before wSteps count as they did');
  const late = { ...ok, samples: samples(3600, i => i > 3000 ? 300 : 80) }; assert.equal(rideTest(late), 60, 'a sprint in the free ride after the test is not the test');
});
test('ride page: numbers, zones, old rides without samples', () => {
  const r = { id: 'x"1', date: 1, routeId: 'pure', duration: 600, distance: 3600, gain: 12, avgPower: 150, maxPower: 150, samples: samples(600, () => 150) }, S = { ftp: 200, hrMax: 180, riderKg: 75 };
  const s = rideStats(r, S); assert.equal(s.np, 150); assert.equal(s.hr, 110); assert.equal(s.kj, 90); assert.ok(Math.abs(s.kmh - 21.6) < .01); assert.equal(zoneTimes(r, S).power[2].t, 600);
  const ctx = { name: () => '<b>', settings: S, best: () => false }; assert.ok(!ridePageHTML(r, ctx).includes('<h1 class="display"><b>'));
  for (const h of [ridePageHTML(r, ctx), lastRideHTML([r], ctx), ridePageHTML({ id: 'o', date: 1, duration: 0, distance: 0 }, ctx), lastRideHTML([{ id: 'o', date: 1, duration: 60, distance: 100 }], ctx)]) assert.ok(!/NaN|undefined|Infinity/.test(h), h.match(/.{40}(NaN|undefined|Infinity).{20}/)?.[0]);
});
