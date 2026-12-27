// A structured workout on Strava (js/workoutlaps.js, owner 08.12.): the steps as ridden from the recorder's log (pause, Next step,
// ended early, +/- watts, repeated sets), old rides without a log, the laps in the TCX (js/tcx.js) and the upload's name and
// description (js/stravaup.js uploadText). A small ride loop drives js/workouts.js exactly like js/ride.js does, one tick a second.
// Usage: node --test tools/workoutlaps-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/workoutlaps.js';
import { workoutById, setFtp, runInit, runTick, runNext, isHard, pctAt, tunedTarget } from '../js/workouts.js';
import { toTCX } from '../js/tcx.js';
import { uploadText } from '../js/stravaup.js';

const FTP = 280;
/** a ride: one tick a second. ev: { [ride second]: 'next' | 'stop' | ['pause', s] | ['tune', W] }. Power = target - 3 (+5 on the hard steps), HR 140 / 175.
 *  Returns the ride record (samples, duration, avgPower, workout, workoutId, wSteps) like js/ride.js saves it. */
function ride(w, ev = {}, extra = 0) {
  setFtp(FTP); const run = runInit(), log = L.newLog(), samples = []; let t = 0, wall = 0, adj = 0, on = true, paused = 0;
  const now = () => { const st = w.steps[run.i]; if (!on || !st) return null; const b = Math.round(pctAt(st, t - run.t0) / 100 * FTP); return { i: run.i, w: tunedTarget(st, b, adj), hard: isHard(st) }; }; // js/workouts.js workoutState's plateau, without its O(steps²) series
  while (wall < 6 * 3600) {
    wall++;
    if (paused > 0) { paused--; continue; } // a pause: the ride clock stands, nothing is recorded
    const e = ev[t]; if (e === 'stop') on = false; else if (e === 'end') break; else if (e === 'next') runNext(w, run, t); else if (e?.[0] === 'pause') { paused = e[1]; ev[t] = null; continue; } else if (e?.[0] === 'tune') adj += e[1];
    const was = now(); t++; // this second is ridden at the target running at its start
    if (on) { runTick(w, run, t); const s = now();
      if (s) L.logTick(log, s.i, t, s.w, 1, run.t0); else { L.logDone(log, run.t0); on = false; if (!extra) { samples.push([t, t * 8, was.w - 3 + (was.hard ? 5 : 0), 30, 90, was.hard ? 175 : 140]); break; } } }
    else if (!extra-- && !ev[t] && Object.keys(ev).every(k => +k < t)) break;
    samples.push([t, t * 8, was ? was.w - 3 + (was.hard ? 5 : 0) : 150, 30, 90, was?.hard ? 175 : 140]);
  }
  const avg = Math.round(samples.reduce((a, s) => a + s[2], 0) / samples.length);
  return { id: 'r1', date: Date.UTC(2026, 11, 8, 18), duration: t, distance: t * 8, gain: 0, samples, avgPower: avg, workout: w.name, workoutId: w.id, wSteps: L.riddenSteps(w, log, { ftp: FTP }) };
}
const starts = w => { const o = []; let s = 0; for (const x of w.steps) { o.push(s); s += x.dur; } return o; };

test('kinds: warm-up (openers too), work, rest, cool-down; tempo and builder types', () => {
  setFtp(FTP);
  const k = L.kindsOf(workoutById('vo2_5x3').steps), st = workoutById('vo2_5x3').steps;
  assert.deepEqual(st.map((s, i) => [s.label, k[i]]).filter(([l]) => /Opener|VO2max 1|Rest|Cool/.test(l)).slice(0, 6),
    [['Opener 1/3', 'warm'], ['Opener 2/3', 'warm'], ['Opener 3/3', 'warm'], ['VO2max 1/5', 'work'], ['Rest', 'rest'], ['Rest', 'rest']]);
  assert.equal(k.at(-1), 'cool');
  assert.deepEqual(L.kindsOf(workoutById('tempo2x15').steps), ['warm', 'warm', 'warm', 'work', 'rest', 'work', 'cool']);
  assert.deepEqual(L.kindsOf([{ type: 'warmup', pct: 50, dur: 60 }, { type: 'work', pct: 80, dur: 60 }, { type: 'recover', pct: 50, dur: 60 }, { type: 'work', pct: 80, dur: 60 }, { type: 'other', pct: 40, dur: 60 }]),
    ['warm', 'work', 'rest', 'work', 'cool']);
  assert.equal(L.kindsOf(workoutById('ftp20').steps).filter(x => x === 'work').length, 1); // the free 20 min test is the work
});

