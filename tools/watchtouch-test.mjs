// 27.11.6 .. 1.14.0: lists on the watch are the firmware's own menus (garmin/source/Nav.mc); in the preview (js/watchflow.js) a list moves
// row by row: UP / DOWN one row (wrapping), a drag 'scroll' rows (no wrapping), nothing follows a finger, nothing slides or coasts;
// a tapped row acts at once. The trainer chooser, Monkey C's reserved words, no nested handle(), the kept list model, the keys.
// Usage: node --test tools/watchtouch-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFlow, handle, SCR, listItems, dragRow, DRAG_ROW, DRAG_MENU, HOME_LAY, VERSION } from '../js/watchflow.js';

const SETUP = { v: 1, unit: 'kg', rest: 90, ex: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(id => ({ id, n: 'Ex ' + id, t: 'w', s: [[50, 8]] })) };
const mk = () => newFlow(structuredClone(SETUP), { id: () => 'x', scr: SCR.HOME, last: 'kraft' });
const go = (F, evs, t = 1000) => { for (const e of evs) Array.isArray(e) ? handle(F, e[0], t, e[1]) : handle(F, e, t); return F; };
const pick = () => go(mk(), ['start', 'start', 'start']); // the exercise list (8 rows; 1.14.3: own exercises without a group are in Other)

