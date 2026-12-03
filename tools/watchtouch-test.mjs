// 27.11.6: lists follow the finger (js/watchflow.js lDrag / lRelease / lStep, mirrored by garmin/source/Flow.mc): a drag moves the list
// by its pixels, a lift coasts and snaps onto a row, UP / DOWN still step exactly one row (the list slides there), a tap flashes a row or
// a button before (rows) or while (the trainer's - / +) its action runs; the wheel's geometry (js/watchscreens.js wheelRows / wheelBand).
// Usage: node --test tools/watchtouch-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFlow, handle, SCR, listItems, listPos, prRow, prOn, animating, stepDue, prWait, pxList, dragRow, DRAG_ROW, DRAG_MENU, HOME_LAY, PRESS_MS, ANIM_MS, L_OVER, VERSION } from '../js/watchflow.js';
import { wheelRows, wheelBand } from '../js/watchscreens.js';

const SETUP = { v: 1, unit: 'kg', rest: 90, ex: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(id => ({ id, n: 'Ex ' + id, t: 'w', s: [[50, 8]] })) };
const mk = () => newFlow(structuredClone(SETUP), { id: () => 'x', scr: SCR.HOME, last: 'kraft' });
const go = (F, evs, t = 1000) => { for (const e of evs) Array.isArray(e) ? handle(F, e[0], t, e[1]) : handle(F, e, t); return F; };
const pick = () => go(mk(), ['start', 'start']); // the exercise list (8 rows)
/** steps the animation every ANIM_MS from ms until it ends (at most k steps); returns the ms it ended */
function run(F, ms, k = 60) { for (let i = 0; i < k && animating(F); i++) { ms += ANIM_MS; handle(F, 'anim', 1000, ms); } return ms; }

