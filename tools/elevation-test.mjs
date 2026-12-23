// The height profile of a route (js/elevation.js, 23.12.) against made-up lines with a known answer and against the REAL
// Valhalla answers in tools/fixtures/nav/ (Bourg-d'Oisans -> Alpe d'Huez, a two-stage Alpine route, Erfurt -> Weimar).
// Usage: node --test tools/elevation-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseValhalla } from './nav-providers.mjs';
import { rawProfile, resample, smooth, limitGrade, reduce, totals, buildProfile, okProfile, eleAt, gradeAt, between, climbLeft, stages, profileSvg, MAX_PTS, MAX_GRADE } from '../js/elevation.js';
import { makeRoute } from '../js/navroute.js';

const fx = f => parseValhalla(JSON.parse(readFileSync(new URL('./fixtures/nav/' + f, import.meta.url), 'utf8')));
/** a straight line north from Erfurt: metres -> points with the heights of h(m) */
const line = (len, h, step = 20) => { const out = []; for (let m = 0; m <= len; m += step) out.push([50.97 + m / 111195, 11.03, h(m)]); return out; };

test('raw profile: metres along, gaps filled from the neighbours, doubles dropped, no heights -> null', () => {
  const p = rawProfile([[50, 11, null], [50.001, 11, 100], [50.001, 11, 100], [50.002, 11, null], [50.003, 11, 120], [50.004, 11, null]]);
  assert.equal(p.d.length, 5); assert.deepEqual(p.e.map(Math.round), [100, 100, 110, 120, 120]);
  assert.ok(Math.abs(p.d[4] - 444.8) < 1, 'four steps of 0.001 degrees of latitude');
  assert.equal(rawProfile([[50, 11, null], [50.001, 11, null]]), null);
  assert.equal(rawProfile([[50, 11, 5]]), null);
});

test('a steady ramp: the climb is the height gained, the gradient is the ramp, two points are enough', () => {
  const p = buildProfile(line(5000, m => 200 + m * 0.08));
  assert.equal(p.up, 400); assert.equal(p.down, 0); assert.equal(p.d.length, 2); assert.ok(Math.abs(p.len - 5000) <= 2);
  assert.ok(Math.abs(gradeAt(p, 2500) - 8) < 0.05); assert.ok(Math.abs(eleAt(p, 2500) - 400) < 1);
  assert.equal(p.hi, 600); assert.equal(p.lo, 200); assert.ok(okProfile(p));
});

test('noise of a terrain model does not count as climbing; real hills do', () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - .5;
  const flat = buildProfile(line(20000, () => 300 + rnd() * 2)); // +-1 m of noise on a flat road, every 20 m
  assert.ok(flat.up <= 5, `a flat road with noise: ${flat.up} m`);
  const hills = buildProfile(line(20000, m => 300 + 40 * Math.sin(m / 20000 * Math.PI * 8) + rnd() * 2)); // four hills of 80 m
  assert.ok(Math.abs(hills.up - 320) <= 16, `four 80 m hills: ${hills.up} m`); assert.ok(Math.abs(hills.down - 320) <= 16);
});

test('a jump of the terrain model (a road under a rock face) is spread out: nothing steeper than 15 %, the total stays', () => {
  const p = buildProfile(line(6000, m => 500 + m * 0.08 + (m > 3000 ? 35 : 0))); // 8 % with a 35 m step
  const steep = Math.max(...p.d.slice(1).map((d, i) => (p.e[i + 1] - p.e[i]) / (d - p.d[i]) * 100));
  assert.ok(steep <= MAX_GRADE + 0.3, `steepest ${steep.toFixed(1)} %`); assert.ok(Math.abs(p.up - 515) <= 2, `up ${p.up}`);
  const l = limitGrade({ d: [0, 100, 200, 300], e: [0, 0, 60, 60] }, 15); // on its own: both sides give way
  assert.ok(l.e[1] > 0 && l.e[2] < 60 && l.e[0] === 0 === (l.e[3] !== 60) === false);
});