test('ridden as planned: every step once, at its planned second, target and result per interval, three sets of 13', () => {
  const w = workoutById('c_30_15_3x13'), r = ride(w), S0 = starts(w);
  assert.equal(r.wSteps.length, w.steps.length);
  r.wSteps.forEach((s, i) => { assert.equal(s.at, S0[i], 'start of ' + i); assert.equal(s.t, w.steps[i].dur); assert.equal(s.s, undefined); });
  const W = L.workoutForStrava(r);
  assert.equal(W.title, '30 / 15 · 3 × 13');
  assert.deepEqual(W.summary.sets.map(s => [s.n, s.done, s.target, s.w, s.hr]), [[13, 13, 370, 372, 175], [13, 13, 370, 372, 175], [13, 13, 370, 372, 175]]);
  assert.equal(W.summary.work.length, 39); assert.equal(W.summary.workT, 39 * 30);
  const row = W.summary.rows.find(x => x.kind === 'work'); assert.deepEqual([row.target, row.planned, row.ridden, row.w, row.wMax, row.hr, row.cad], [370, 30, 30, 372, 372, 175, 90]);
  assert.equal(W.text.split('\n')[0], '30 / 15 · 3 × 13 · target 370 W');
  assert.equal(W.text.split('\n')[1], 'Set 1: 13/13 · avg 372 W · 175 bpm');
  assert.match(W.text.split('\n')[4], /^Work total 19:30 at 372 W · ride 1:\d\d:\d\d, avg \d+ W$/);
  assert.equal(W.text.split('\n').length, 5); // per set, not 39 lines
});

test('a pause stops the clock: the boundaries stay on the ride seconds, nothing shifts', () => {
  const w = workoutById('vo2_5x3'), S0 = starts(w), k = w.steps.findIndex(s => s.label === 'VO2max 2/5');
  const r = ride(w, { [S0[k] + 60]: ['pause', 300] });
  assert.equal(r.wSteps[k].at, S0[k]); assert.equal(r.wSteps[k].t, 180); assert.equal(r.wSteps[k + 1].at, S0[k + 1]);
  assert.ok(r.wSteps.every(s => !s.s));
});

test('Next step: a rest cut short and a whole interval skipped; later steps move up with the ride', () => {
  const w = workoutById('vo2_5x3'), S0 = starts(w), k = w.steps.findIndex(s => s.label === 'VO2max 2/5');
  const r = ride(w, { [S0[k - 1] + 100]: 'next', [S0[k] - 80 + 10]: 'next' }); // rest after #1 ends 80 s early, #2 skipped after 10 s
  assert.equal(r.wSteps[k - 1].s, 'x'); assert.equal(r.wSteps[k - 1].t, 100);
  assert.equal(r.wSteps[k].at, S0[k] - 80); assert.equal(r.wSteps[k].t, 10); assert.equal(r.wSteps[k].s, 'x');
  assert.equal(r.wSteps[k + 1].at, S0[k] - 70); // the rest after #2 starts right away
  const W = L.workoutForStrava(r), lines = W.text.split('\n');
  assert.equal(lines[0], 'VO2max 5 × 3 · target 336 W');
  assert.equal(lines[1], 'VO2max 1/5: 3:00 · avg 338 W · 175 bpm');
  assert.equal(lines[2], 'VO2max 2/5: 0:10 of 3:00 · avg 338 W · 175 bpm');
  assert.equal(W.summary.done, 4);
  // two presses in one second: the step in between was never ridden (0 s) and is marked skipped, no lap for it
  const r2 = ride(w, { [S0[k] + 20]: 'next', [S0[k] + 21]: 'next' });
  assert.equal(r2.wSteps[k + 1].s, 'x');
  assert.ok(!L.workoutMarks(r2.wSteps, [], r2.duration).marks.includes(undefined));
});

