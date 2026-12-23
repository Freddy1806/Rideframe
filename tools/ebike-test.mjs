// E-bike simulation (js/ebike.js, 23.12.): the motor model, the battery forecast and the watch's table, against physics one
// can check by hand and against the REAL routes in tools/fixtures/nav/. Usage: node --test tools/ebike-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseValhalla } from './nav-providers.mjs';
import { buildProfile } from '../js/elevation.js';
import { SYSTEMS, BIKES, KINDS, setupOf, modelOf, defaultRiderW, fade, motorW, drainWh, rideStep, feelGrade, pedalW, simulate, forecast, watchPlan, needFrom, autoFactor, validPlan, USABLE, RESERVE, BASE_W, CURVE_N } from '../js/ebike.js';

const prof = f => buildProfile(parseValhalla(JSON.parse(readFileSync(new URL('./fixtures/nav/' + f, import.meta.url), 'utf8'))).pts);
const ramp = (len, pct, h0 = 500) => ({ d: [0, len], e: [h0, h0 + len * pct / 100], len });
const SX = SYSTEMS['bosch-sx'], NUROAD = { id: 'cube-nuroad-hybrid-slt' }, RIDER = { riderKg: 80, ftp: 250 };

test('the list: every bike has a known motor system and kind; the Cube Nuroad Hybrid is the Bosch SX with 400 Wh', () => {
  for (const b of BIKES) { assert.ok(SYSTEMS[b.sys] && KINDS[b.kind] && b.kg > 8 && b.wh >= 200, b.id); }
  const s = setupOf(NUROAD); assert.equal(s.wh, 400); assert.equal(s.kg, 12.9); assert.equal(s.sys, 'bosch-sx'); assert.equal(s.mode, 'auto'); assert.equal(s.canExt, true);
  const M = modelOf({ ...NUROAD, ext: true }, RIDER); assert.equal(M.wh, 650); assert.ok(Math.abs(M.kg - 94.4) < 1e-9); assert.equal(M.usable, 650 * USABLE); assert.equal(M.riderW, 150);
  assert.equal(defaultRiderW(250), 150); assert.equal(defaultRiderW(null), 120);
});
test('own figures win; nonsense is clamped; an unknown bike is a custom one', () => {
  const s = setupOf({ id: 'nope', n: ' <b>Mein  Rad</b> ', kg: 500, wh: 'x', sys: 'strong', kind: 'mtb', mode: 9, riderW: 5, ext: true });
  assert.deepEqual([s.id, s.n, s.kg, s.wh, s.sys, s.kind, s.mode, s.riderW, s.ext], ['custom', 'bMein Rad/b', 60, 400, 'strong', 'mtb', 3, 40, false]);
  assert.equal(setupOf({ ...NUROAD, wh: 500, kg: 15.2 }).wh, 500); assert.equal(setupOf({ ...NUROAD, mode: 1 }).mode, 1);
});
test('the motor: a share of the rider\'s power, capped by peak power and by torque x cadence, gone at 25.5 km/h, nothing without pedalling', () => {
  assert.equal(motorW(SX, 60, 100, 4), 60); assert.equal(motorW(SX, 340, 100, 4, 90), 340);
  assert.ok(Math.abs(motorW(SX, 340, 300, 4, 60) - 60 * 2 * Math.PI) < 1e-9, '60 Nm at 60 rpm = 377 W'); assert.equal(motorW(SX, 340, 300, 4, 120), 600);
  assert.equal(motorW(SX, 340, 0, 4), 0); assert.equal(motorW(SX, 0, 200, 4), 0);
  assert.equal(fade(24 / 3.6), 1); assert.equal(fade(25.5 / 3.6), 0); assert.ok(Math.abs(fade(24.75 / 3.6) - .5) < 1e-9); assert.equal(motorW(SX, 140, 200, 30 / 3.6), 0);
  assert.ok(Math.abs(drainWh(SX, 390) * 3600 - (500 + BASE_W)) < 1e-9, '390 W at the crank cost 500 W from the battery');
});
test('a steady climb by hand: the power balance at the speed the ride settles on, and what the battery pays for it', () => {
  // 10 km at 12 % (slow enough for full support), rider 150 W in Turbo: motor = torque limit at 75 rpm = 471 W. Wheel force = (150 + 471) x 0.975 / v.
  const M = modelOf(NUROAD, { riderKg: 80.1 }), r = simulate(ramp(10000, 12), { M, factor: 340, riderW: 150 });
  const m = 60 * 2 * Math.PI * 75 / 60, v = 10000 / r.sec, theta = Math.atan(.12);
  const need = M.kg * 9.81 * (Math.sin(theta) + Math.cos(theta) * M.crr) * v + .6 * M.cda * v ** 3, have = (150 + m) * .975;
  assert.ok(Math.abs(need - have) / have < 0.02, `power balance at ${(v * 3.6).toFixed(1)} km/h: ${need.toFixed(0)} vs ${have.toFixed(0)} W`);
  assert.ok(Math.abs(r.wh - (m / .78 + BASE_W) * r.sec / 3600) < 2, 'the battery paid motor / efficiency for the whole time');
  assert.equal(r.emptyAt, null); assert.equal(r.left, Infinity);
});
test('an empty battery stops the motor where it ran out; the rest is ridden alone and takes longer', () => {
  const M = modelOf(NUROAD, RIDER), p = ramp(20000, 7), full = simulate(p, { M, factor: 340 }), lim = simulate(p, { M, factor: 340, battery: 200 });
  assert.ok(full.wh > 400); assert.ok(lim.emptyAt > 7000 && lim.emptyAt < 11000, `empty at ${lim.emptyAt}`); assert.equal(lim.left, 0); assert.ok(lim.sec > full.sec * 1.5);
  assert.ok(Math.abs(lim.wh - 200) < 1);
});
test('descents cost almost nothing, flats above 25 km/h run without the motor', () => {
  const M = modelOf(NUROAD, RIDER), down = simulate(ramp(8000, -7, 2000), { M, factor: 340 }), flat = simulate(ramp(20000, 0), { M, factor: 340, riderW: 220 });
  assert.ok(down.wh < 1.5, `down ${down.wh.toFixed(2)} Wh`); assert.equal(pedalW(150, -7), 0); assert.equal(pedalW(150, -4), 75); assert.equal(pedalW(150, 3), 150);
  assert.ok(20000 / flat.sec * 3.6 > 25.5 && flat.wh < 12, `220 W on the flat: ${(20000 / flat.sec * 3.6).toFixed(1)} km/h, ${flat.wh.toFixed(1)} Wh`);
});
test('real route: Alpe d\'Huez on the Cube Nuroad Hybrid (400 Wh): every mode makes it, Turbo uses most of the battery', () => {
  const fc = forecast(prof('valhalla_alpe.json'), { ...NUROAD, riderW: 150 }, RIDER);
  assert.deepEqual(fc.modes.map(m => m.name), ['Eco', 'Tour', 'Sprint', 'Turbo']); assert.ok(fc.modes.every(m => m.ok && m.emptyAt == null)); assert.equal(fc.best, 3);
  assert.ok(fc.modes[3].wh > 280 && fc.modes[3].wh < 350, `Turbo ${fc.modes[3].wh} Wh`); assert.ok(fc.modes[0].wh < fc.modes[1].wh && fc.modes[1].wh < fc.modes[2].wh && fc.modes[2].wh <= fc.modes[3].wh);
  assert.ok(fc.modes[3].sec < fc.modes[0].sec * 0.6 && fc.off.sec > fc.modes[0].sec); assert.equal(fc.auto.capped, true); assert.equal(fc.auto.factor, 340);
  // sanity against the height alone: lifting 92.9 kg by 1116 m is 283 Wh at the wheel; Turbo's motor does about 3/4 of it
  const lift = fc.M.kg * 9.81 * 1116 / 3600; assert.ok(fc.modes[3].wh > lift * .7 / .78 && fc.modes[3].wh < lift * 1.05 / .78);
});
test('real route in two stages (48 km, 1990 m up): Turbo runs dry, Eco lasts, Auto finds the support that just lasts', () => {
  const p = prof('valhalla_stages.json'), fc = forecast(p, { ...NUROAD, riderW: 150 }, RIDER);
  assert.equal(fc.best, 0); assert.ok(fc.modes[3].emptyAt > 30000 && fc.modes[3].emptyAt < 46000, `Turbo empty at ${fc.modes[3].emptyAt}`); assert.equal(fc.modes[3].leftPct, 0);
  assert.equal(fc.auto.capped, false); assert.ok(fc.auto.factor > 60 && fc.auto.factor < 140, `auto ${fc.auto.factor} %`); assert.ok(Math.abs(fc.auto.leftPct - 5) <= 1); assert.equal(fc.auto.emptyAt, null);
  assert.ok(fc.auto.sec < fc.modes[0].sec, 'Auto is faster than Eco: it spends what Eco leaves');
  const ext = forecast(p, { ...NUROAD, riderW: 150, ext: true }, RIDER); assert.ok(ext.best >= 2, 'with the range extender the strong modes last'); assert.ok(ext.M.kg > fc.M.kg);
});
test('the watch\'s table: small, whole numbers, falls to 0 at the finish; Auto on the watch agrees with the forecast', () => {
  const p = prof('valhalla_stages.json'), plan = watchPlan(p, { ...NUROAD, riderW: 150 }, RIDER), fc = forecast(p, { ...NUROAD, riderW: 150 }, RIDER);
  assert.ok(JSON.stringify(plan).length < 900); assert.deepEqual(validPlan(JSON.parse(JSON.stringify(plan))), plan);
  assert.equal(plan.nd.length, 4); for (const r of plan.nd) { assert.equal(r.length, CURVE_N + 1); assert.equal(r[CURVE_N], 0); for (let i = 1; i < r.length; i++) assert.ok(r[i] <= r[i - 1]); }
  assert.deepEqual(plan.nd.map(r => r[0]), fc.modes.map(m => m.wh)); assert.equal(plan.m, -1); assert.equal(plan.wh, 380); assert.equal(plan.cap, 400); assert.equal(plan.kg, 929);
  const a0 = autoFactor(plan, 0, p.len, plan.wh); assert.ok(Math.abs(a0 - fc.auto.factor) <= 12, `watch ${a0.toFixed(0)} %, forecast ${fc.auto.factor} %`);
  assert.equal(autoFactor(plan, p.len, p.len, 30), 340, 'at the finish with battery left: all of it'); assert.equal(autoFactor(plan, 0, p.len, 400 * RESERVE), 0, 'only the reserve left: none');
  assert.ok(autoFactor(plan, 0, p.len, 150) < 60, 'less battery than Eco needs: below Eco, in proportion'); assert.ok(autoFactor(plan, 0, p.len, 150) > 20);
  assert.equal(needFrom(plan.nd, 3, p.len / 2, p.len), plan.nd[3][16]); assert.equal(needFrom(plan.nd, 3, -9, p.len), plan.nd[3][0]);
});
test('riding Auto with the watch\'s rule second by second arrives with the reserve, even with a weaker rider than planned', () => {
  const p = prof('valhalla_stages.json'), M = modelOf({ ...NUROAD, riderW: 150 }, RIDER), plan = watchPlan(p, { ...NUROAD, riderW: 150 }, RIDER);
  for (const pw of [150, 110, 190]) {
    let x = 0, v = 4, bat = plan.wh, f = 0, t = 0;
    while (x < p.len && t < 1e5) { const g = (i => (p.e[i + 1] - p.e[i]) / (p.d[i + 1] - p.d[i]) * 100)(Math.max(0, p.d.findIndex(d => d > x) - 1)), r = pedalW(pw, g);
      if (t % 10 === 0) f = autoFactor(plan, x, p.len, bat);
      const m = bat > 0 ? motorW(M.sys, f, r, v) : 0; bat -= drainWh(M.sys, m); v = Math.max(1, Math.min(12.5, rideStep(v, r, m, g, 1, M))); x += v; t++; }
    assert.ok(bat > 0 && bat < plan.cap * 0.16, `rider ${pw} W: ${bat.toFixed(0)} Wh left at the finish`);
  }
});
test('what the trainer is told: the motor takes gradient away, never below -15 %, a slow start does not flatten a wall', () => {
  assert.equal(feelGrade(8, 0, 3, 93), 8); const g = feelGrade(8, 300, 4, 93); assert.ok(Math.abs(g - (8 - 100 * 300 * .975 / (93 * 9.81 * 4))) < 1e-9 && g < 0.1 && g > -0.2);
  assert.equal(feelGrade(2, 600, 0.5, 93), feelGrade(2, 600, 2.5, 93)); assert.equal(feelGrade(-10, 600, 2.5, 60), -15); assert.equal(feelGrade(30, 0, 3, 93), 20);
});
test('a plan from outside is checked field by field', () => {
  const plan = watchPlan(ramp(5000, 5), NUROAD, RIDER); assert.ok(validPlan(plan));
  for (const bad of [{ kg: 1 }, { md: [] }, { nd: [[1, 2]] }, { m: 7 }, { eff: 120 }, { wh: 1.5 }, { md: [['x', 0], ['y', 1], ['z', 2], ['q', 3]] }]) assert.equal(validPlan({ ...plan, ...bad }), null, JSON.stringify(bad).slice(0, 30));
  assert.equal(validPlan(null), null); assert.equal(validPlan({ ...plan, n: '<i>x</i>' }).n, 'ix/i');
});
