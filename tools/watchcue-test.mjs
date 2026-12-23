// 1.14.5 (the owner 22.12.: the headphones said "lap 6, 20 seconds" once the round was over; he wants to know at the START of a round what
// comes): the round cues and the round's card. js/watchflow.js roundCue / preCue / CUE_TAB / cuePlay / wkRk / roundCard / cardOn /
// markOn and where the flow fires them, mirrored by garmin/source/Flow.mc (+ RideframeApp.vibe / tone, Draw.trCard / markTxt,
// garmin/tests/ZzCueTest.mc). Usage: node --test tools/watchcue-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFlow, handle, SCR, MENU, tPages, workouts, curEx, setNo, planItem, restLeft, roundCue, preCue, CUE_TAB, cuePlay, wkRk, roundCard, cardOn, markOn,
  RC_TV, RC_VIB, RC_OFF, RC_LABS, RK_REST, RK_WORK, RK_LAST, RK_DONE, CARD_S, PRE_LONG, PRE_MIN, TN_HI, TN_LO, TN_KEY, TN_OK, VERSION } from '../js/watchflow.js';
import { newWk, newRide, wkFallback, wkAt } from '../js/watchtrainer.js';
import { navSub } from '../js/watchscreens.js';
import { TOP } from '../js/watchfields.js';

const rd = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const T0 = 100000;
/** a trainer ride on the built-in 30 / 15 (FTP 250) at ride second 0, Round cues m */
function wkFlow(m = RC_TV) {
  const F = newFlow(null, { id: () => 'x', rcm: m }); F.wk = newWk(wkFallback(250)); F.wkSum = F.wk; F.tr = newRide(T0, 100); F.scr = SCR.TREC; return F;
}
/** n seconds of the ride; the cues of each second as [second, cue] */
function ride(F, n) { const out = []; for (let k = 0; k < n; k++) { const t = F.tr.ts + 1; handle(F, 'tick', t); for (const c of F.cues.splice(0)) out.push([F.tr.t, c]); } return out; }
/** the ride second where step i of W starts */
const at = (W, i) => W.dur.slice(0, i).reduce((a, b) => a + b, 0);
/** the first step of rep r (1-based) in set s (1-based) of the 30 / 15 */
function repStep(W, s, r) { for (let i = 0; i < W.dur.length; i++) { const v = W.pos[i], rp = (v & 127) - 1, sp = ((v >> 14) & 127) - 1; if (W.hard[i] && rp === r - 1 && sp === s - 1) return i; } return -1; }