test('ended early: the interval it ended in is partial, the rest not reached; header says so, sets count what was done', () => {
  const w = workoutById('c_30_15_3x13'), S0 = starts(w), k = w.steps.findIndex(s => s.label === '30 / 15 · set 3 · 12/13');
  const r = ride(w, { [S0[k] + 12]: 'end' });
  assert.equal(r.wSteps[k].s, 'p'); assert.equal(r.wSteps[k].t, 12); assert.equal(r.wSteps[k + 1].s, 'n'); assert.equal(r.wSteps.at(-1).at, null);
  const W = L.workoutForStrava(r), lines = W.text.split('\n');
  assert.equal(lines[0], '30 / 15 · 3 × 13 · target 370 W · ended early');
  assert.equal(lines[3], 'Set 3: 11/13 · avg 372 W · 175 bpm');
  // "ride on freely" in the 3D ride: the log stops, the free riding after it is no step
  const r2 = ride(w, { [S0[k] + 12]: 'stop', [S0[k] + 600]: 'end' });
  assert.equal(r2.wSteps[k].t, 12); assert.equal(r2.duration, S0[k] + 600);
  assert.equal(L.workoutMarks(r2.wSteps, [], r2.duration).marks.at(-1), S0[k] + 12);
});

test('+/- watts on the intervals: the target per interval is what the trainer held, time-weighted', () => {
  const w = workoutById('vo2_5x3'), S0 = starts(w), k = w.steps.findIndex(s => s.label === 'VO2max 3/5');
  const r = ride(w, { [S0[k] + 90]: ['tune', 10] }); // half of #3 at +10, then #4 and #5 at +10
  const work = r.wSteps.filter(s => s.k === 'work').map(s => s.w);
  assert.deepEqual(work, [336, 336, 341, 346, 346]);
  const W = L.workoutForStrava(r), lines = W.text.split('\n');
  assert.equal(lines[0], 'VO2max 5 × 3 · targets 336–346 W');
  assert.equal(lines[3], 'VO2max 3/5: 3:00 · avg 343 W (target 341 W) · 175 bpm');
});

test('a ride after the workout: free riding before and after keeps its own laps, none inside the workout', () => {
  const w = workoutById('vo2_5x3'), r = ride(w, {}, 300), last = r.wSteps.at(-1), end = last.at + last.t;
  const M = L.workoutMarks(r.wSteps, [5, 400, end + 100], r.duration);
  assert.ok(M.marks.includes(end + 100)); assert.ok(!M.marks.includes(400)); assert.ok(!M.marks.includes(5));
  assert.equal(M.kindAt(r.wSteps.find(s => s.k === 'rest').at), 'rest');
  assert.equal(M.marks.length, w.steps.length + 1); // a cut at every step start but the first (0), at the workout's end and at the climb after it
});

test('old rides (no log): the planned steps only when the saved intervals prove nothing was skipped', () => {
  const w = workoutById('vo2_5x3'), S0 = starts(w), r = ride(w), hard = w.steps.map((s, i) => i).filter(i => w.steps[i].pct >= 88);
  const ivs = hard.map(i => ({ name: w.steps[i].label, at: S0[i], t: w.steps[i].dur, w: 338, target: 336, ftp: FTP }));
  const old = { ...r, wSteps: undefined, ivs };
  const st = L.stepsOfRec(old, w);
  assert.deepEqual(st.map(s => [s.at, s.t, s.k]), r.wSteps.map(s => [s.at, s.t, s.k]));
  assert.ok(L.workoutForStrava(old, w).text.startsWith('VO2max 5 × 3 · target 336 W\nVO2max 1/5: 3:00 · avg 338 W'));
  assert.equal(L.stepsOfRec({ ...old, ivs: ivs.map((x, j) => j === 3 ? { ...x, at: x.at - 60 } : x) }, w), null); // something was skipped before #4
  assert.equal(L.stepsOfRec({ ...old, ivs: ivs.slice(0, 4) }, w), null); // ended inside / before #5
  assert.equal(L.stepsOfRec({ ...old, workout: w.name + ' (ended early)' }, w), null);
  assert.equal(L.stepsOfRec({ ...old, ivs: undefined }, w), null); // nothing to check against (Pure)
  assert.equal(L.stepsOfRec(old, null), null);
  const cut = L.stepsOfRec({ ...old, duration: r.duration - 200 }, w); // ended in the cool-down: fine, the rest is "not reached"
  assert.equal(cut.at(-1).s, 'p');
  const early = ride(w, { 300: 'end' }); // ended in the warm-up: not one interval, nothing to show (the upload keeps its old text)
  assert.equal(early.wSteps[0].s, 'p'); assert.equal(L.workoutForStrava(early), null);
});

