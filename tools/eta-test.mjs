// The arrival forecast (js/eta.js) against really riding it out second by second with the ride's own physics.
import { secondsLeft, planWatts, fmtLeft } from '../js/eta.js';
import { step, defaultParams } from '../js/physics.js';
import { makeBuiltinTrack } from '../js/routes.js';
import { gradeAt } from '../js/track.js';
let bad = 0; const ok = (c, m, i = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${m} ${i}`); if (!c) bad++; };
const S = { riderKg: 80, bikeKg: 9 }, p = defaultParams(S);
for (const id of ['kurz', 'pass', 'lang']) for (const w of [110, 230]) {
  const t = makeBuiltinTrack(id), d0 = t.length * 0.3; let d = d0, v = 5, s = 0; while (d < t.length) { v = Math.max(0.8, step(v, w, gradeAt(t, d), 0.25, p)); d += v * 0.25; s += 0.25; }
  const a = performance.now(), e = secondsLeft(t, d0, w, S, { v: 5 }), ms = performance.now() - a;
  ok(Math.abs(e - s) / s < 0.02, `${id} at ${w} W: forecast within 2 % of the ride`, `${fmtLeft(e)} vs ${fmtLeft(s)}`); ok(ms < 25, 'quick enough to run in a ride', `${ms.toFixed(1)} ms`);
}
{ const t = makeBuiltinTrack('kurz'), one = secondsLeft(t, 0, 200, S), two = secondsLeft(t, 0, 200, S, { laps: 1 }); ok(two > one * 1.9 && two < one * 2.1, 'a second lap counts'); }
ok(Number.isFinite(secondsLeft(makeBuiltinTrack('pass'), 0, 0, S)), 'no watts: still a number');
ok(planWatts([], 200) === 130 && planWatts(Array(400).fill(210), 200) === 210, 'plans with the last five minutes');
ok(fmtLeft(20) === '< 1 min' && fmtLeft(2280) === '38 min' && fmtLeft(3900) === '1 h 05' && fmtLeft(3590) === '1 h 00', 'reads like a person says it');
process.exit(bad ? 1 : 0);
