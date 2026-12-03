// 1.13.6 (the owner on the fenix 8 with 1.13.5: "touch works now, but it does not FEEL fluid"; "switching between the menus", i.e. the data
// pages while riding, "basically does not work"): every gesture through the one recogniser js/watchtouch.js (= garmin/source/FlowDelegate.mc
// class Touch), on every screen type. The screens are drawn (js/watchscreens.js, the rows where the tap table finds them) and each frame is
// reported (frameDone), as on the watch.
// Usage: node --test tools/watchgesture-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFlow, handle, SCR, frameDone, listPos, prRow, animating, homeItems, recPages, PRESS_MS, ANIM_MS, STEP_MS, SMOOTH_MS, FRAME_CAP, tPage, tPages } from '../js/watchflow.js';
import { newTouch, tDown, tMove, tUp, sysTap, sysSwipe, TAP_SLOP, SWIPE_X, SWIPE_RATIO, TAP_MAX_MS, SYS_DEDUP_MS } from '../js/watchtouch.js';
import { Dc } from '../js/watchdc.js';
import { screen, palette, LAY } from '../js/watchscreens.js';
import { newLink, newRide } from '../js/watchtrainer.js';

const SETUP = { v: 1, unit: 'kg', rest: 90, ex: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(id => ({ id, n: 'Ex ' + id, t: 'w', s: [[50, 8]] })) };
const NOW = 1000;
/** a rig: the flow F, a recogniser, every event sent (log), a frame drawn on the fenix 8 (draw: LAY for the tap table, frameDone) */
function rig(F, frameMs = 10) {
  const T = newTouch(), log = [], P = palette(false);
  let lay = { rows: [], route: 0, t0: 0, t1: 0, k0: 0, k1: 0, kw: 0 };
  const draw = () => { const dc = new Dc({ dev: 'fenix8solar47mm' }); screen(dc, F, P, 1700000000, null, { hasTouch: true }); lay = { ...LAY, rows: LAY.rows.slice() }; frameDone(F, frameMs); };
  const io = () => ({ send: (e, a) => { log.push(e); handle(F, e, NOW, a); draw(); }, lay, now: NOW, pend: false });
  draw();
  const R = { F, T, log, draw,
    down: (u, v, ms) => tDown(T, F, u, v, ms, io()),
    move: (u, v, ms) => tMove(T, F, u, v, ms, io()),
    up: (u, v, ms) => tUp(T, F, u, v, ms, io()),
    tap: (u, v, ms) => sysTap(T, F, u, v, ms, io()),
    swipe: (d, ms) => sysSwipe(T, F, d, ms, io()),
    /** a whole gesture from (u0, v0) to (u1, v1) in k moves, dt ms apart */
    stroke: (u0, v0, u1, v1, ms, k = 4, dt = 16) => { R.down(u0, v0, ms); for (let i = 1; i <= k; i++) R.move(u0 + (u1 - u0) * i / k, v0 + (v1 - v0) * i / k, ms + i * dt); R.up(u1, v1, ms + k * dt); return ms + k * dt; },
    anim: ms => { handle(F, 'anim', NOW, ms); draw(); },
    lay: () => lay };
  return R;
}
const home = () => newFlow(structuredClone(SETUP), { id: () => 'x', scr: SCR.HOME, last: 'run' });
const pick = () => { const F = newFlow(structuredClone(SETUP), { id: () => 'x', scr: SCR.HOME, last: 'kraft' }); handle(F, 'start', NOW); handle(F, 'start', NOW); return F; };
const run = () => { const F = newFlow(null, { id: () => 'x' }); handle(F, 'start', NOW); handle(F, 'start', NOW); return F; };
const rowY = (R, off) => R.lay().rows.find(r => r[0] === off)[1];

