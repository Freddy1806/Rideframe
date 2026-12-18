// 1.13.6 / 1.14.0: every gesture in the preview through js/watchtouch.js. On the watch (1.14.0) the lists are the firmware's own menus
// (garmin/source/Nav.mc) and FlowDelegate.mc takes only the system's onTap / onSwipe / onNextPage / onPreviousPage / onBack: one action
// per gesture, nothing follows the finger. The preview's recogniser turns a pointer gesture into that one tap or swipe; over a list it
// moves the rows one by one ('scroll'). The screens are drawn (js/watchscreens.js, the rows where the tap table finds them).
// Usage: node --test tools/watchgesture-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFlow, handle, SCR, frameDone, homeItems, recPages, tPages } from '../js/watchflow.js';
import { newTouch, tDown, tMove, tUp, sysTap, sysSwipe, dragModeAt, TAP_SLOP, SWIPE_X, SWIPE_RATIO, TAP_MAX_MS, SYS_DEDUP_MS } from '../js/watchtouch.js';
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
    down: (u, v, ms) => tDown(T, F, u, v, ms),
    move: (u, v, ms) => tMove(T, F, u, v, ms, io()),
    up: (u, v, ms) => tUp(T, F, u, v, ms, io()),
    tap: (u, v, ms) => sysTap(T, F, u, v, ms, io()),
    swipe: (d, ms) => sysSwipe(T, F, d, ms, io()),
    /** a whole gesture from (u0, v0) to (u1, v1) in k moves, dt ms apart */
    stroke: (u0, v0, u1, v1, ms, k = 4, dt = 16) => { R.down(u0, v0, ms); for (let i = 1; i <= k; i++) R.move(u0 + (u1 - u0) * i / k, v0 + (v1 - v0) * i / k, ms + i * dt); R.up(u1, v1, ms + k * dt); return ms + k * dt; },
    lay: () => lay };
  return R;
}
const home = () => newFlow(structuredClone(SETUP), { id: () => 'x', scr: SCR.HOME, last: 'run' });
const pick = () => { const F = newFlow(structuredClone(SETUP), { id: () => 'x', scr: SCR.HOME, last: 'kraft' }); handle(F, 'start', NOW); handle(F, 'start', NOW); handle(F, 'start', NOW); return F; }; // 1.14.3: own exercises without a group: Other
const run = () => { const F = newFlow(null, { id: () => 'x' }); handle(F, 'start', NOW); handle(F, 'start', NOW); return F; };
const rowY = (R, off) => R.lay().rows.find(r => r[0] === off)[1];