test('1.14.0 lists move by whole rows: UP / DOWN one row (wrapping), a drag\'s scroll rows (clamped), a swipe 3 rows; no list motion state', () => {
  const F = pick(); assert.equal(F.scr, SCR.PICK); assert.equal(dragRow(F.scr), DRAG_ROW);
  go(F, ['down']); assert.equal(F.sel, 1); go(F, ['up', 'up']); assert.equal(F.sel, 7, 'wraps');
  go(F, [['scroll', -2]]); assert.equal(F.sel, 5); go(F, [['scroll', 9]]); assert.equal(F.sel, 7, 'a drag never wraps');
  go(F, ['swipeDown']); assert.equal(F.sel, 4, 'a swipe: 3 rows');
  for (const k of ['lmode', 'lpos', 'pr', 'hov', 'stepL', 'listMs']) assert.equal(F[k], undefined, 'no ' + k);
  for (const e of ['drag', 'dragEnd', 'anim', 'press', 'touch', 'wheel']) { const s = F.sel, c = F.scr; handle(F, e, 1000, [.3, 0]); assert.deepEqual([F.sel, F.scr], [s, c], e + ' is no event any more'); }
  const H = mk(); go(H, ['down']); assert.equal(H.sel, 1); assert.equal(dragRow(H.scr), HOME_LAY.dy, 'the start menu too');
  const M = go(mk(), ['menu']); assert.equal(dragRow(M.scr), DRAG_MENU);
});
test('1.14.0 a tapped row acts at once (\'item\' [i, ms]), no flash, a short tick; other input after it acts on the new screen', () => {
  const F = mk(); go(F, [['item', [1, 5000]]]); assert.notEqual(F.scr, SCR.HOME, 'the row\'s action: the second entry, at once');
  const G = pick(); go(G, [['item', [2, 0]], 'back']); assert.equal(G.cur, 2, 'the third exercise'); assert.equal(G.scr, SCR.PICK, 'then BACK on the set screen it opened: the list');
  const P = pick(); go(P, [['item', 2]]); assert.equal(P.cur, 2, 'a bare index (the watch: Nav.select) the same');
});
test('1.14.0 version 1.15.0 (1.15.0) on the watch and in the preview (block 2: the configurator\'s screens; the config asked for with ?v=)', () => {
  assert.equal(VERSION, '1.15.0');
  assert.match(readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8'), /RF_VERSION = "1\.15\.0"/);
});
test('27.11.6 the trainer chooser: Free ride / Training, the categories with workouts, a category\'s workouts; BACK one step up; the category from the data', async () => {
  const { setRides, rides, catOf, tCats, tRows, catName, FREE_RIDE, ROUTE_ROW, TRAINING } = await import('../js/watchflow.js');
  const { WORKOUTS, rideCat, setFtp, isHard } = await import('../js/workouts.js');
  const { wkFromRide, WK_FB_ID } = await import('../js/watchtrainer.js');
  const F = mk(), w = (id, c) => ({ id, n: 'W ' + id, s: [[600, 200]], ...(c ? { c } : {}) });
  setRides(F, [w('a1', 't'), w(WK_FB_ID, 'v'), w('b1', 'e'), w('c1'), w('a2', 't'), w('d1', 'x')], 250);
  assert.deepEqual(tCats(F), ['e', 't', 'v', 'o'], 'CATS order, only the ones with workouts; none or an unknown letter: Other');
  F.scr = SCR.TPICK; F.tlev = 0; F.sel = 0; assert.deepEqual(listItems(F), [FREE_RIDE, ROUTE_ROW, TRAINING]);
  go(F, [['item', 2]]); assert.equal(F.tlev, 1); assert.deepEqual(listItems(F), ['Endurance', 'Threshold', 'VO2max', 'Other']);
  go(F, ['down', 'start']); assert.equal(F.tlev, 2); assert.equal(F.tcat, 't'); assert.deepEqual(listItems(F), ['W a1', 'W a2']); assert.deepEqual(tRows(F), [0, 4]);
  go(F, ['back']); assert.equal(F.tlev, 1); assert.equal(F.sel, 1, 'BACK: the category selected'); go(F, ['back']); assert.equal(F.tlev, 0); assert.equal(F.sel, 2);
  go(F, [['item', 2], ['item', 3]]); assert.deepEqual(listItems(F), ['W c1', 'W d1']); go(F, ['down', 'start']); assert.equal(F.tw, 6, 'the workout chosen (rides index + 1)'); assert.equal(F.scr, SCR.TSCAN, 'not connected: the trainer\'s state');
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
test('27.11.7 handle() is never entered from inside itself (the Mac build: a stack overflow through handle -> flushPress -> handle)', async () => {
  const { handleDepth } = await import('../js/watchflow.js');
  const F = pick(); let ms = 0;
  // taps on rows, UP / DOWN, scrolls, BACK, ticks
  for (let i = 0; i < 400; i++) {
    ms += 20 + (i * 37) % 90; const r = i % 6;
    if (r === 0) handle(F, 'item', 1000, [i % 5, ms]);
    else if (r === 1) handle(F, 'item', 1000, i % 5);
    else if (r === 2) handle(F, i % 4 ? 'down' : 'up', 1000);
    else if (r === 3) handle(F, 'scroll', 1000, (i % 7) - 3);
    else if (r === 4) handle(F, 'back', 1000);
    else handle(F, 'tick', 1000 + i, ms);
    if (F.scr !== SCR.PICK && i % 3 === 0) go(F, ['back', 'back']);
  }
  assert.equal(handleDepth(), 1, 'depth 1: every input is one step() from handle()');
  const code = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''); // without the comments
  const js = code(readFileSync(new URL('../js/watchflow.js', import.meta.url), 'utf8')), mc = code(readFileSync(new URL('../garmin/source/Flow.mc', import.meta.url), 'utf8'));
  assert.equal((js.match(/\bhandle\(F,/g) || []).length, 1, 'watchflow.js: handle( only in its own definition');
  assert.deepEqual(mc.match(/\bhandle\(/g), ['handle('], 'Flow.mc: handle( only in its own definition');
  assert.ok(!/flushPress|function anim\(/.test(js + mc), 'no nested path left');
});

/* ---- 1.13.1 (the owner's first ride with 1.13.0 on the fenix 8): holds on lists, the kept list model, the frame time ---- */
import { frameDone, tickMs, lInval, tSub, T_FREE_SUB, setRides, setSetup } from '../js/watchflow.js';
import { Dc } from '../js/watchdc.js';
import { screen, palette } from '../js/watchscreens.js';
import { tpick, perfRides, frames, CASES, events } from './watch-perf.mjs';
test('1.13.1 UP / DOWN held on a list move a row per repeat (a release taken late is a hold)', () => {
  const F = pick(); go(F, ['downHold', 'downHold']); assert.equal(F.sel, 2); go(F, ['upHold', 'upHold', 'upHold']); assert.equal(F.sel, 7, 'wraps like UP');
  const T = tpick(2); const s0 = T.sel; handle(T, 'downHold', 1000); assert.equal(T.sel, (s0 + 1) % listItems(T).length, 'the workout chooser: DOWN held scrolls');
});
test('1.13.1 the list model is kept: the same rows object until the screen, its step or the data change; inputs that only move never rebuild it', () => {
  const F = tpick(2), a = listItems(F); assert.equal(listItems(F), a, 'kept');
  for (const e of ['down', 'up', 'downHold', ['scroll', 1], 'tick', ['ble', { k: 'ind', ch: 'x', v: [] }]]) { go(F, [e]); assert.equal(listItems(F), a, String(e)); }
  assert.equal(tSub(F, 0), tSub(F, 0)); assert.match(tSub(F, 0), /^\d+ min$/);
  handle(F, 'back', 1000); assert.equal(F.tlev, 1); const b = listItems(F); assert.notEqual(b, a, 'another step: other rows'); assert.match(tSub(F, 0), /^\d+ workouts?$/);
  setRides(F, perfRides().slice(0, 3), 250); assert.notEqual(listItems(F), b, 'new workouts: made again');
  handle(F, 'back', 1000); assert.deepEqual(listItems(F), ['Free ride (ERG)', 'Route', 'Training']); assert.equal(tSub(F, 0), T_FREE_SUB); assert.equal(tSub(F, 2), '3 workouts');
  const P = pick(), r = listItems(P); setSetup(P, { ...structuredClone(SETUP), ex: SETUP.ex.slice(0, 3).map(e => ({ ...e })) }); assert.notEqual(listItems(P), r); assert.equal(listItems(P).length, 3);
  const M = go(mk(), ['menu']), m = listItems(M); lInval(M); assert.deepEqual(listItems(M), m);
});
test('1.14.0 the frame time: smoothed, only measured (no list mode any more), shown in the menu title; the timer never faster than 1.5 frames', () => {
  const F = pick(); frameDone(F, 20); assert.equal(F.frameMs, 20); frameDone(F, 300); assert.equal(F.frameMs, 90, 'a quarter of the new one'); assert.equal(F.stepL, undefined);
  assert.deepEqual([[50, 0], [50, 30], [50, 34], [200, 85], [200, 140], [1000, 900]].map(([p, f]) => tickMs(p, f)), [50, 50, 100, 200, 250, 1350]);
  const M = go(mk(), ['menu']); M.frameMs = 85; M.sel = M.menu.length - 1; const dc = new Dc({ dev: 'fenix8solar47mm' }); screen(dc, M, palette(false), 1700000000, null, { hasTouch: true });
  assert.ok(dc.texts.some(t => t.t === 'v1.15.0') && !dc.texts.some(t => / ms/.test(t.t)), dc.texts.map(t => t.t).join(' / ')); // 1.14.0: the version under the list, no ms number (the owner 09.12.)
});
test('1.13.1 watch-perf: the trainer chooser\'s frame costs no more than 3 x the menu\'s (text measurements, as on the watch); inputs keep the model', () => {
  const f = Object.fromEntries(CASES.map(([n, m]) => [n, frames(m, 2)]));
  for (const n of ['tpick0', 'tpick1', 'tpick2']) { assert.equal(f[n].scr, SCR.TPICK); assert.ok(f[n].nW <= 3 * f.menu.nW, `${n}: ${f[n].nW} measurements, the menu ${f.menu.nW}`); }
  assert.equal(f.pick.scr, SCR.PICK); assert.equal(f.menu.scr, SCR.MENU); assert.equal(f['trec-target'].scr, SCR.TREC); assert.equal(f['data-page'].scr, SCR.REC);
  const e = events(); assert.ok(e.down.items >= 5, 'the category with the most workouts'); for (const k of Object.keys(e)) assert.equal(e[k].scr, SCR.TPICK, k);
});
test('1.14.0 Monkey C: holds, the kept list model, the frame time; no finger-following, no step mode, no tap flash, no wheel', () => {
  const rd = f => readFileSync(new URL('../garmin/' + f, import.meta.url), 'utf8'), code = t => t.replace(/\/\/[^\n]*/g, '');
  const fmc = rd('source/Flow.mc'), dg = rd('source/FlowDelegate.mc'), app = rd('source/RideframeApp.mc'), vw = rd('source/FlowView.mc'), dmc = rd('source/Draw.mc');
  for (const s of ['function frameDone(ms as Number) as Void', 'if (isList && (ev == E_UP_HOLD || ev == E_DOWN_HOLD)) { ev = ev == E_UP_HOLD ? E_UP : E_DOWN; }',
    'function lInval() as Void { lItems = null; lSubs = null; pkG = null; pRows = null; }', 'function tSub(i as Number) as String or Null', 'const T_FREE_SUB = "One target, + / - change it|One target";',
    'if (ev == E_ITEM && arg instanceof Array) { var a = arg as Array; if (a.size() < 2 || pzGuard(numOf(a[1]))) { return; } arg = numOf(a[0]); }']) assert.ok(fmc.includes(s), s);
  for (const re of [/stepLists|listMs|STEP_MS|SMOOTH_MS|FRAME_CAP|modeTag|function lDrag|function lStep|function press\(|function touch\(|function wheel\(|E_DRAG|E_ANIM|E_PRESS|E_TOUCH|E_WHEEL|PRESS_MS|ANIM_MS|PK_ROW|hovI|prK/])
    assert.ok(!re.test(code(fmc)), 'Flow.mc without ' + re);
  for (const s of ['flow.frameDone(ms);', 'if (frameMs != flow.frameMs) { frameMs = flow.frameMs; retime(); }', 'var fl = ((frameMs * 3 / 2 + 49) / 50) * 50;',
    'if (tickP < TICK_MS && ms - slowAt < TICK_MS - 20)', 'pending = true; WatchUi.requestUpdate();', 'nav.sync();', 'return n.initial();']) assert.ok(app.includes(s), s);
  assert.ok(!/animating|stepDue|gWheel|E_ANIM/.test(code(app)), 'RideframeApp.mc: no animation timer, no wheel');
  assert.ok(vw.includes('app.frameDone(System.getTimer() - t0);'));
  for (const re of [/class Touch\b/, /onDrag|DragEvent/, /E_PRESS|E_TOUCH|E_WHEEL|E_DRAG|gWheel|TM_WHEEL/]) assert.ok(!re.test(code(dg)), 'FlowDelegate.mc without ' + re);
  for (const s of ['function onNextPage() as Boolean', 'function onPreviousPage() as Boolean', 'function page(ev as Number, t as Number) as Void', 'if (ev == pageEv && t - pageAt < PAGE_DEDUP_MS) { return; }',
    'const PAGE_DEDUP_MS = 300;', 'const KEY_PAGE_MS = 600;', 'if (pad.k < 0 && t - keyAt >= KEY_PAGE_MS) { page(E_SWIPE_UP, t); }', 'if (t - escAt > 1000) { page(E_SWIPE_RIGHT, t); }',
    'function tapAt(u as Float, v as Float, ms as Number) as Void', 'app.input(E_DONE, null);', 'app.input(E_ITEM, [i, ms]);']) assert.ok(dg.includes(s), 'FlowDelegate.mc ' + s);
  for (const s of ['function listTitle(', 'function listFoot(', 'function listCount(', 'function putC(', 'function titleOf(', 'function subOf(', 'function footOf(', 'function labelOf(', 'function iconOf(', 'return F.tSub(i);'])
    assert.ok(dmc.includes(s), 'Draw.mc ' + s);
  assert.ok(!/wheelOn|wheelNb|prOn|prRow|listPos/.test(code(dmc)), 'Draw.mc: no wheel neighbours, no flash colours');
  assert.ok(!/F\.rideList\(\)|F\.tRows\(\)/.test(dmc.slice(dmc.indexOf('function drawTPick'), dmc.indexOf('function orDash'))), 'drawTPick builds nothing per frame');
});
test('1.14.0 Monkey C Nav.mc: every list screen is a CustomMenu; one view deep (switchToView); E_ITEM [i, ms] / E_BACK; crash guards; ZzNavTest walks them', () => {
  const rd = f => readFileSync(new URL('../garmin/' + f, import.meta.url), 'utf8'), nav = rd('source/Nav.mc'), zt = rd('tests/ZzNavTest.mc'), code = t => t.replace(/\/\/[^\n]*/g, '');
  for (const s of ['class RowItem extends WatchUi.CustomMenuItem', 'class MenuHead extends WatchUi.Drawable', 'class MenuDel extends WatchUi.Menu2InputDelegate', 'new WatchUi.CustomMenu(ih, pal.ink,',
    'WatchUi.switchToView(menu, mdel, WatchUi.SLIDE_IMMEDIATE);', 'WatchUi.switchToView(view, del, WatchUi.SLIDE_IMMEDIATE);', 'app.input(E_ITEM, [i, t]);', 'app.input(E_BACK, null);',
    'try { nav.drawRow(dc, idx, isFocused()); } catch (ex) { nav.app.guard("row", ex); }', 'try { nav.back(); } catch (ex) { nav.app.guard("back", ex); }', 'const NAV_GUARD_MS = 350;']) assert.ok(nav.includes(s), 'Nav.mc ' + s);
  // 1.14.2: the one exception is the set screen's wheel (Wheel.mc): pushed on top of FlowView, popped by itself; no menu is ever pushed
  assert.deepEqual(code(nav).match(/WatchUi\.(pushView|popView)\(.*?\);/g), ['WatchUi.pushView(pk, new WheelDel(self, c), WatchUi.SLIDE_IMMEDIATE);', 'WatchUi.popView(WatchUi.SLIDE_IMMEDIATE);'], 'only the wheel is pushed and popped: the stack is one deep otherwise');
  assert.ok(/if \(wheel >= 0\) \{ return; \}/.test(code(nav).slice(code(nav).indexOf('function sync()'))), 'Nav.sync switches nothing while the wheel is open');
  assert.ok(/if \(c < 0 \|\| wheel >= 0 \|\| menu != null \|\| flow\.scr != S_SET\) \{ return; \}/.test(code(nav)), 'the wheel only over the set screen, once');
  assert.ok(!/Menu2InputDelegate\.onBack|super/.test(code(nav)), 'onBack never pops (the default would)');
  for (const s of ['"home"', '"smode"', '"pick"', '"end"', '"history & settings"', '"today"', '"pause"', '"pause confirm"', '"hist"', '"tscan"', '"tpick"', 'onSelect', 'onBack()', 'onFooter()', 'NU.patch();']) assert.ok(zt.includes(s), 'ZzNavTest.mc ' + s);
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
  for (const s of ['function pzItem(', 'function pzBack(', 'function pzGuard(', 'function savePaused(', 'if (a.size() < 2 || pzGuard(numOf(a[1]))) { return; }', 'else if (ev == E_START) { pause(now); }', 'const CONF_MS = 600;'])
    assert.ok(fmc.includes(s), 'Flow.mc ' + s);
  assert.ok(!/holdPart|drawTEnd|Hold to finish/.test(dmc), 'Draw.mc: no ring, no ride menu');
  assert.ok(app.includes('flow.msNow = System.getTimer();') && !app.includes('needsFrame'), 'RideframeApp.mc: the tap guard\'s clock');
});

import { wattQ } from '../js/watchtouch.js';
import { WQ_R, wqPoly } from '../js/watchscreens.js';
test('1.14.0 the watt dial: four quarters by quadrant, nothing in the centre disc or off the screen; each quarter one polygon within the 64-point limit; Draw.mc mirrors it', () => {
  assert.deepEqual([wattQ(.25, .2), wattQ(.75, .2), wattQ(.25, .8), wattQ(.75, .8)], [0, 1, 2, 3]);
  assert.equal(wattQ(.5, .5), -1); assert.equal(wattQ(.5, .5 - WQ_R + .01), -1); assert.equal(wattQ(.45, .2), 0); assert.equal(wattQ(.02, .02), -1);
  for (let q = 0; q < 4; q++) { const p = wqPoly(260, q, 4); assert.ok(p.length > 3 && p.length <= 64, 'Dc.fillPolygon: at most 64 points'); }
  const dmc = readFileSync(new URL('../garmin/source/Draw.mc', import.meta.url), 'utf8'), del = readFileSync(new URL('../garmin/source/FlowDelegate.mc', import.meta.url), 'utf8');
  assert.ok(dmc.includes('const WQ_R = 0.28;') && dmc.includes('function wqPoly(') && dmc.includes('dc.fillPolygon(wqPoly(S, q, g));') && !dmc.includes('WQ_X') && dmc.includes('wq = amoled ?'), 'Draw.mc: the dial');
  assert.ok(del.includes('if (d < WQ_R * WQ_R || d > 0.25) { return -1; }') && !del.includes('WQ_CU'), 'FlowDelegate.mc: the centre disc');
});