test('27.11.6 a drag moves the list by its pixels: listPos follows every drag event, the selection is the row nearest the centre', () => {
  const F = pick(); assert.equal(F.scr, SCR.PICK); assert.ok(pxList(F)); assert.equal(dragRow(F.scr), DRAG_ROW);
  go(F, [['drag', [.08, 0]]]); assert.ok(Math.abs(listPos(F) - .4) < 1e-9, 'a 0.08 S drag = 0.4 rows'); assert.equal(F.sel, 0);
  go(F, [['drag', [.04, 60]]]); assert.ok(Math.abs(listPos(F) - .6) < 1e-9); assert.equal(F.sel, 1, 'past half a row: the next row is the selection');
  go(F, [['drag', [-.1, 120]]]); assert.ok(Math.abs(listPos(F) - .1) < 1e-9, 'and back'); assert.equal(F.sel, 0);
  go(F, [['drag', [-1, 180]]]); assert.equal(listPos(F), -L_OVER, 'pulled past the top: at most L_OVER rows'); assert.equal(F.sel, 0);
  assert.ok(!animating(F), 'while the finger is down no timer runs (the drag events redraw)');
});
test('27.11.6 a slow lift snaps onto the nearest row in a few frames', () => {
  const F = pick(); go(F, [['drag', [.05, 0]], ['drag', [.05, 100]], ['drag', [.02, 200]]]); // 0.6 rows, slow
  go(F, [['dragEnd', 400]]); assert.equal(F.lmode, 3, 'no coast after the finger rested'); assert.ok(animating(F));
  const end = run(F, 400); assert.equal(listPos(F), 1); assert.equal(F.sel, 1); assert.ok(!animating(F)); assert.ok(end - 400 <= 5 * ANIM_MS, 'about four frames');
  const G = pick(); go(G, [['drag', [-.06, 0]], ['dragEnd', 300]]); run(G, 300); assert.equal(listPos(G), 0, 'pulled past the top: back to the first row'); assert.equal(G.sel, 0);
});
test('27.11.6 a flick coasts with decaying speed, then snaps onto a row (deterministic: the time comes in)', () => {
  const F = pick(); for (let i = 0; i < 4; i++) go(F, [['drag', [.06, i * 60]]]); // 0.3 rows per 60 ms = 5 rows/s
  const p0 = listPos(F); go(F, [['dragEnd', 190]]); assert.equal(F.lmode, 2, 'coasting');
  handle(F, 'anim', 1000, 240); const p1 = listPos(F); handle(F, 'anim', 1000, 290); const p2 = listPos(F);
  assert.ok(p1 > p0 && p2 > p1, 'it keeps moving the same way'); assert.ok(p2 - p1 < p1 - p0, 'slower each frame');
  const end = run(F, 290); assert.ok(Number.isInteger(listPos(F)) && listPos(F) > p0, 'ends on a row further on'); assert.equal(F.sel, listPos(F)); assert.ok(end - 190 <= 1000, 'within a second');
  const H = pick(); for (let i = 0; i < 4; i++) go(H, [['drag', [.06, i * 60]]]); go(H, [['dragEnd', 190]]);
  const K = pick(); for (let i = 0; i < 4; i++) go(K, [['drag', [.06, i * 60]]]); go(K, [['dragEnd', 190]]);
  run(H, 190); run(K, 190); assert.equal(H.sel, K.sel, 'the same input, the same row');
  const E = pick(); for (let i = 0; i < 6; i++) go(E, [['drag', [.3, i * 30]]]); go(E, [['dragEnd', 160]]); run(E, 160); assert.equal(E.sel, 7, 'a hard flick stops at the last row');
});
test('27.11.6 UP / DOWN still step exactly one row; the list slides there in a few frames', () => {
  const F = pick(); go(F, ['down']); assert.equal(F.sel, 1, 'one row'); assert.equal(listPos(F), 0, 'drawn from where it was'); assert.ok(animating(F));
  const end = run(F, 0); assert.equal(listPos(F), 1); assert.equal(F.sel, 1, 'the selection stays the new row while it slides'); assert.ok(end <= 5 * ANIM_MS);
  go(F, ['down', 'down']); assert.equal(F.sel, 3, 'a second press during the slide: one more row'); go(F, ['up']); assert.equal(F.sel, 2);
  const W = pick(); go(W, ['up']); assert.equal(W.sel, 7, 'wraps as before'); assert.equal(listPos(W), 8, 'slides in from past the end, one row'); run(W, 0); assert.equal(listPos(W), 7);
  const H = mk(); go(H, ['down']); assert.equal(H.sel, 1); assert.equal(dragRow(H.scr), HOME_LAY.dy, 'the start menu too');
  const M = go(mk(), ['menu']); assert.equal(dragRow(M.scr), DRAG_MENU);
});
test('27.11.6 a tapped row flashes PRESS_MS, then its action runs; other input runs it first; taps on a moving list only stop it', () => {
  const F = mk(); go(F, [['press', ['row', 1, 'item', 1, 5000, true]]]); assert.equal(F.scr, SCR.HOME, 'not yet'); assert.equal(prRow(F), 1, 'the row flashes');
  assert.ok(prWait(F)); assert.deepEqual(F.cues, ['tap'], 'a short vibration');
  handle(F, 'anim', 1000, 5000 + PRESS_MS - 1); assert.equal(F.scr, SCR.HOME); handle(F, 'anim', 1000, 5000 + PRESS_MS); assert.notEqual(F.scr, SCR.HOME, 'the row\'s action: the second entry');
  assert.equal(prRow(F), -1); assert.ok(!animating(F));
  const G = pick(); go(G, [['press', ['row', 2, 'item', 2, 0, true]], 'back']); assert.equal(G.cur, 2, 'BACK during the flash: the tap runs first (the third exercise)'); assert.equal(G.scr, SCR.PICK, 'then BACK on the set screen it opened: the list');
  const C = pick(); for (let i = 0; i < 4; i++) go(C, [['drag', [.06, i * 60]]]); go(C, [['dragEnd', 190], ['press', ['row', 2, 'item', 2, 200, true]]]);
  assert.equal(C.scr, SCR.PICK); assert.ok(!animating(C), 'stopped'); assert.ok(Number.isInteger(listPos(C)));
});
test('27.11.6 a drag whose end never comes is let go after a while', () => {
  const F = pick(); go(F, [['drag', [.05, 0]]]); assert.ok(!stepDue(F, 1000)); assert.ok(stepDue(F, 1600)); handle(F, 'anim', 1000, 1600); run(F, 1600); assert.equal(listPos(F), 0);
});
test('27.11.6 the wheel: the next row one finger pitch away, closer towards the edge, bands 0 / 1 / 2', () => {
  const S = 260, r = wheelRows(S, 2, 8, .2, 0), y = i => r.find(x => x[0] === i)[2];
  assert.deepEqual(r.map(x => x[0]), [0, 1, 2, 3, 4], 'up to 2 rows each side'); assert.ok(Math.abs(y(2) - S / 2) < 1e-9); assert.ok(Math.abs(y(3) - y(2) - .2 * S) < 1e-9);
  assert.ok(y(4) - y(3) < y(3) - y(2), 'closer towards the edge'); assert.ok(Math.abs(y(2) - y(1) - (y(3) - y(2))) < 1e-9, 'symmetric');
  const g = wheelRows(S, 2, 8, .2, 10); assert.ok(Math.abs(g[3][2] - y(3) - 10) < 1e-9, 'the sub line\'s room below the centre');
  assert.deepEqual([0, .49, -.49, .5, 1.49, -1.5, 2.4].map(wheelBand), [0, 0, 0, 1, 1, 2, 2]);
  const m = wheelRows(S, 2.4, 8, .2, 0); assert.ok(m.every((x, i) => i === 0 || x[2] > m[i - 1][2]), 'mid-drag: in order'); assert.ok(Math.abs(m.find(x => x[0] === 2)[2] - S / 2 + .42 * S * Math.sin(Math.asin(.2 / .42) * .4)) < 1e-9);
});
test('1.13.6 version 1.13.6 on the watch and in the preview (block 2: the configurator\'s screens; the config asked for with ?v=)', () => {
  assert.equal(VERSION, '1.13.6');
  assert.match(readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8'), /RF_VERSION = "1\.13\.6"/);
});
test('27.11.6 the trainer chooser: Free ride / Training, the categories with workouts, a category\'s workouts; BACK one step up; the category from the data', async () => {
  const { setRides, rides, catOf, tCats, tRows, catName, FREE_RIDE, TRAINING } = await import('../js/watchflow.js');
  const { WORKOUTS, rideCat, setFtp, isHard } = await import('../js/workouts.js');
  const { wkFromRide, WK_FB_ID } = await import('../js/watchtrainer.js');
  const F = mk(), w = (id, c) => ({ id, n: 'W ' + id, s: [[600, 200]], ...(c ? { c } : {}) });
  setRides(F, [w('a1', 't'), w(WK_FB_ID, 'v'), w('b1', 'e'), w('c1'), w('a2', 't'), w('d1', 'x')], 250);
  assert.deepEqual(tCats(F), ['e', 't', 'v', 'o'], 'CATS order, only the ones with workouts; none or an unknown letter: Other');
  F.scr = SCR.TPICK; F.tlev = 0; F.sel = 0; assert.deepEqual(listItems(F), [FREE_RIDE, TRAINING]);
  go(F, [['item', 1]]); assert.equal(F.tlev, 1); assert.deepEqual(listItems(F), ['Endurance', 'Threshold', 'VO2max', 'Other']);
  go(F, ['down', 'start']); assert.equal(F.tlev, 2); assert.equal(F.tcat, 't'); assert.deepEqual(listItems(F), ['W a1', 'W a2']); assert.deepEqual(tRows(F), [0, 4]);
  go(F, ['back']); assert.equal(F.tlev, 1); assert.equal(F.sel, 1, 'BACK: the category selected'); go(F, ['back']); assert.equal(F.tlev, 0); assert.equal(F.sel, 1);
  go(F, [['item', 1], ['item', 3]]); assert.deepEqual(listItems(F), ['W c1', 'W d1']); go(F, ['down', 'start']); assert.equal(F.tw, 6, 'the workout chosen (rides index + 1)'); assert.equal(F.scr, SCR.TSCAN, 'not connected: the trainer\'s state');
  assert.equal(catName('x'), 'Other'); assert.equal(catOf({ c: 'f' }), 'f'); assert.equal(rides(F).length, 6);
  // the data: every built-in has its category, ids unchanged; others by their hardest step; the watch gets the letter
  for (const x of WORKOUTS) assert.ok(x.cat, x.id + ' has a category');
  const st = (m, p, p2) => ({ dur: m * 60, pct: p, ...(p2 ? { pct2: p2 } : {}) });
  assert.equal(rideCat({ steps: [st(10, 50, 70), st(40, 70)] }), 'endurance'); assert.equal(rideCat({ steps: [st(10, 50), st(10, 92)] }), 'threshold');
  assert.equal(rideCat({ steps: [st(3, 118), st(3, 50)] }), 'vo2max'); assert.equal(rideCat({ steps: [{ dur: 30, pct: 170 }, st(4, 50)] }), 'anaerobic');
  assert.equal(rideCat({ name: 'My 8 min test', steps: [st(8, 105)] }), 'ftp'); assert.equal(rideCat({ cat: 'vo2max', steps: [] }), 'vo2max');
  setFtp(250); const c = wkFromRide({ ...WORKOUTS[0], cat: rideCat(WORKOUTS[0]) }, 250, isHard); assert.equal(c.c, 't'); assert.equal(c.id, 'ss3x10');
  assert.equal(wkFromRide(WORKOUTS[0], 250, isHard).c, 't', 'the built-in carries its own'); assert.equal(wkFromRide({ ...WORKOUTS[0], cat: undefined }, 250, isHard).c, undefined);
});
test('27.11.6 the chooser is mirrored in garmin/source (Flow.mc CAT_K / CAT_N / TRAINING, Trainer.mc wkFallback "c", Draw.mc drawTPick)', async () => {
  const { CATS, TRAINING } = await import('../js/watchflow.js');
  const fmc = readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8'), tmc = readFileSync(new URL('../garmin/source/Trainer.mc', import.meta.url), 'utf8'), dmc = readFileSync(new URL('../garmin/source/Draw.mc', import.meta.url), 'utf8');
  assert.ok(fmc.includes(`const CAT_K = [${CATS.map(c => `"${c[0]}"`).join(', ')}];`)); assert.ok(fmc.includes(`const CAT_N = [${CATS.map(c => `"${c[1]}"`).join(', ')}];`));
  assert.ok(fmc.includes(`const TRAINING = "${TRAINING}";`)); assert.match(tmc, /"n" => "30\/15, 3 x 13", "c" => "v"/);
  for (const f of ['tPick', 'tSel', 'tUp', 'tCats', 'tRows', 'catOf', 'catName']) assert.match(fmc, new RegExp(`function ${f}\\(`), f);
  assert.match(dmc, /F\.tlev == 2/); assert.match(fmc, /else if \(s == S_TPICK\) \{ tUp\(\); \}/);
});

/* ---- 27.11.7: two things the Mac build of 27.11.6 found ---- */
/** Monkey C's reserved words: none may name a local, a parameter or a function (Flow.mc tCats had "var has": a compile error, the second time) */
const MC_RESERVED = new Set(['and', 'as', 'break', 'case', 'catch', 'class', 'const', 'continue', 'default', 'do', 'else', 'enum', 'extends', 'false', 'finally', 'for',
  'function', 'has', 'hidden', 'if', 'instanceof', 'me', 'module', 'native', 'new', 'not', 'null', 'or', 'private', 'protected', 'public', 'return', 'self', 'static',
  'switch', 'throw', 'true', 'try', 'typedef', 'using', 'var', 'while']);
/** the names declared in a Monkey C source (var lists, for (var ...), function names and their parameters) that are reserved words */
export function mcReservedNames(text, file = '') {
  const src = text.replace(/\/\/[^\n]*/g, '').replace(/"(?:[^"\\\n]|\\.)*"/g, '""'), bad = [];
  const top = t => { const out = []; let d = 0, cur = ''; for (const c of t) { if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; if (c === ',' && d === 0) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
  const first = p => /^\s*([A-Za-z_]\w*)/.exec(p)?.[1];
  for (const m of src.matchAll(/\bvar\s+([^;]*?)(?:;|\)\s*\{)/g)) for (const p of top(m[1])) { const id = first(p); if (id && MC_RESERVED.has(id)) bad.push(`${file}: var ${id}`); }
  for (const m of src.matchAll(/\bfunction\s+(\w+)\s*\(([^)]*)\)/g)) {
    if (MC_RESERVED.has(m[1])) bad.push(`${file}: function ${m[1]}`);
    for (const p of top(m[2])) { const id = first(p); if (id && MC_RESERVED.has(id)) bad.push(`${file}: parameter ${id} of ${m[1]}`); }
  }
  for (const m of src.matchAll(/\bcatch\s*\(\s*(\w+)/g)) if (MC_RESERVED.has(m[1])) bad.push(`${file}: catch ${m[1]}`);
  return bad;
}
test('27.11.7 no Monkey C local, parameter or function is named after a reserved word (has, and, or, not, me, self, new, module ...)', async () => {
  const { readdirSync } = await import('node:fs');
  assert.deepEqual(mcReservedNames('function f(a as Number, or) { var has = false, ok = [1, 2], me = 3; for (var not = 0; not < 2; not++) { } var x = "var has"; // var and\n}'),
    [': var has', ': var me', ': var not', ': parameter or of f'], 'the check itself finds them (not in strings or comments)');
  const bad = [];
  for (const dir of ['../garmin/source/', '../garmin/tests/']) {
    const u = new URL(dir, import.meta.url);
    for (const f of readdirSync(u).filter(x => x.endsWith('.mc'))) bad.push(...mcReservedNames(readFileSync(new URL(f, u), 'utf8'), dir.slice(3) + f));
  }
  assert.deepEqual(bad, []);
});
test('27.11.7 handle() is never entered from inside itself (the Mac build: a stack overflow through handle -> flushPress -> handle): a press, its flash, the next input', async () => {
  const { handleDepth } = await import('../js/watchflow.js');
  const F = pick(); let ms = 0;
  // rows that act after the flash, then another input flushes; a button that acts at once; drags, coasts, UP / DOWN slides; ticks
  for (let i = 0; i < 400; i++) {
    ms += 20 + (i * 37) % 90; const r = i % 9;
    if (r === 0) handle(F, 'press', 1000, ['row', i % 5, 'item', i % 5, ms, i % 2 === 0]);
    else if (r === 1) handle(F, 'press', 1000, ['plus', -1, 'item', 1, ms, false]);
    else if (r === 2) handle(F, i % 4 ? 'down' : 'up', 1000);
    else if (r === 3) handle(F, 'drag', 1000, [((i % 7) - 3) * .03, ms]);
    else if (r === 4) handle(F, 'dragEnd', 1000, ms);
    else if (r === 5) handle(F, 'back', 1000);
    else if (r === 6) handle(F, 'tick', 1000 + i, ms);
    else handle(F, 'anim', 1000, ms);
    if (F.scr !== SCR.PICK && i % 3 === 0) go(F, ['back', 'back']);
  }
  assert.equal(handleDepth(), 1, 'depth 1: the pending action and the input are each one step() from handle()');
  const code = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''); // without the comments
  const js = code(readFileSync(new URL('../js/watchflow.js', import.meta.url), 'utf8')), mc = code(readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8'));
  assert.equal((js.match(/\bhandle\(F,/g) || []).length, 1, 'watchflow.js: handle( only in its own definition');
  assert.deepEqual(mc.match(/\bhandle\(/g), ['handle('], 'Flow.mc: handle( only in its own definition');
  assert.ok(!/flushPress|function anim\(/.test(js + mc), 'no nested path left');
});

/* ---- 1.13.1 (the owner's first ride with 1.13.0 on the fenix 8: "everything is extremely jerky, in the workout chooser the touchscreen
 *      does not work at all, not even the buttons scroll"): step mode, holds on lists, the kept list model, the frame time ---- */
import { frameDone, tickMs, STEP_MS, SMOOTH_MS, lInval, tSub, T_FREE_SUB, setRides, setSetup } from '../js/watchflow.js';
import { Dc } from '../js/watchdc.js';
import { screen, palette } from '../js/watchscreens.js';
import { tpick, perfRides, frames, CASES, events } from './watch-perf.mjs';
const stepPick = () => { const F = newFlow(structuredClone(SETUP), { id: () => 'x', scr: SCR.HOME, last: 'kraft', step: true }); return go(F, ['start', 'start']); };
test('1.13.1 step mode (a MIP watch / slow frames): lists move by whole rows, nothing slides, coasts or snaps; only a tap flash runs the timer', () => {
  const F = stepPick(); assert.equal(F.scr, SCR.PICK); assert.ok(F.stepL); assert.ok(!pxList(F), 'no pixel list: the finger sends rows (E_SCROLL)');
  go(F, [['scroll', 2]]); assert.equal(F.sel, 2, 'a drag of two rows'); assert.equal(listPos(F), 2, 'drawn where it is'); assert.ok(!animating(F));
  go(F, ['down']); assert.equal(F.sel, 3); assert.equal(listPos(F), 3, 'UP / DOWN: no slide'); assert.equal(F.lmode, 0); assert.ok(!animating(F), 'the timer stays slow');
  go(F, [['drag', [.3, 0]], ['dragEnd', 100]]); assert.equal(F.lmode, 0, 'a pixel drag (none comes in step mode) moves nothing, no coast'); assert.equal(F.sel, 3);
  go(F, [['press', ['row', 3, 'item', 3, 5000, true]]]); assert.equal(prRow(F), 3, 'the tap still flashes'); assert.ok(animating(F), 'the flash runs the timer');
  handle(F, 'anim', 1000, 5000 + PRESS_MS); assert.equal(F.scr, SCR.SET, 'then the row is chosen'); assert.ok(!animating(F));
  const A = pick(); assert.ok(!A.stepL && pxList(A), 'AMOLED (no step option): smooth as before'); go(A, ['down']); assert.equal(A.lmode, 3);
});
test('1.13.1 UP / DOWN held on a list move a row per repeat (a release taken late is a hold); held on the trainer ride still + / -', () => {
  const F = pick(); go(F, ['downHold', 'downHold']); assert.equal(F.sel, 2); go(F, ['upHold']); assert.equal(F.sel, 1);
  const S = stepPick(); go(S, ['upHold']); assert.equal(S.sel, 7, 'wraps like UP');
  const T = tpick(2); const s0 = T.sel; handle(T, 'downHold', 1000); assert.equal(T.sel, (s0 + 1) % listItems(T).length, 'the workout chooser: DOWN held scrolls');
});
test('1.13.1 the list model is kept: the same rows object until the screen, its step or the data change; inputs that only move never rebuild it', () => {
  const F = tpick(2), a = listItems(F); assert.equal(listItems(F), a, 'kept');
  for (const e of ['down', 'up', 'downHold', ['scroll', 1], ['drag', [.05, 10]], ['dragEnd', 20], 'tick', ['ble', { k: 'ind', ch: 'x', v: [] }]]) { go(F, [e]); assert.equal(listItems(F), a, String(e)); }
  assert.equal(tSub(F, 0), tSub(F, 0)); assert.match(tSub(F, 0), /^\d+ min$/);
  handle(F, 'back', 1000); assert.equal(F.tlev, 1); const b = listItems(F); assert.notEqual(b, a, 'another step: other rows'); assert.match(tSub(F, 0), /^\d+ workouts?$/);
  setRides(F, perfRides().slice(0, 3), 250); assert.notEqual(listItems(F), b, 'new workouts: made again');
  handle(F, 'back', 1000); assert.deepEqual(listItems(F), ['Free ride (ERG)', 'Training']); assert.equal(tSub(F, 0), T_FREE_SUB); assert.equal(tSub(F, 1), '3 workouts');
  const P = pick(), r = listItems(P); setSetup(P, { ...structuredClone(SETUP), ex: SETUP.ex.slice(0, 3).map(e => ({ ...e })) }); assert.notEqual(listItems(P), r); assert.equal(listItems(P).length, 3);
  const M = go(mk(), ['menu']), m = listItems(M); lInval(M); assert.deepEqual(listItems(M), m);
});
test('1.13.6 the frame time: smoothed, shown in the menu title with the mode; the lists\' frames decide smooth / step both ways (hysteresis)', () => {
  const F = pick(); assert.ok(!F.stepL, 'smooth until measured (no display rule)'); frameDone(F, 20); assert.equal(F.frameMs, 20); assert.equal(F.listMs, 20); assert.ok(!F.stepL);
  frameDone(F, 300); assert.equal(F.frameMs, 90, 'all frames: a quarter of the new one'); assert.equal(F.listMs, 45, 'the lists: each frame at most FRAME_CAP'); assert.ok(!F.stepL, 'one slow frame never decides');
  frameDone(F, 300); assert.ok(F.listMs > STEP_MS && F.stepL, 'slow frames: step mode'); assert.equal(STEP_MS, 60); assert.equal(SMOOTH_MS, 40);
  for (let i = 0; i < 3; i++) frameDone(F, 30); assert.ok(F.listMs > SMOOTH_MS && F.stepL, 'between the two: it stays (hysteresis)');
  for (let i = 0; i < 6; i++) frameDone(F, 30); assert.ok(F.listMs <= SMOOTH_MS && !F.stepL, 'fast again: smooth');
  const D = pick(); D.scr = SCR.REC; frameDone(D, 300); frameDone(D, 300); assert.ok(!D.stepL, 'a data page\'s frames do not decide the lists'); assert.equal(D.listMs, 0);
  const L = pick(); go(L, ['down']); assert.equal(L.lmode, 3); frameDone(L, 300); frameDone(L, 300); assert.ok(!L.stepL, 'never while a list moves');
  const G = pick(); frameDone(G, 500, false); frameDone(G, 500, false); assert.ok(!G.stepL, 'auto false: only measured');
  assert.deepEqual([[50, 0], [50, 30], [50, 34], [200, 85], [200, 140], [1000, 900]].map(([p, f]) => tickMs(p, f)), [50, 50, 100, 200, 250, 1350], 'the timer never faster than about 1.5 frames');
  const M = go(mk(), ['menu']); M.frameMs = 85; const dc = new Dc({ dev: 'fenix8solar47mm' }); screen(dc, M, palette(false), 1700000000, null, { hasTouch: true });
  assert.ok(dc.texts.some(t => /^v?1\.13\.6 85(ms)? S$/.test(t.t)), dc.texts.map(t => t.t).join(' / ')); M.stepL = true; M.frameMs = 185;
  const d2 = new Dc({ dev: 'fenix8solar47mm' }); screen(d2, M, palette(false), 1700000000, null, { hasTouch: true }); assert.ok(d2.texts.some(t => /^v?1\.13\.6 185(ms)? ST$/.test(t.t)), 'the worst case still shows the mode (shorter forms where the long one does not fit)');
});
test('1.13.1 watch-perf: the trainer chooser\'s frame costs no more than 3 x the menu\'s (text measurements, as on the watch); inputs keep the model', () => {
  const f = Object.fromEntries(CASES.map(([n, m]) => [n, frames(m, 2)]));
  for (const n of ['tpick0', 'tpick1', 'tpick2']) { assert.equal(f[n].scr, SCR.TPICK); assert.ok(f[n].nW <= 3 * f.menu.nW, `${n}: ${f[n].nW} measurements, the menu ${f.menu.nW}`); }
  assert.equal(f.pick.scr, SCR.PICK); assert.equal(f.menu.scr, SCR.MENU); assert.equal(f['trec-target'].scr, SCR.TREC); assert.equal(f['data-page'].scr, SCR.REC);
  const e = events(); assert.ok(e.down.items >= 5, 'the category with the most workouts'); for (const k of ['drag', 'anim', 'down', 'scroll']) assert.equal(e[k].scr, SCR.TPICK);
});
test('1.13.1 Monkey C: step mode, holds, the kept list model, the frame time, merged drag samples, taps never blocked past PRESS_MS', () => {
  const rd = f => readFileSync(new URL('../garmin/' + f, import.meta.url), 'utf8'), fmc = rd('source/Flow.mc'), dg = rd('source/FlowDelegate.mc'), app = rd('source/RideframeApp.mc'), vw = rd('source/FlowView.mc'), dmc = rd('source/Draw.mc');
  for (const s of ['if (flash != null || stepLists) { return false; }', 'const STEP_MS = 60;', 'const SMOOTH_MS = 40;', 'const FRAME_CAP = 120;', 'function frameDone(ms as Number) as Void',
    'if (!stepLists && listMs > STEP_MS) { stepLists = true; } else if (stepLists && listMs <= SMOOTH_MS) { stepLists = false; }', 'if (prK != 0 && (prSeen || ms - prAt >= PRESS_MS || ms < prAt))', 'if (isList && (ev == E_UP_HOLD || ev == E_DOWN_HOLD)) { ev = ev == E_UP_HOLD ? E_UP : E_DOWN; }',
    'function lInval() as Void { lItems = null; lSubs = null; }', 'function tSub(i as Number) as String or Null', 'const T_FREE_SUB = "One target, + / - change it|One target";']) assert.ok(fmc.includes(s), s);
  assert.ok(!app.includes('f.stepLists = !isAmoled();'), '1.13.6: no display rule');
  for (const s of ['function frameDone(ms as Number) as Void', 'flow.frameDone(ms);', 'if (frameMs != flow.frameMs) { frameMs = flow.frameMs; retime(); }',
    'var fl = ((frameMs * 3 / 2 + 49) / 50) * 50;', 'if (tickP < TICK_MS && ms - slowAt < TICK_MS - 20)', 'pending = true; WatchUi.requestUpdate();']) assert.ok(app.includes(s), s);
  assert.ok(vw.includes('app.frameDone(System.getTimer() - t0);'));
  for (const s of ['if (acc != 0.0 && !(pend && ms - sent < flow.frameMs))', 'touch.move(u, v, ms, app.pending);', 'function busy(ms as Number) as Boolean { return near(ms) && (done != TD_NO || any || caught); }']) assert.ok(dg.includes(s), s);
  for (const s of ['function listTitle(', 'function listFoot(', 'function listCount(', 'function putC(', 'F.tSub(F.sel)']) assert.ok(dmc.includes(s), s);
  assert.ok(!/F\.rideList\(\)|F\.tRows\(\)/.test(dmc.slice(dmc.indexOf('function drawTPick'), dmc.indexOf('function orDash'))), 'drawTPick builds nothing per frame');
});

/* ---- 1.13.2 (the owner on the fenix 8: "I cannot stop. I pressed every button"): the keys (js/watchflow.js keyDown / keyTimer / keyUp,
 *      garmin/source/FlowDelegate.mc KeyPad). A key with no hold meaning acts when it goes down; a late hold timer never swallows a short
 *      press; every press is delivered exactly once ---- */
import { K_UP, K_DOWN, K_START, K_BACK, KEY_HOLD, KEY_REP, KEY_LATE, KEY_RECHECK, keyNow, newKeys, keyDown, keyTimer, keyUp, PAUSE_ROWS } from '../js/watchflow.js';
test('1.13.2 keyNow: START acts on the press everywhere but the set screen; BACK on the recording, the trainer ride and the pause screen', () => {
  for (const s of Object.values(SCR)) assert.equal(keyNow(s, K_START), s !== SCR.SET, 'START on ' + s);
  for (const s of Object.values(SCR)) assert.equal(keyNow(s, K_BACK), [SCR.REC, SCR.TREC, SCR.PAUSE].includes(s), 'BACK on ' + s);
  for (const s of Object.values(SCR)) assert.ok(!keyNow(s, K_UP) && !keyNow(s, K_DOWN), 'UP / DOWN wait for the release (held: a step / a row) on ' + s);
});
test('1.13.2 keys: exactly once, on the press, as a hold or on the release; a late hold timer leaves the short press', () => {
  const K = newKeys();
  assert.equal(keyDown(K, K_START, 0, true), 'start', 'on the press'); assert.equal(K.due, 0, 'no hold timer');
  assert.equal(keyDown(K, K_START, 30, true), null, 'the same key again before its release: nothing');
  assert.equal(keyTimer(K, 900), null); assert.equal(keyUp(K, K_START, 950), null, 'nothing on the release');
  assert.equal(keyDown(K, K_BACK, 0, true), 'back'); assert.equal(keyTimer(K, 800), null, 'BACK held on the ride: nothing'); assert.equal(keyUp(K, K_BACK, 2000), null);
  assert.equal(keyDown(K, K_START, 0, false), null, 'the set screen: START waits'); assert.equal(K.due, KEY_HOLD[K_START]);
  assert.equal(keyTimer(K, KEY_HOLD[K_START] + KEY_LATE + 50), null, 'the timer came late: no hold'); assert.equal(K.due, KEY_HOLD[K_START] + KEY_LATE + 50 + KEY_RECHECK, 'checked again');
  assert.equal(keyUp(K, K_START, 905), 'start', 'the release queued behind it: a short press');
  keyDown(K, K_START, 0, false); assert.equal(keyTimer(K, 300), null, 'early: no hold'); assert.equal(K.due, KEY_HOLD[K_START], 'armed again for the hold'); assert.equal(keyTimer(K, 710), 'startHold', 'on time: the hold'); assert.equal(keyUp(K, K_START, 800), null, 'and not again on the release');
  keyDown(K, K_START, 0, false); keyTimer(K, 900); assert.equal(keyTimer(K, 950), 'startHold', 'a recheck on time: the hold (still down)'); assert.equal(keyUp(K, K_START, 960), null);
  keyDown(K, K_UP, 0, false); assert.equal(keyTimer(K, 510), 'upHold'); assert.equal(K.due, 510 + KEY_REP); assert.equal(keyTimer(K, 870), 'upHold', 'repeats'); assert.equal(keyUp(K, K_UP, 900), null);
  assert.equal(keyUp(K, K_DOWN, 1000), null, 'a release without its press: nothing');
  keyDown(K, K_DOWN, 0, false); assert.equal(keyUp(K, K_DOWN, 100), 'down', 'a short DOWN');
});
test('1.13.2 a short START whose hold timer fired late still pauses, once, in every mode (run, the trainer, strength\'s rest)', () => {
  const run = () => { const F = newFlow(null, { id: () => 'x' }); for (const e of ['start', 'start']) handle(F, e, 1000); return F; };
  for (const F of [run()]) {
    const K = newKeys(), e = keyDown(K, K_START, 0, keyNow(F.scr, K_START)); assert.equal(e, 'start');
    handle(F, e, 1001); assert.equal(keyTimer(K, 900), null); assert.equal(keyUp(K, K_START, 950), null);
    assert.equal(F.scr, SCR.PAUSE); assert.deepEqual(listItems(F), PAUSE_ROWS);
  }
});
test('1.13.2 Monkey C KeyPad has the JavaScript\'s numbers and rules; the hold to finish and the ride menu are gone everywhere', () => {
  const rd = f => readFileSync(new URL('../garmin/' + f, import.meta.url), 'utf8'), del = rd('source/FlowDelegate.mc'), fmc = rd('source/Flow.mc'), dmc = rd('source/Draw.mc'), app = rd('source/RideframeApp.mc');
  assert.ok(del.includes(`const KEY_HOLD = [${KEY_HOLD.join(', ')}];`) && del.includes(`const KEY_REP = ${KEY_REP};`) && del.includes(`const KEY_LATE = ${KEY_LATE};`) && del.includes(`const KEY_RECHECK = ${KEY_RECHECK};`));
  for (const s of ['class KeyPad', 'function keyNow(scr as Number, k as Number) as Boolean', 'if (k == K_START) { return scr != S_SET; }', 'return k == K_BACK && (scr == S_REC || scr == S_TREC || scr == S_PAUSE);',
    'if (ms - at < (KEY_HOLD[k] as Number)) { due = at + (KEY_HOLD[k] as Number); return -1; }', 'if (ms - due > KEY_LATE) { due = ms + KEY_RECHECK; return -1; }', 'keySend(pad.down(k, t, keyNow(flow.scr, k)));', 'keySend(pad.up(k));', 'if (e == E_BACK) { back(); }'])
    assert.ok(del.includes(s), 'FlowDelegate.mc ' + s);
  for (const s of ['E_HOLD_START', 'E_HOLD_END', 'onPill', 'pillHold', 'function onHold(']) assert.ok(!del.includes(s), 'FlowDelegate.mc without ' + s);
  for (const s of [/E_HOLD_(START|END)\b(?! \/)/, /HOLD_MS/, /needsFrame\(/, /pzHolding/, /holdPart/, /S_TEND/, /function onPause/]) assert.ok(!s.test(fmc.replace(/\/\/[^\n]*/g, '')), 'Flow.mc without ' + s);
  for (const s of ['function pzItem(', 'function pzBack(', 'function pzGuard(', 'function savePaused(', 'if (pzGuard(numOf(a[4]))) { hovI = -1; return; }', 'else if (ev == E_START) { pause(now); }', 'const CONF_MS = 600;'])
    assert.ok(fmc.includes(s), 'Flow.mc ' + s);
  assert.ok(!/holdPart|drawTEnd|Hold to finish/.test(dmc), 'Draw.mc: no ring, no ride menu');
  assert.ok(app.includes('flow.msNow = System.getTimer();') && !app.includes('needsFrame'), 'RideframeApp.mc: the tap guard\'s clock');
});