test('1.13.6 the numbers: tap slop, swipe travel, angle, hold, dedup', () => {
  assert.equal(TAP_SLOP, .05); assert.equal(SWIPE_X, .16); assert.equal(SWIPE_RATIO, 1.2); assert.equal(TAP_MAX_MS, 800); assert.equal(SYS_DEDUP_MS, 400);
  assert.ok(Math.round(260 * TAP_SLOP) === 13 && Math.round(260 * SWIPE_X) === 42, 'on the 260 px fenix 8: 13 px jitter, 42 px swipe');
});
test('1.14.0 a tap on a row acts at release, at once (no lit row, no flash, no timer); jitter inside TAP_SLOP is still a tap', () => {
  const R = rig(home()), F = R.F, y = rowY(R, 1);
  R.down(.5, y, 0); assert.equal(F.scr, SCR.HOME, 'nothing on touch down'); assert.equal(F.pr, undefined, 'no lit row model');
  R.move(.5 + TAP_SLOP * .6, y - TAP_SLOP * .6, 30); R.up(.5 + TAP_SLOP * .7, y + TAP_SLOP * .5, 60); assert.equal(F.scr, SCR.PSCAN, 'Ride (row 1, its power meter step) chosen at release'); assert.equal(F.sp, 'ride');
  assert.deepEqual(R.log, ['item']);
  const G = rig(home()), y2 = rowY(G, 1); G.down(.5, y2, 0); G.move(.5, y2 + TAP_SLOP * 1.2, 40); G.up(.5, y2 + TAP_SLOP * 1.2, 80); assert.equal(G.F.scr, SCR.HOME, 'a move is no tap');
});
test('1.14.0 the system\'s onTap alone (no drag events): the row acts at once', () => {
  const R = rig(home()), F = R.F, y = rowY(R, 1); R.tap(.5, y, 5000); assert.equal(F.scr, SCR.PSCAN, 'acted, no waiting');
});
test('1.13.6 one action per gesture: the system\'s onTap / onSwipe for a gesture the recogniser already took are dropped (either order)', () => {
  const R = rig(home()), y = rowY(R, 1); R.down(.5, y, 0); R.up(.5, y, 50); const s1 = R.F.scr; R.tap(.5, y, 60); assert.equal(R.F.scr, s1, 'STOP tapped, onTap dropped');
  const G = rig(home()), y2 = rowY(G, 1); G.down(.5, y2, 0); G.tap(.5, y2, 40); const n = G.log.filter(e => e === 'item').length; G.up(.5, y2, 50); assert.equal(G.log.filter(e => e === 'item').length, n, 'onTap first, STOP adds nothing'); assert.equal(n, 1);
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
test('1.14.0 a vertical drag over a list moves it row by row (no pixel position, no coast); the next gesture is never swallowed', () => {
  const R = rig(pick()), F = R.F; assert.equal(F.scr, SCR.PICK); assert.equal(dragModeAt(F, NOW), 'list');
  R.down(.5, .7, 0); R.move(.5, .67, 10); assert.equal(F.sel, 0, 'inside TAP_SLOP nothing moves'); R.move(.5, .55, 20); assert.equal(F.sel, 0, 'less than a row: nothing');
  R.move(.5, .48, 30); assert.equal(F.sel, 1, 'a row distance: one row'); R.move(.5, .28, 40); assert.equal(F.sel, 2); R.up(.5, .28, 50);
  assert.ok(R.log.every(e => e === 'scroll'), R.log.join()); assert.equal(F.lmode, undefined, 'no list motion state'); assert.equal(F.sel, 2, 'nothing coasts after the lift');
  R.stroke(.2, .5, .6, .5, 120); assert.deepEqual([F.scr, F.pgrp], [SCR.PICK, -1], 'the next gesture, 70 ms later: a swipe right = back (1.14.3: to the groups)');
  const D = rig(pick()); D.down(.7, .5, 0); D.move(.7, .44, 16); D.move(.55, .42, 32); D.move(.45, .40, 48); D.up(.45, .40, 64); assert.equal(D.F.scr, SCR.MENU, 'diagonal: sideways first decided, a swipe left opens the menu');
});
test('1.14.0 no wheel: a vertical drag over kg / reps or the trainer target moves nothing; a vertical swipe there is one step', () => {
  const F = pick(); handle(F, 'start', NOW); assert.equal(F.scr, SCR.SET); assert.equal(dragModeAt(F, NOW), 'none');
  const R = rig(F), r0 = F.reps, k0 = F.kg; R.down(.7, .6, 0); for (let i = 1; i < 8; i++) R.move(.7, .6 - i * .02, i * 30); assert.deepEqual([F.reps, F.kg], [r0, k0], 'nothing follows the finger');
  R.up(.7, .4, 300); assert.equal(R.log.filter(e => e === 'swipeUp').length, 1, 'one swipe at the end'); assert.equal(F.kg, k0 + 2.5, 'one step of the focused column (kg)');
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
  T.tr.pg = 0; W.draw(); const tg = T.tr.tgt; W.stroke(.85, .5, .85, .5, 500, 1); W.stroke(.15, .5, .15, .5, 1000, 1); assert.equal(T.tr.tgt, tg, '1.14.0: the target page has no buttons');
  T.tr.pg = tPages(T).indexOf('watts'); W.draw(); let ms = 1000;
  for (const [u, v, d] of [[.25, .2, -5], [.75, .3, 5], [.3, .8, -1], [.7, .72, 1], [.12, .45, -5], [.88, .55, 1]]) { const a = T.tr.tgt; W.stroke(u, v, u, v, ms += 500, 1); assert.equal(T.tr.tgt, a + d, `1.14.0 the watt page: a tap at ${u}, ${v} = ${d}`); }
  const a = T.tr.tgt; W.stroke(.5, .5, .5, .5, ms += 500, 1); W.stroke(.6, .6, .6, .6, ms += 500, 1); assert.equal(T.tr.tgt, a, 'the centre block (the watts, the target): no button');
});
test('1.13.6 a long touch is no tap', () => {
  const R = rig(home()), y = rowY(R, 1); R.down(.5, y, 0); R.up(.5, y, TAP_MAX_MS + 50); assert.equal(R.F.scr, SCR.HOME); assert.deepEqual(R.log, []);
});
test('1.14.0 the start list ends with one row History & settings: a tap opens it (History first), BACK comes back to its row', () => {
  const R = rig(home()), F = R.F, k = homeItems(F).indexOf('set'); assert.equal(k, homeItems(F).length - 1); assert.equal(k, 5, 'four sports, More, then the settings row');
  F.sel = k; R.draw(); const y = rowY(R, 0); R.stroke(.5, y, .5, y, 0, 1); assert.equal(F.scr, SCR.MENU, 'tapped'); assert.equal(F.menu[0], 'History');
  handle(F, 'item', NOW, 0); assert.equal(F.scr, SCR.HIST); handle(F, 'back', NOW); assert.equal(F.scr, SCR.MENU, 'BACK: History & settings'); assert.equal(F.sel, 0, 'History selected');
  handle(F, 'back', NOW); assert.equal(F.scr, SCR.HOME); assert.equal(F.sel, k, 'back on the settings row');
});