test('long workouts without sets: one line "Intervals", never more than 12 interval lines', () => {
  const steps = Array.from({ length: 20 }, (_, i) => [{ dur: 60, pct: 120, label: `On ${i + 1}/20` }, { dur: 60, pct: 50, label: 'Rest' }]).flat();
  const w = { id: 'x', name: '20 × 1 min', steps }, r = ride(w), W = L.workoutForStrava(r);
  assert.deepEqual(W.text.split('\n').slice(0, 2), ['20 × 1 min · target 336 W', 'Intervals: 20/20 · avg 338 W · 175 bpm']);
  const over = L.workoutForStrava(ride(workoutById('over_under'))).text.split('\n');
  assert.deepEqual(over.slice(1, 4).map(l => l.replace(/ · .*/, '')), ['Set 1: 6/6', 'Set 2: 6/6', 'Set 3: 6/6']);
  assert.equal(over[0], 'Over-Unders 3 × 9 · targets 266–294 W');
  const pyr = L.workoutForStrava(ride(workoutById('pyramid'))).text.split('\n');
  assert.equal(pyr.length, 9); assert.match(pyr[1], /^Pyramid 1: 1:00 · avg \d+ W \(target 336 W\) · 175 bpm$/);
});

test('TCX: a lap at every step, Resting for the recoveries, the title branded once', () => {
  const w = workoutById('vo2_5x3'), r = ride(w), x = toTCX(r, 'VO2max 5 × 3', null);
  const laps = [...x.matchAll(/<Lap StartTime="[^"]+"><TotalTimeSeconds>(\d+)<\/TotalTimeSeconds>[\s\S]*?<Intensity>(\w+)<\/Intensity>/g)].map(m => [+m[1], m[2]]);
  assert.equal(laps.length, w.steps.length);
  assert.deepEqual(laps.map(l => l[0]), w.steps.map(s => s.dur));
  assert.deepEqual(laps.map(l => l[1]), L.kindsOf(w.steps).map(k => k === 'rest' ? 'Resting' : 'Active'));
  assert.match(x, /<Notes>RIDEFRAME · VO2max 5 × 3<\/Notes>/);
  assert.match(toTCX(r, 'RIDEFRAME · VO2max 5 × 3', null), /<Notes>RIDEFRAME · VO2max 5 × 3<\/Notes>/);
  // a ride without a workout keeps its climbs as laps, as before
  const free = { ...r, wSteps: undefined, lapMarks: [600, 1200] }, fl = (toTCX(free, 'Reine–Å').match(/<Lap /g) || []).length;
  assert.equal(fl, 3);
});

test('upload: "RIDEFRAME · <workout>" and the intervals first; other rides keep their name, branded once, never twice', () => {
  const w = workoutById('c_30_15_3x13'), r = { ...ride(w), erg: true, gain: 120 }, W = L.workoutForStrava(r);
  const u = uploadText(r, 'Passo Demo', W);
  assert.equal(u.name, 'RIDEFRAME · 30 / 15 · 3 × 13');
  assert.ok(u.description.startsWith('30 / 15 · 3 × 13 · target 370 W\nSet 1: 13/13'));
  assert.match(u.description, /\n\n\d+\.\d km · 120 m climb\nRidden in RIDEFRAME/);
  assert.ok(!/Intervals:\n/.test(u.description) && u.description.length < 2000);
  assert.equal(uploadText({ ...r, workout: w.name + ' (ended early)' }, 'x', L.workoutForStrava({ ...r, workout: w.name + ' (ended early)' })).name, 'RIDEFRAME · 30 / 15 · 3 × 13');
  const free = { distance: 20000, gain: 300, avgPower: 190, duration: 3600 };
  assert.equal(uploadText(free, 'Reine–Å').name, 'RIDEFRAME · Reine–Å');
  assert.equal(uploadText(free, 'RIDEFRAME · Reine–Å').name, 'RIDEFRAME · Reine–Å');
  assert.equal(uploadText({ ...free, outdoor: true }, 'Morning ride').name, 'RIDEFRAME · Morning ride');
  for (const x of [uploadText({ ...free, erg: true }, 'Reine–Å'), uploadText({ ...r, erg: true }, 'x', W)]) assert.ok(!/ERG|held/.test(x.name + x.description), x.name + x.description); // 27.12. (owner): nothing about ERG
  assert.equal(uploadText({ ...free, erg: true }, 'Reine–Å').name, 'RIDEFRAME · Reine–Å');
  assert.equal(L.brand('rideframe: Test'), 'RIDEFRAME · Test');
});