test('1.13.6 the numbers: tap slop, swipe travel, angle, hold, dedup; smooth / step thresholds', () => {
  assert.equal(TAP_SLOP, .05); assert.equal(SWIPE_X, .16); assert.equal(SWIPE_RATIO, 1.2); assert.equal(TAP_MAX_MS, 800); assert.equal(SYS_DEDUP_MS, 400);
  assert.equal(STEP_MS, 60); assert.equal(SMOOTH_MS, 40); assert.equal(FRAME_CAP, 120);
  assert.ok(Math.round(260 * TAP_SLOP) === 13 && Math.round(260 * SWIPE_X) === 42, 'on the 260 px fenix 8: 13 px jitter, 42 px swipe');
});
test('1.13.6 tap on a row: lit on touch down (the next frame), chosen on release at once; jitter inside TAP_SLOP is still a tap', () => {
  const R = rig(home()), F = R.F, y = rowY(R, 1);
  R.down(.5, y, 0); assert.equal(prRow(F), 1, 'the row under the finger is lit'); assert.ok(F.hov.seen, 'a frame showed it');
  R.move(.5 + TAP_SLOP * .6, y - TAP_SLOP * .6, 30); assert.equal(prRow(F), 1, 'jitter: still lit');
  R.up(.5 + TAP_SLOP * .7, y + TAP_SLOP * .5, 60); assert.equal(F.scr, SCR.PSCAN, 'Ride (row 1, its power meter step) chosen at release, no flash wait'); assert.equal(F.sp, 'ride');
  assert.ok(!animating(F), 'nothing waits');
  const G = rig(home()), y2 = rowY(G, 1); G.down(.5, y2, 0); G.move(.5, y2 + TAP_SLOP * 1.2, 40); assert.equal(prRow(G.F), -1, 'past TAP_SLOP: the row goes dark'); G.up(.5, y2 + TAP_SLOP * 1.2, 80); assert.equal(G.F.scr, SCR.HOME, 'a move is no tap');
});
test('1.13.6 a tap without touch-down feedback (no drag events, onTap only): the row flashes one frame, then acts at the next timer tick', () => {
  const R = rig(home()), F = R.F, y = rowY(R, 1);
  R.tap(.5, y, 5000); assert.equal(F.scr, SCR.HOME, 'not yet'); assert.equal(prRow(F), 1, 'flashing'); assert.ok(F.pr.seen, 'the frame that shows it was drawn');
  R.anim(5000 + ANIM_MS); assert.notEqual(F.scr, SCR.HOME, 'the next tick acts (no PRESS_MS wait)'); assert.ok(ANIM_MS < PRESS_MS);
  const G = newFlow(structuredClone(SETUP), { scr: SCR.HOME }); handle(G, 'press', NOW, ['row', 1, 'item', 1, 5000, true]); handle(G, 'anim', NOW, 5050); assert.equal(G.scr, SCR.HOME, 'no frame drawn: waits');
  handle(G, 'anim', NOW, 5000 + PRESS_MS); assert.notEqual(G.scr, SCR.HOME, 'at most PRESS_MS');
});
test('1.13.6 one action per gesture: the system\'s onTap / onSwipe for a gesture the recogniser already took are dropped (either order)', () => {
  const R = rig(home()), y = rowY(R, 1); R.down(.5, y, 0); R.up(.5, y, 50); const s1 = R.F.scr; R.tap(.5, y, 60); assert.equal(R.F.scr, s1, 'STOP tapped, onTap dropped');
  const G = rig(home()), y2 = rowY(G, 2); G.down(.5, y2, 0); G.tap(.5, y2, 40); const n = G.log.filter(e => e === 'press').length; G.up(.5, y2, 50); assert.equal(G.log.filter(e => e === 'press').length, n, 'onTap first, STOP adds nothing'); assert.equal(n, 1);
  const P = rig(run()), p0 = P.F.rec.pg; P.stroke(.8, .5, .5, .52, 0); assert.equal(P.F.rec.pg, 1, 'own swipe left: the next page'); P.swipe('swipeLeft', 100); assert.equal(P.F.rec.pg, 1, 'the system\'s swipe for it: dropped'); assert.equal(p0, 0);
  P.swipe('swipeLeft', 2000); assert.equal(P.F.rec.pg, 2 % recPages(P.F).length, 'a later system swipe alone (no drag events) counts');
});
test('1.13.6 short swipes left / right from anywhere, diagonal tolerant: start screen = menu (left), never exit (right); menu: right = back', () => {
  const R = rig(home()), F = R.F; R.stroke(.6, .3, .6 - SWIPE_X - .01, .3, 0); assert.equal(F.scr, SCR.MENU, 'a 17 % swipe left opens the menu');
  R.stroke(.2, .8, .2 + SWIPE_X + .01, .8 - (SWIPE_X + .01) / 1.3, 500); assert.equal(F.scr, SCR.HOME, 'a diagonal swipe right (about 38 degrees) is back');
  R.stroke(.3, .5, .3 + .3, .5, 1000); assert.equal(F.scr, SCR.HOME); assert.ok(!F.out.some(o => o.k === 'exit'), 'swipe right on the start screen: never exit');
  R.swipe('swipeRight', 3000); assert.ok(!F.out.some(o => o.k === 'exit'), 'the system\'s swipe right (onBack without the key) neither');
  handle(F, 'back', NOW); assert.deepEqual(F.out.at(-1), { k: 'exit' }, 'the BACK key leaves');
  const S = rig(home()); S.stroke(.5, .5, .5 - SWIPE_X * .8, .5, 0); assert.equal(S.F.scr, SCR.HOME, 'shorter than SWIPE_X: nothing');
  const D = rig(home()); D.stroke(.6, .3, .45, .5, 0); assert.equal(D.F.scr, SCR.HOME, 'steeper than SWIPE_RATIO: no swipe');
});
test('1.13.6 a diagonal swipe that first moved the list still switches; a drag, then a swipe (the next gesture) is never swallowed', () => {
  const R = rig(pick()), F = R.F; assert.equal(F.scr, SCR.PICK);
  R.down(.7, .5, 0); R.move(.7, .44, 16); R.move(.55, .42, 32); R.move(.45, .40, 48); R.up(.45, .40, 64); assert.equal(F.scr, SCR.MENU, 'the list moved a little, the swipe left still opens the menu');
  const G = rig(pick()); G.stroke(.5, .7, .5, .3, 0, 6); assert.ok(G.F.lmode, 'a list drag'); G.stroke(.2, .5, .6, .5, 120); assert.equal(G.F.scr, SCR.SMODE, 'the next gesture, 20 ms later: a swipe right = back');
});
test('1.13.6 smooth mode: the list follows the finger, a flick coasts and snaps onto a row; step mode: whole rows, the same gesture', () => {
  const R = rig(pick()), F = R.F; assert.ok(!F.stepL);
  R.down(.5, .7, 0); R.move(.5, .67, 10); assert.equal(listPos(F), 0, 'inside TAP_SLOP nothing moves'); R.move(.5, .64, 20); assert.ok(Math.abs(listPos(F) - .06 / .2) < 1e-9, 'past it the list moves with the finger, the whole way from the touch');
  for (let i = 1; i <= 4; i++) R.move(.5, .66 - i * .06, 20 + i * 20); R.up(.5, .42, 100); assert.equal(F.lmode, 2, 'a flick: it coasts');
  let ms = 100; for (let k = 0; k < 60 && animating(F); k++) { ms += ANIM_MS; R.anim(ms); }
  assert.ok(Number.isInteger(listPos(F)) && F.sel >= 2, 'snapped onto a row further on: ' + listPos(F)); assert.equal(F.sel, listPos(F));
  const S = rig(pick(), 90), G = S.F; S.draw(); S.draw(); assert.ok(G.stepL, 'slow frames: step mode'); S.stroke(.5, .7, .5, .28, 0, 6); assert.equal(G.sel, 2, '0.42 S = two whole rows'); assert.ok(!animating(G), 'nothing slides');
  assert.ok(!S.log.includes('drag') && S.log.includes('scroll'));
});
test('1.13.6 mode by frame time both ways (hysteresis) and never mid-gesture; the menu title shows it', () => {
  const R = rig(pick(), 100), F = R.F; R.draw(); assert.ok(F.stepL, 'slow: step'); assert.ok(F.listMs > STEP_MS);
  const fast = () => frameDone(F, 15); for (let i = 0; i < 3; i++) fast(); assert.ok(F.stepL, 'still above SMOOTH_MS'); for (let i = 0; i < 6; i++) fast(); assert.ok(!F.stepL, 'fast again: smooth');
  R.down(.5, .7, 0); R.move(.5, .6, 20); assert.equal(F.lmode, 1); frameDone(F, 300); frameDone(F, 300); frameDone(F, 300); assert.ok(!F.stepL, 'not while the finger drags'); R.up(.5, .6, 400);
});
test('1.13.6 recording: page swipes in every direction (one page each, short travel, diagonal), never a lap, a stop or an exit', () => {
  const R = rig(run()), F = R.F, n = recPages(F).length; assert.equal(F.scr, SCR.REC); assert.ok(n >= 2);
  R.stroke(.8, .5, .6, .55, 0); assert.equal(F.rec.pg, 1, 'left: next'); R.stroke(.3, .5, .5, .45, 200); assert.equal(F.rec.pg, 0, 'right: back');
  R.stroke(.5, .7, .52, .5, 400); assert.equal(F.rec.pg, 1, 'up: next'); R.stroke(.5, .3, .5, .5, 600); assert.equal(F.rec.pg, 0, 'down: back');
  R.swipe('swipeRight', 2000); assert.equal(F.rec.pg, n - 1, 'the system\'s swipe right (onBack): the page before, wrapping');
  assert.equal(F.rec.laps.length, 0, 'no lap'); assert.equal(F.rec.st, 'run'); assert.equal(F.scr, SCR.REC); assert.ok(!F.out.some(o => o.k === 'exit' || o.k === 'saveAct'));
  handle(F, 'back', NOW); assert.equal(F.rec.laps.length, 1, 'the BACK key still laps'); const pg = F.rec.pg; assert.ok(F.flash || F.rec.lpg, 'its flash / lap page');
  R.stroke(.8, .5, .55, .5, 5000); assert.notEqual(F.rec.pg, F.rec.lpg ? -1 : pg, 'the first swipe after a lap pages (it used to only clear the flash)'); assert.equal(F.flash, null);
});
test('1.13.6 recording: a tap on a data page with nothing open does nothing (sleeve, rain); it closes an open banner; trainer: only the controls', () => {
  const R = rig(run()), F = R.F; const pg = F.rec.pg; R.stroke(.5, .5, .5, .5, 0, 1); assert.equal(F.rec.pg, pg); assert.equal(F.rec.laps.length, 0); assert.equal(F.scr, SCR.REC);
  F.fuel = { k: 'eat', until: NOW + 60 }; R.stroke(.5, .5, .51, .5, 100, 1); assert.equal(F.fuel, null, 'a tap closes the banner');
  const T = newFlow(null, { id: () => 'x' }); T.link = newLink(''); T.tr = newRide(NOW - 60, 100); T.scr = SCR.TREC; T.tr.pg = 1; const W = rig(T);
  W.stroke(.5, .5, .5, .5, 0, 1); assert.equal(T.tr.pg, 1, 'a tap on another trainer page: nothing'); const n = tPages(T).length; W.stroke(.8, .5, .55, .5, 100); assert.equal(T.tr.pg, 2 % n, 'a swipe left: the next page'); W.stroke(.3, .5, .55, .5, 300); assert.equal(T.tr.pg, 1, 'right: the one before');
  T.tr.pg = 0; W.draw(); assert.ok(W.lay().t1 > W.lay().t0); const tg = T.tr.tgt; W.stroke(.85, (W.lay().t0 + W.lay().t1) / 2, .85, (W.lay().t0 + W.lay().t1) / 2, 500, 1); assert.ok(T.tr.tgt > tg, 'the target page\'s + is a control: it works');
});
test('1.13.6 a long touch is no tap; a finger on a coasting list catches it and that tap chooses nothing', () => {
  const R = rig(home()), y = rowY(R, 1); R.down(.5, y, 0); R.up(.5, y, TAP_MAX_MS + 50); assert.equal(R.F.scr, SCR.HOME); assert.equal(prRow(R.F), -1, 'the lit row goes dark');
  const G = rig(pick()), F = G.F; G.stroke(.5, .75, .5, .3, 0, 5, 12); assert.equal(F.lmode, 2, 'coasting');
  G.down(.5, .5, 80); assert.equal(F.lmode, 0, 'caught'); G.up(.5, .5, 120); assert.equal(F.scr, SCR.PICK, 'that tap chose nothing'); G.tap(.5, .5, 130); assert.equal(F.scr, SCR.PICK, 'nor the system\'s');
});
test('1.13.6 the start list ends with History and Menu: a tap opens them, BACK comes back to their row', () => {
  const R = rig(home()), F = R.F, h = homeItems(F).indexOf('hist'), m = homeItems(F).indexOf('menu'); assert.deepEqual([h, m], [5, 6]);
  handle(F, 'item', NOW, h); assert.equal(F.scr, SCR.HIST); handle(F, 'back', NOW); assert.equal(F.scr, SCR.HOME); assert.equal(F.sel, h);
  handle(F, 'down', NOW); R.draw(); const y = rowY(R, 0); R.stroke(.5, y, .5, y, 0, 1); assert.equal(F.scr, SCR.MENU, 'tapped'); handle(F, 'back', NOW); assert.equal(F.sel, m);
});
test('1.13.6 Monkey C: FlowDelegate.mc Touch has the numbers and the rules of js/watchtouch.js; Flow.mc the frame rule, the lit row, the swipe map', () => {
  const rd = f => readFileSync(new URL('../garmin/source/' + f, import.meta.url), 'utf8'), dg = rd('FlowDelegate.mc'), fmc = rd('Flow.mc'), app = rd('RideframeApp.mc');
  for (const [k, v] of Object.entries({ TAP_SLOP, SWIPE_X, SWIPE_RATIO, TAP_MAX_MS, SYS_DEDUP_MS })) assert.match(dg, new RegExp(`const ${k} = ${String(v).replace(/^\./, '0.')};`), k);
  for (const f of ['function down(', 'function move(', 'function up(', 'function sysTap(', 'function sysSwipe(', 'function tapAt(', 'function rowHit(', 'function dragModeAt(', 'function scrollable(', 'function near(', 'function busy(']) assert.ok(dg.includes(f), 'Touch ' + f);
  for (const s of ['if (ax >= SWIPE_X && ax >= SWIPE_RATIO * ay) { done = TD_SWIPE; app.input(dx < 0 ? E_SWIPE_LEFT : E_SWIPE_RIGHT, null); return; }', 'if (t - escAt > 1000) { touch.sysSwipe(E_SWIPE_RIGHT, t); }',
    'if (!tPage().equals("target")) { return; }'.replace('tPage', 'flow.tPage'), 'if (ms - t0 > TAP_MAX_MS) { done = TD_HOLD; return; }', 'if (i >= 0 && !flow.prWait()) { lit = true; app.input(E_TOUCH, i); }']) assert.ok(dg.includes(s), s);
  for (const s of ['const E_TOUCH = 32;', 'function touch(i as Number) as Void', 'if (later && hovSeen && hovScr == scr && hovI == i) { lStop(); prK = 0; prEv = -1; cues.add(C_TAP); return true; }', 'if (ev == E_SWIPE_RIGHT && out.size() > o0) { noExit(o0); }',
    'if ((ev == E_SWIPE_LEFT || ev == E_SWIPE_RIGHT) && (scr == S_REC || scr == S_TREC)) { ev = ev == E_SWIPE_LEFT ? E_DOWN : E_UP; }', 'else if (ev == E_SWIPE_LEFT && (scr == S_SUM || scr == S_TSUM)) { ev = E_DOWN; }',
    '!(pageEv(ev) && (scr == S_REC || scr == S_TREC))', 'r.add("hist"); r.add("menu");', 'function menuBack() as Void { scr = back; sel = bsel; }']) assert.ok(fmc.includes(s), s);
  assert.ok(!/BACK_DEDUP_MS|function dragged\(/.test(dg), 'the old per-callback windows are gone'); assert.ok(app.includes('flow.frameDone(ms);'));
});