test('1.14.5 roundCue: work / recovery / the last round by kind, nothing without a change, Off silences the rounds, the end cues always', () => {
  for (const m of [RC_TV, RC_VIB]) assert.deepEqual([RK_WORK, RK_REST, RK_LAST, RK_DONE].map(k => roundCue(3, 4, k, m)), ['work', 'recov', 'last', 'fin'], 'setting ' + m);
  assert.deepEqual([RK_WORK, RK_REST, RK_LAST, RK_DONE].map(k => roundCue(3, 4, k, RC_OFF)), ['', '', '', 'fin'], 'Off: only the end (as "done" before)');
  assert.deepEqual([RK_WORK, RK_REST, RK_LAST, RK_DONE].map(k => roundCue(4, 4, k, RC_TV)), ['', '', '', ''], 'the same step: nothing');
});
test('1.14.5 preCue: 3-2-1 before a step longer than 20 s ends, only the 1 for 6 .. 20 s, nothing for 5 s or less or with Off', () => {
  const ticks = (d, m = RC_TV) => { const r = []; for (let l = d; l >= 0; l--) if (preCue(d, l, m)) r.push(l); return r; };
  assert.deepEqual(ticks(30), [3, 2, 1], 'a 30 s interval'); assert.deepEqual(ticks(90), [3, 2, 1], 'a rest of 90 s'); assert.deepEqual(ticks(21), [3, 2, 1]);
  assert.deepEqual(ticks(20), [1], '20 s: one tick'); assert.deepEqual(ticks(15), [1], 'a 15 s float: one tick, not three'); assert.deepEqual(ticks(6), [1]);
  assert.deepEqual(ticks(5), [], '5 s and less: none'); assert.deepEqual(ticks(2), []);
  assert.deepEqual(ticks(30, RC_VIB), [3, 2, 1], 'Vibration only ticks too (no tone)'); assert.deepEqual(ticks(30, RC_OFF), [], 'Off: none');
  assert.deepEqual([PRE_LONG, PRE_MIN, CARD_S], [20, 5, 4]);
});
test('1.14.5 THE cue table: work a strong double rising, recovery one soft falling, the last round one pulse and one note more, the tick short; tones only with Tone + vibration', () => {
  const vib = c => CUE_TAB[c][0], tone = c => CUE_TAB[c][1], on = v => v.filter((x, i) => i % 2 === 0 && x > 0).length, ms = v => v.reduce((a, x, i) => a + (i % 2 ? x : 0), 0);
  for (const [k, e] of Object.entries(CUE_TAB)) {
    assert.ok(e[0].length >= 2 && e[0].length % 2 === 0 && e[0].every((x, i) => i % 2 ? x > 0 && x <= 1000 : x >= 0 && x <= 100), k + ': vibration pairs');
    assert.ok(e[1].length % 2 === 0 && e[1].every((x, i) => i % 2 ? x > 0 && x <= 500 : x >= 200 && x <= 4000), k + ': tone pairs');
    assert.ok([0, TN_HI, TN_LO, TN_KEY, TN_OK].includes(e[2]) && (e[1].length > 0) === (e[2] > 0), k + ': a built-in tone exactly when it has a tone');
  }
  assert.equal(on(vib('work')), 2); assert.equal(Math.min(...vib('work').filter((x, i) => i % 2 === 0 && x > 0)), 100, 'work: two strong pulses');
  assert.equal(on(vib('recov')), 1); assert.ok(vib('recov')[0] <= 60, 'recovery: one soft pulse');
  assert.equal(on(vib('last')), 3); assert.deepEqual(vib('last').slice(0, vib('work').length), vib('work'), 'the last round: work + one pulse');
  const hz = c => tone(c).filter((x, i) => i % 2 === 0), rising = a => a.every((x, i) => !i || x > a[i - 1]), falling = a => a.every((x, i) => !i || x < a[i - 1]);
  assert.ok(rising(hz('work')) && rising(hz('last')) && rising(hz('fin')), 'work, the last round and the end rise'); assert.ok(falling(hz('recov')), 'recovery falls');
  assert.equal(hz('last').length, hz('work').length + 1, 'the last round: one note more'); assert.deepEqual([CUE_TAB.work[2], CUE_TAB.recov[2], CUE_TAB.last[2], CUE_TAB.pre[2], CUE_TAB.fin[2]], [TN_HI, TN_LO, TN_HI, TN_KEY, TN_OK]);
  assert.ok(ms(vib('pre')) <= 50 && tone('pre').length === 2 && tone('pre')[1] <= 50, 'the tick: at most 50 ms, one short note (no nuisance in 15 s floats)');
  assert.ok(ms(vib('fin')) >= 600, 'the end: one long vibration');
  assert.deepEqual(cuePlay('work', RC_TV), { vibe: vib('work'), tone: tone('work'), tone0: TN_HI }); assert.deepEqual(cuePlay('work', RC_VIB), { vibe: vib('work'), tone: [], tone0: 0 }, 'Vibration only: no tone');
  assert.deepEqual(cuePlay('fin', RC_OFF).tone, [], 'Off: the end vibrates, no tone'); assert.deepEqual(cuePlay('set', RC_TV).tone, [], 'the old cues keep their vibration and get no tone');
  assert.deepEqual(cuePlay('hold', RC_TV).tone, tone('recov'), 'the hold reached its seconds: the falling tone (let go)');
});
test('1.14.5 the cue table, roundCue and preCue are the same in Flow.mc; RideframeApp plays vibration and tone from it', () => {
  const mc = rd('garmin/source/Flow.mc'), app = rd('garmin/source/RideframeApp.mc');
  const C = { C_WORK: 'work', C_RECOV: 'recov', C_LASTR: 'last', C_PRE: 'pre', C_FIN: 'fin', C_HOLD: 'hold', C_REST: 'rest', C_PR: 'pr', C_LAP: 'lap', C_DONE: 'done', C_ERROR: 'error', C_TICK: 'tick', C_TAP: 'tap', C_STOP: 'stop', C_SEG: 'seg' };
  const body = f => { const i = mc.indexOf('function ' + f + '('); return mc.slice(i, mc.indexOf('\n}\n', i)); };
  const tab = (f, num) => { const out = {}; for (const m of body(f).matchAll(/if \(c == (C_\w+)(?: \|\| c == (C_\w+))?\) \{ return ([^;]+); \}/g)) for (const k of [m[1], m[2]].filter(Boolean)) out[C[k]] = num ? m[3] : JSON.parse(m[3].replace(/ as Array<Number>/, '')); return out; };
  const v = tab('cueVibe'), t = tab('cueTone'), t0 = tab('cueTone0', true), TN = { TN_HI, TN_LO, TN_KEY, TN_OK };
  for (const k of Object.values(C)) { assert.deepEqual(v[k], CUE_TAB[k][0], 'cueVibe ' + k); assert.deepEqual(t[k] || [], CUE_TAB[k][1], 'cueTone ' + k); assert.equal(t0[k] ? TN[t0[k]] : 0, CUE_TAB[k][2], 'cueTone0 ' + k); }
  assert.match(body('cueVibe'), /return \[60, 150\] as Array<Number>; \/\/ set, start, fuel/); assert.deepEqual(CUE_TAB.set[0], [60, 150]);
  for (const [k, x] of Object.entries({ C_WORK: 14, C_RECOV: 15, C_LASTR: 16, C_PRE: 17, C_FIN: 18, O_RCUE: 15, RC_TV, RC_VIB, RC_OFF, RK_REST, RK_WORK, RK_LAST, RK_DONE, CARD_S, PRE_LONG, PRE_MIN, TN_HI, TN_LO, TN_KEY, TN_OK })) assert.ok(mc.includes(`const ${k} = ${x};`), 'Flow.mc ' + k);
  assert.ok(mc.includes(`const RC_LABS = ${JSON.stringify(RC_LABS).replace(/,/g, ', ')};`), 'RC_LABS'); assert.ok(mc.includes(`const M_CUES = "${MENU.CUES}";`));
  for (const s of ['if (p == c) { return -1; }', 'if (k == RK_DONE) { return C_FIN; }', 'if (m == RC_OFF) { return -1; }', 'return k == RK_WORK ? C_WORK : (k == RK_LAST ? C_LASTR : C_RECOV);',
    'if (m == RC_OFF || d <= PRE_MIN || left < 1) { return -1; }', 'return (d > PRE_LONG ? left <= 3 : left == 1) ? C_PRE : -1;']) assert.ok(mc.includes(s), 'Flow.mc ' + s);
  for (const s of ['var v = cueVibe(c)', 'new Attention.VibeProfile(v[i], v[i + 1])', 'if (flow.rcm == RC_TV) { tone(c); }', '!(Attention has :playTone) || !System.getDeviceSettings().tonesOn', '(Attention has :ToneProfile)',
    'new Attention.ToneProfile(t[j], t[j + 1])', 'Attention.TONE_ALERT_HI', 'Attention.TONE_ALERT_LO', 'Attention.TONE_KEY', 'Attention.TONE_SUCCESS', 'f.setRcm(Application.Storage.getValue("rcue"));', 'Application.Storage.setValue("rcue", flow.rcm);'])
    assert.ok(app.includes(s), 'RideframeApp.mc ' + s);
  assert.ok(!/Attention\.vibrate\(\[new/.test(app), 'no vibration pattern outside the table');
});
test('1.14.5 the trainer: every step\'s start cues its kind and shows the card CARD_S s; the 3-2-1 before it; the laps stay; the end "fin"', () => {
  const F = wkFlow(), W = F.wk, r7 = repStep(W, 1, 7), c = ride(F, at(W, r7));
  assert.equal(W.i, r7); assert.equal(F.tr.lapN, r7, 'a lap at every step boundary (Strava\'s intervals)');
  const starts = c.filter(x => x[1] !== 'pre'); assert.equal(starts.length, r7, 'one cue per new step');
  for (const [t, k] of starts) { const i = W.dur.findIndex((d, j) => at(W, j) === t); assert.equal(k, roundCue(i - 1, i, wkRk(W, i), RC_TV), 'step ' + i + ' at ' + t); }
  const pre = c.filter(x => x[1] === 'pre').map(x => x[0]), st = at(W, r7);
  assert.deepEqual(pre.slice(-1), [st - 1], 'the 15 s float before round 7: one tick at 1 s'); assert.deepEqual(c.at(-1), [st, 'work'], 'round 7: work');
  assert.ok(cardOn(F, F.tr.ts) && F.rcI === r7, 'the card is on');
  const tS = F.tr.ts; ride(F, CARD_S - 1); assert.ok(cardOn(F, F.tr.ts), 'CARD_S - 1 s later still on'); ride(F, 1); assert.ok(!cardOn(F, F.tr.ts), 'gone after CARD_S s'); assert.equal(F.rcU, 0); assert.equal(F.tr.ts, tS + CARD_S);
  const c2 = ride(F, 30 - CARD_S); assert.deepEqual(c2.map(x => x[1]), ['pre', 'pre', 'pre', 'recov'], '3-2-1 before the 30 s ends, then recovery');
  const r13 = repStep(W, 3, 13), c3 = ride(F, at(W, r13) - F.tr.t); assert.deepEqual(c3.at(-1), [at(W, r13), 'last'], 'the 13th of the last set: the last round');
  const c4 = ride(F, W.tot - F.tr.t + 1); assert.equal(c4.at(-1)[1], 'fin', 'the workout is over'); assert.equal(F.wk, null); assert.equal(F.rcU, 0, 'no card after the end');
});
test('1.14.5 the card goes with any key, tap or swipe, and the input still acts (the ride\'s controls are never blocked)', () => {
  const F = wkFlow(), W = F.wk; ride(F, at(W, repStep(W, 1, 2))); assert.ok(cardOn(F, F.tr.ts));
  const pg = F.tr.pg; handle(F, 'down', F.tr.ts); assert.ok(!cardOn(F, F.tr.ts)); assert.notEqual(F.tr.pg, pg, 'DOWN still pages');
  ride(F, 45); assert.ok(cardOn(F, F.tr.ts), 'the next round: a new card'); const g = F.tr.tgt; handle(F, 'upHold', F.tr.ts); assert.ok(!cardOn(F, F.tr.ts)); assert.equal(F.tr.tgt, g + 5, 'UP held still adds 5 W');
  ride(F, 30); assert.ok(cardOn(F, F.tr.ts), 'the float'); handle(F, 'start', F.tr.ts); assert.equal(F.scr, SCR.PAUSE, 'START still pauses'); assert.ok(!cardOn(F, F.tr.ts));
  const G = wkFlow(); ride(G, 480); handle(G, 'hr', G.tr.ts, 150); handle(G, 'tick', G.tr.ts + .2); assert.equal(G.rcU > 0, true, 'heart rate and the timer do not put it away');
});
test('1.14.5 the trainer card\'s content: work, recovery, the last round, warm-up, the rest between sets, a step outside repeats', () => {
  const W = newWk(wkFallback(250)), r7 = repStep(W, 1, 7);
  assert.deepEqual(roundCard(W, r7), ['ROUND 7 OF 13|ROUND 7/13', '0:30', '370 W', 'then 0:15, 125 W|0:15, 125 W|then 0:15', RK_WORK]);
  assert.deepEqual(roundCard(W, r7 + 1), ['RECOVER', '0:15', '125 W', 'next: round 8 of 13|next: 8/13', RK_REST]);
  const r12 = repStep(W, 3, 12), r13 = repStep(W, 3, 13); assert.equal(roundCard(W, r12 + 1)[3], 'next: last round|last round');
  assert.deepEqual(roundCard(W, r13).slice(0, 3), ['LAST ROUND', '0:30', '370 W']); assert.equal(roundCard(W, r13)[4], RK_LAST); assert.equal(roundCard(W, repStep(W, 1, 13))[0], 'LAST ROUND', 'each set\'s 13th');
  assert.deepEqual(roundCard(W, 0), ['WARM-UP', '8:00', '100-188 W', 'next: 3:00, 188-238 W|3:00, 188-238 W|next: 3:00', RK_REST], 'the warm-up ramp');
  assert.deepEqual(roundCard(W, repStep(W, 1, 13) + 1).slice(0, 4), ['RECOVER', '3:00', '130 W', 'next: round 1 of 13|next: 1/13'], 'the rest between sets');
  const op = W.lab.indexOf('Opener'); assert.deepEqual(roundCard(W, op).slice(0, 3), ['OPENER|WORK', '0:20', '300 W'], 'a hard step outside repeats: its label (WORK where it does not fit)');
  assert.equal(roundCard(W, op + 1)[0], 'SPIN|EASY', 'an easy step outside repeats: its label');
  assert.equal(roundCard(W, W.dur.length - 1)[3], 'last step'); assert.equal(roundCard(W, W.dur.length - 1)[0], 'COOL-DOWN');
  W.ha = 10; assert.equal(roundCard(W, r7)[2], '380 W', 'with the rider\'s offset');
  const X = newWk({ id: 'x', n: 'x', s: [[60, 200, null, 1], [30, 100]] }); assert.deepEqual(roundCard(X, 0)[0], 'WORK'); assert.equal(wkRk(X, 0), RK_WORK); assert.equal(wkRk(X, 2), RK_DONE);
  const Y = newWk({ id: 'y', n: 'y', s: [[1, [[30, 300, null, 1], [30, 100]]]] }); assert.equal(wkRk(Y, 0), RK_WORK, 'a repeat of one: no "last round"');
});
test('1.14.5 Off: no round cue and no tick, the card still shows, the end still cues; Vibration only: the same cues (the app plays no tone)', () => {
  const F = wkFlow(RC_OFF), W = F.wk, c = ride(F, at(W, repStep(W, 1, 3)) + 1); assert.deepEqual(c, [], 'Off: silent'); assert.ok(cardOn(F, F.tr.ts), 'the card shows anyway');
  assert.deepEqual(ride(F, W.tot).map(x => x[1]), ['fin']);
  const V = wkFlow(RC_VIB), T = wkFlow(RC_TV); assert.deepEqual(ride(V, 1300), ride(T, 1300));
});
test('1.14.5 the first step\'s card at the ride\'s start; a skipped step: its card, the tap felt (no round cue twice)', () => {
  const G = wkFlow(); G.rcU = 0; ride(G, 10); G.tr.pg = tPages(G).indexOf('skip'); assert.ok(G.tr.pg > 0); handle(G, 'item', G.tr.ts, 3); assert.equal(G.wk.i, 1, 'skipped into the build'); assert.deepEqual(G.cues, ['tap']); assert.ok(cardOn(G, G.tr.ts), 'its card');
  assert.match(rd('js/watchflow.js'), /if \(W\) \{ F\.rcU = now \+ CARD_S; F\.rcI = 0; \}/, 'tBegin: the first step\'s card');
});
// strength: the standard One-arm push-up (the arms alternate): the rests' 3-2-1, the next set's cue, the marked lines
const SETUP = () => ({ v: 1, unit: 'kg', rest: 90, ex: TOP.map(e => ({ id: e.id, n: e.n, t: e.t })), top: TOP.map(e => e.id), recent: [], workouts: [] });
function oaPush(m = RC_TV) {
  const F = newFlow(SETUP(), { id: () => 'x', last: 'kraft', scr: SCR.HOME, rcm: m }); handle(F, 'start', 1000);
  handle(F, 'item', 1000, workouts(F).findIndex(w => w.id === 'std-oapush') + 2); assert.equal(F.scr, SCR.SET); return F;
}
test('1.14.5 strength: the rest\'s 3-2-1, then the next set\'s cue (work, the item\'s last set "last"); the set screen marks SET (and the other exercise)', () => {
  const F = oaPush(); let t = 2000; F.cues = [];
  handle(F, 'done', t); assert.equal(F.scr, SCR.REST); assert.equal(F.restLen, 60); assert.deepEqual(F.cues, ['set']); F.cues = [];
  for (let k = 1; k <= 60; k++) handle(F, 'tick', t + k);
  assert.deepEqual(F.cues, ['pre', 'pre', 'pre', 'last'], 'push-ups 2 x 10: 3-2-1, then SET 2 OF 2 = the last set'); assert.equal(setNo(F), 2);
  assert.ok(markOn(F, t + 60) && !F.sfN, 'SET marked, the same exercise'); assert.ok(markOn(F, t + 60 + CARD_S - 1)); handle(F, 'tick', t + 60 + CARD_S); assert.ok(!markOn(F, t + 60 + CARD_S), 'gone after CARD_S s');
  t += 100; F.cues = []; handle(F, 'done', t); for (let k = 1; k <= 60; k++) handle(F, 'tick', t + k);
  assert.equal(curEx(F).id, 'oapu_hold_r'); assert.deepEqual(F.cues.slice(-1), ['work'], 'the right arm\'s hold, SET 1 OF 3: work'); assert.ok(F.sfN, 'another exercise: its name marked too');
  handle(F, 'tap', t + 61); assert.ok(!markOn(F, t + 61), 'a tap puts the marks away'); assert.equal(F.scr, SCR.SET, 'and does what it does');
  t += 100; handle(F, 'done', t); assert.equal(F.restLen, 30); F.cues = []; for (let k = 1; k <= 30; k++) handle(F, 'tick', t + k);
  assert.deepEqual(F.cues, ['pre', 'pre', 'pre', 'work'], 'the 30 s between the arms: 3-2-1, the left arm'); assert.equal(curEx(F).id, 'oapu_hold_l'); assert.ok(F.sfN);
  t += 100; handle(F, 'done', t); F.cues = []; handle(F, 'tap', t + 5); assert.equal(F.scr, SCR.SET); assert.deepEqual(F.cues, [], 'a skipped rest: no cue (the tap was the rider\'s)'); assert.ok(markOn(F, t + 5), 'but the marks');
  const O = oaPush(RC_OFF); O.cues = []; handle(O, 'done', 2000); O.cues = []; for (let k = 1; k <= 60; k++) handle(O, 'tick', 2000 + k); assert.deepEqual(O.cues, [], 'Off: silent'); assert.ok(markOn(O, 2060));
  const R = oaPush(); handle(R, 'done', 2000); handle(R, 'up', 2000); assert.equal(restLeft(R, 2000), 75); R.cues = []; for (let k = 1; k <= 75; k++) handle(R, 'tick', 2000 + k); assert.deepEqual(R.cues, ['pre', 'pre', 'pre', 'last'], 'a rest made longer: 3-2-1 at its new end');
});
test('1.14.5 Round cues in History & settings: START switches Tone + vibration -> Vibration only -> Off, kept (out "rcue"), felt at once; the sub line says it', () => {
  const F = newFlow(null, { id: () => 'x' }); assert.equal(F.rcm, RC_TV, 'default Tone + vibration'); handle(F, 'menu', 1); assert.deepEqual(F.menu.slice(0, 2), [MENU.HIST, MENU.CUES]);
  assert.equal(navSub(F, 1), 'Tone + vibration');
  handle(F, 'item', 1, 1); assert.equal(F.rcm, RC_VIB); assert.deepEqual(F.out.at(-1), { k: 'rcue' }); assert.deepEqual(F.cues, ['work'], 'a sample'); assert.equal(F.scr, SCR.MENU, 'the menu stays'); assert.equal(navSub(F, 1), 'Vibration only');
  F.cues = []; handle(F, 'item', 1, 1); assert.equal(F.rcm, RC_OFF); assert.deepEqual(F.cues, [], 'Off: nothing'); assert.equal(navSub(F, 1), 'Off');
  handle(F, 'item', 1, 1); assert.equal(F.rcm, RC_TV);
  assert.equal(newFlow(null, { rcm: RC_OFF }).rcm, RC_OFF); assert.equal(newFlow(null, { rcm: 7 }).rcm, RC_TV, 'anything else: the default');
  const mc = rd('garmin/source/Flow.mc'), dmc = rd('garmin/source/Draw.mc');
  for (const s of ['var r = [M_HIST, M_CUES] as Array<String>;', 'else if (M_CUES.equals(item)) { rcm = (rcm + 1) % 3; out.add({ "k" => O_RCUE } as Dictionary);', 'function setRcm(v) as Void']) assert.ok(mc.includes(s), 'Flow.mc ' + s);
  assert.ok(dmc.includes('return M_CUES.equals(F.menu[i]) ? RC_LABS[F.rcm] : null;'), 'Draw.subOf');
});
test('1.14.5 Flow.mc fires the cues where js does; Draw.mc draws the card and the marks; the Monkey C test is there; version', () => {
  const mc = rd('garmin/source/Flow.mc'), dmc = rd('garmin/source/Draw.mc'), zt = rd('garmin/tests/ZzCueTest.mc');
  for (const s of ['if (W.i != i0) { R.newBlock(); R.lapN++; wkRound(i0, now, true); }', 'var pc = preCue(W.dur[W.i], W.left(R.t), rcm);', 'rcU = 0; cues.add(roundCue(-1, W.dur.size(), RK_DONE, rcm));',
    'R.newBlock(); R.lapN++; cues.add(C_TAP); wkRound(-1, now, false); wkApply(now);', 'if (W != null) { rcU = now + CARD_S; rcI = 0; }', 'rcU = 0; sfU = 0;', 'if (scr == S_REST && now >= restEnd) { endRest(true, now); }',
    'else if (ev == E_TAP) { endRest(false, now); }', 'var pc = rl > 0 ? preCue(restLen, rl, rcm) : -1;', 'function wkRk(W as TWork, k as Number) as Number {', 'function roundCard(W as TWork, k as Number) as Array {',
    'function cardOn(now as Number) as Boolean {', 'function markOn(now as Number) as Boolean {', 'scr = S_REST; preL = -1;']) assert.ok(mc.includes(s), 'Flow.mc ' + s);
  assert.ok(!mc.includes('cues.add(C_REST)') && !/if \(W\.hard\[i0\] && !W\.hard\[W\.i\]\) \{ cues\.add\(C_STOP\); \}/.test(mc), 'the old rest / step cues are gone');
  for (const s of ['if (F.cardOn(now)) { trCard(dc, F, S, P); return; }', 'function trCard(', 'function markTxt(', 'if (mk) { markTxt(dc, c, sy, XT, no, S, P, false); }']) assert.ok(dmc.includes(s), 'Draw.mc ' + s);
  for (const s of ['function cueDecide(', 'function cuePre(', 'function cueCard(', 'function cueStrength(', 'function cueTable(']) assert.ok(zt.includes(s), 'ZzCueTest.mc ' + s);
  assert.equal(VERSION, '1.15.0'); assert.ok(mc.includes('const RF_VERSION = "1.15.0";')); // 1.15.0 carries 1.14.5
});
test('1.14.5 the strength upload carries the workout\'s name (the server titles the session); a session without a workout none; the same in Flow.mc', async () => {
  const { SESS_NAME } = await import('../js/watchflow.js');
  const F = oaPush(); handle(F, 'done', 2000); handle(F, 'menu', 2001); handle(F, 'item', 2001, F.menu.indexOf(MENU.FIN));
  assert.equal(F.scr, SCR.SUM); assert.equal(F.queue.at(-1).name, 'One-arm push-up');
  const L = newFlow(SETUP(), { id: () => 'y', last: 'kraft', scr: SCR.HOME }); L.setup.workouts = [{ id: 'w9', n: 'N'.repeat(60), it: [['bench', 1, 8, 50, 60]] }]; L.setup.ex.push({ id: 'bench', n: 'Bench press', t: 'w' });
  handle(L, 'start', 1000); handle(L, 'item', 1000, workouts(L).findIndex(w => w.id === 'w9') + 2); handle(L, 'done', 1010);
  assert.equal(L.queue.at(-1).name, 'N'.repeat(SESS_NAME), 'at most SESS_NAME characters');
  const P = newFlow(SETUP(), { id: () => 'z', last: 'kraft', scr: SCR.HOME }); handle(P, 'start', 1000); handle(P, 'start', 1000); handle(P, 'item', 1000, 0); handle(P, 'item', 1000, 0); handle(P, 'done', 1010); handle(P, 'menu', 1011); handle(P, 'item', 1011, P.menu.indexOf(MENU.FIN));
  assert.equal(P.scr, SCR.SUM); assert.ok(!('name' in P.queue.at(-1)), 'no workout: no name');
  const mc = rd('garmin/source/Flow.mc'); assert.ok(mc.includes(`const SESS_NAME = ${SESS_NAME};`) && mc.includes('sess["name"] = wn.length() > SESS_NAME ? wn.substring(0, SESS_NAME) as String : wn;'), 'Flow.mc finish');
});