test('real answer: Bourg-d\'Oisans -> Alpe d\'Huez climbs about 1115 m (719 -> 1820 m, a few dips), not the 1167 m of adding up raw heights', () => {
  const r = fx('valhalla_alpe.json'), p = buildProfile(r.pts);
  assert.ok(p.up >= 1101 && p.up <= 1125, `up ${p.up}`); assert.ok(p.down <= 25); assert.ok(Math.abs(p.len - 13550) < 40);
  assert.ok(Math.abs(p.e[0] - 719.3) < 3 && Math.abs(p.e[p.e.length - 1] - 1820) < 3, 'start and finish keep their heights');
  assert.ok(p.d.length <= 120, `${p.d.length} points carry the whole climb`);
  const g = p.d.slice(1).map((d, i) => (p.e[i + 1] - p.e[i]) / (d - p.d[i]) * 100); assert.ok(Math.max(...g) <= 15.3 && Math.min(...g) >= -15.3);
  const rt = makeRoute('Alpe', r.pts); assert.equal(rt.climb, p.up, 'the stored route shows the same climb'); assert.equal(rt.descent, p.down); assert.deepEqual(rt.prof.d, p.d);
});

test('real answer in two stages: the stages add up to the route, the second one descends', () => {
  const r = fx('valhalla_stages.json'), p = buildProfile(r.pts); assert.equal(r.legs.length, 2, 'break points make legs; a through point does not');
  const st = stages(p, r.legs.map(l => l.at));
  assert.equal(st.length, 2); assert.ok(Math.abs(st[0].len - 13570) < 60); assert.ok(Math.abs(st[0].up - 1116) <= 12, `stage 1 up ${st[0].up}`);
  assert.ok(Math.abs(st[0].up + st[1].up - p.up) <= 2 && Math.abs(st[0].down + st[1].down - p.down) <= 2 && st[0].len + st[1].len === p.len);
  assert.ok(st[1].down > 1200 && st[1].up > 700);
  assert.ok(climbLeft(p, 0) === p.up && climbLeft(p, p.len) === 0 && climbLeft(p, st[0].to) === st[1].up);
});

test('long routes keep at most 600 points and nearly all of their climb', () => {
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - .5;
  const pts = line(180000, m => 400 + 300 * Math.sin(m / 9000) + 60 * Math.sin(m / 700) + rnd() * 3, 30), fine = buildProfile(pts, { max: 1e6 }), p = buildProfile(pts);
  assert.ok(p.d.length <= MAX_PTS); assert.ok(p.up > fine.up * 0.93 && p.up <= fine.up, `${p.up} of ${fine.up}`);
  for (let i = 1; i < p.d.length; i++) assert.ok(p.d[i] > p.d[i - 1]);
});

test('between: parts of segments, ends clamped; the SVG path spans the box', () => {
  const p = { d: [0, 1000, 2000, 3000], e: [100, 200, 150, 150], len: 3000 };
  assert.deepEqual(between(p, 500, 1500), { up: 50, down: 25, len: 1000 }); assert.deepEqual(between(p, -5, 9999), { up: 100, down: 50, len: 3000 });
  assert.equal(gradeAt(p, 0), 10); assert.equal(gradeAt(p, 1000), -5); assert.equal(gradeAt(p, 2999), 0); assert.equal(eleAt(p, 1500), 175);
  assert.deepEqual(stages(p, [1000, 1000, 5000]).map(s => [s.from, s.to, s.up, s.down]), [[0, 1000, 100, 0], [1000, 3000, 0, 50]]);
  const s = profileSvg(p, 300, 60); assert.ok(s.d.startsWith('M0.0 ') && s.d.endsWith('Z') && s.x(3000) === 300); assert.equal(profileSvg({ d: [0], e: [1] }, 10, 10), null);
  assert.equal(totals(reduce(smooth(resample(p, 50), 100), 1)).up > 90, true);
});
