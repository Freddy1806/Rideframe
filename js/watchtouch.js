// RIDEFRAME watch: the touch concept (1.13.6), one recogniser for every screen. The owner on the fenix 8 with 1.13.5: "touch works fluidly
// now, but it does not FEEL fluid; switching between the menus is stuttery, and touch basically does not work for it at all".
// garmin/source/FlowDelegate.mc class Touch is this file function by function (tools/watchtouch-test.mjs checks the numbers and rules);
// js/watchsim.js drives it with pointer events, the watch with onDrag (START / CONTINUE / STOP), onTap, onSwipe and onBack.
//
// One gesture = finger down .. finger up. Coordinates are screen fractions (0..1), times System.getTimer() ms.
//  - down: a row under the finger lights up at once (flow 'touch' i, drawn like a pressed row); a list that coasts is caught (stops) and
//    this gesture's tap only stops it.
//  - the finger moves TAP_SLOP of the screen: the gesture is decided once, by the main direction and where it started: up / down over a
//    list = the list follows the finger ('drag' pixels in smooth mode, 'scroll' whole rows in step mode), over kg / reps or the
//    trainer's target = the wheel, sideways = a swipe candidate; the lit row goes dark.
//  - up: sideways SWIPE_X or more (and at least SWIPE_RATIO times the vertical travel) = swipeLeft / swipeRight, wherever it started,
//    also after a list moved a little; a gesture that moved nothing and travelled SWIPE_X up / down = swipeUp / swipeDown; a list
//    dragged in smooth mode coasts / snaps ('dragEnd'); one that never left TAP_SLOP and was shorter than TAP_MAX_MS = a tap at the
//    point where it went down (jitter never loses a tap).
//  - the system's own tap / swipe / BACK behaviour for the same gesture (whichever order they come in) is taken only when this gesture
//    has done nothing yet: one action per gesture. A device that sends no drag events at all still works through them.
import { SCR, prWait, PRESS_MS, DRAG_IDLE_MS, pxList, dragRow, WHEEL_STEP, listItems, todayList, tPage, tsPages, curEx, spwOn } from './watchflow.js';
import { shown } from './watchtrainer.js';

/** TAP_SLOP: the finger may move this much (screen fraction: 13 px on 260, 21 px on 416) and it is still a tap, nothing moves yet;
 *  SWIPE_X: a sideways swipe's travel (16 %: 42 px on 260); SWIPE_RATIO: sideways at least this times the vertical travel (a swipe may
 *  drift up to about 40 degrees); TAP_MAX_MS: a longer touch is no tap; SYS_DEDUP_MS: the system's tap / swipe this long after the
 *  gesture ended still belongs to it */
export const TAP_SLOP = .05, SWIPE_X = .16, SWIPE_RATIO = 1.2, TAP_MAX_MS = 800, SYS_DEDUP_MS = 400;

/** a recogniser: on (a finger is down), x0 y0 t0 (where / when it went down), y1 (the anchor of the next row / wheel step; smooth: the last
 *  y sent), mode ('' undecided, 'px' list by pixels, 'list' list by rows, 'wheel', 'h' sideways, 'none' a vertical move over nothing),
 *  col (the wheel's column), any (it moved a list / a wheel), acc (pixels not sent yet), sent (ms of the last drag sent), done ('' or
 *  'tap', 'swipe', 'hold': what this gesture did), caught (it stopped a coasting list), lit (a row is lit), end (ms it ended), last (ms of
 *  its last event: a gesture whose STOP never came is over after DRAG_IDLE_MS) */
export function newTouch() {
  return { on: false, x0: 0, y0: 0, t0: 0, y1: 0, mode: '', col: 0, any: false, acc: 0, sent: 0, done: '', caught: false, lit: false, end: -1e9, last: 0 };
}
/** the trainer / power meter screens show their lists (FlowDelegate.tList / pList) */
const tList = F => ['scan', 'off'].includes(shown(F.link));
const pList = (F, now) => !spwOn(F, now) && ['scan', 'off'].includes(shown(F.pm)) && F.pm.list.length > 0;
/** the screens a dragged finger scrolls (FlowDelegate.scrollable) */
export const scrollable = (F, now) => !F.flash && ([SCR.PICK, SCR.MENU, SCR.HOME, SCR.MORE, SCR.SMODE, SCR.RPICK, SCR.END, SCR.SAVEQ, SCR.SUM, SCR.PAUSE, SCR.TPICK, SCR.HIST].includes(F.scr)
  || F.scr === SCR.TSCAN && tList(F) || F.scr === SCR.PSCAN && pList(F, now));
/** what a vertical drag that starts at (u, v) does: ['wheel', column] over the set screen's numbers (timed: the seconds) or the trainer's
 *  target as drawn, ['list'] on a list, ['none'] */
export function dragModeAt(F, u, v, L, now) {
  if (F.flash) return ['none', 0];
  if (F.scr === SCR.SET && v > .36 && v < .72) return ['wheel', curEx(F).t === 'time' || u >= .51 ? 1 : 0];
  if (F.scr === SCR.TREC && F.tr && tPage(F) === 'target' && v > L.t0 && v < L.t1) return ['wheel', 0];
  return scrollable(F, now) ? ['list', 0] : ['none', 0];
}
/** the row drawn nearest to v (within 0.09 S): [offset, y] or null (the rows as the screen drew them, js/watchscreens.js LAY.rows) */
export const rowAt = (rows, v) => { let b = null; for (const r of rows) if (Math.abs(r[1] - v) < .09 && (!b || Math.abs(r[1] - v) < Math.abs(b[1] - v))) b = r; return b; };
const MENUS = [SCR.MENU, SCR.END, SCR.SAVEQ, SCR.PAUSE], PICKS = [SCR.PICK, SCR.MORE, SCR.SMODE, SCR.RPICK, SCR.TSCAN, SCR.TPICK, SCR.PSCAN, SCR.HIST];
/** the list row (its index) a finger at v is on, -1 none: the start menu, the menus, the pick lists, TODAY (the rows as drawn) */
export function rowHit(F, u, v, L, now) {
  const s = F.scr;
  if (F.flash || s === SCR.TSCAN && !tList(F) || s === SCR.PSCAN && !pList(F, now)) return -1;
  if (s !== SCR.HOME && s !== SCR.TODAY && !MENUS.includes(s) && !PICKS.includes(s)) return -1;
  const r = rowAt(L.rows, v), n = s === SCR.TODAY ? todayList(F).length : listItems(F).length, i = r ? F.sel + r[0] : -1;
  return i >= 0 && i < n ? i : -1;
}
/** a tap at (u, v): the flow's event (the tap table; FlowDelegate.mc Touch.tapAt). Recording: only controls take a tap (the trainer's
 *  - / + / target and SKIP, the banner / popup on a data page), a sleeve or rain on another page does nothing */
export function tapAt(F, u, v, ms, io) {
  const s = F.scr, L = io.lay, send = io.send;
  if (F.flash) return send('tap');
  if (prWait(F)) { const sc = F.scr; send('anim', ms); if (F.scr !== sc || prWait(F)) return; } // a row still waiting for its flash: it first (a tap on the old screen is no tap on the new one)
  const press = (k, i, e, a, later) => send('press', [k, i, e, a, ms, later]);
  if (s === SCR.SET) { if (v > .72 && Math.abs(u - .5) < .24) return press('done', -1, 'done', null, true); if (v > .36 && v < .72) return send('focus', u < .51 ? 0 : 1); return; }
  if (s === SCR.READY && F.sp !== 'other' && L.route > 0 && Math.abs(v - L.route) < .04) return send('down'); // the route line
  if (s === SCR.TREC) {
    if (F.tr && tPage(F) === 'skip') { if (L.kw > 0 && v > L.k0 - .02 && v < L.k1 + .02 && Math.abs(u - .5) < L.kw + .02) press('skip', -1, 'item', 3, false); return; }
    if (F.tr && tPage(F) !== 'target') return; // 1.13.6: another page: no control, nothing (it used to jump to the target page)
    if (v > L.t0 && v < L.t1) { const z = u < .31 ? 0 : u > .69 ? 1 : 2; press(['minus', 'plus', 'tgt'][z], -1, 'item', z, false); }
    return;
  }
  if (s === SCR.THR || s === SCR.TSCAN && !tList(F) || s === SCR.PSCAN && !pList(F, io.now)) return send('tap');
  if (s === SCR.TODAY) { const i = rowHit(F, u, v, L, io.now); return i >= 0 ? press('row', i, 'item', i, true) : send('tap'); }
  if (s === SCR.TSUM) { const n = tsPages(F).length; return send(F.sel % n === n - 1 && v > .78 ? 'done' : 'tap'); } // the last page's DONE: done, else the next page
  if (s === SCR.HOME || MENUS.includes(s) || PICKS.includes(s)) { const i = rowHit(F, u, v, L, io.now); if (i >= 0) press('row', i, 'item', i, true); return; }
  if (s === SCR.PAIR) { if (v > .4 && v < .6 && u > .13 && u < .87) return send('focus', Math.min(5, Math.max(0, Math.floor((u - .146) / .118)))); return send('tap'); }
  send('tap'); // REC: closes the banner / popup (else nothing); READY / REST / SUM / RSUM / HDET: like START
}
/** finger down at (u, v) (onDrag DRAG_TYPE_START) */
export function tDown(T, F, u, v, ms, io) {
  Object.assign(T, { on: true, x0: u, y0: v, t0: ms, y1: v, mode: '', col: 0, any: false, acc: 0, done: '', caught: false, lit: false, last: ms });
  if ((F.lmode === 2 || F.lmode === 3) && !F.lbtn) { T.caught = true; io.send('touch', -1); return; } // a coasting list: caught
  const i = rowHit(F, u, v, io.lay, io.now);
  if (i >= 0 && !prWait(F)) { T.lit = true; io.send('touch', i); }
}
/** the finger at (u, v) (onDrag DRAG_TYPE_CONTINUE; also the start of up) */
export function tMove(T, F, u, v, ms, io) {
  if (!T.on) return;
  T.last = ms;
  const dx = u - T.x0, dy = v - T.y0, ax = Math.abs(dx), ay = Math.abs(dy);
  if (!T.mode) {
    if (Math.max(ax, ay) < TAP_SLOP) return;
    if (T.lit) { T.lit = false; io.send('touch', -1); }
    if (prWait(F)) io.send('anim', ms + PRESS_MS); // a tapped row's action first
    const m = ay > ax ? dragModeAt(F, T.x0, T.y0, io.lay, io.now) : ['h', 0];
    T.mode = m[0] === 'list' && pxList(F) ? 'px' : m[0]; T.col = m[1];
    if (T.mode === 'none' || T.mode === 'h') return;
  }
  if (T.mode === 'px') { // smooth: the list moves by the finger's pixels; samples while a frame is pending are merged (one frame per frame)
    T.acc += T.y1 - v; T.y1 = v;
    if (T.acc !== 0 && !(io.pend && ms - T.sent < F.frameMs)) { const d = T.acc; T.acc = 0; T.any = true; T.sent = ms; io.send('drag', [d, ms]); }
    return;
  }
  if (T.mode === 'list' || T.mode === 'wheel') { // step mode / the wheel: whole rows / steps, the anchor moves by whole steps (nothing lost)
    const wh = T.mode === 'wheel', step = wh ? WHEEL_STEP : dragRow(F.scr), n = Math.trunc((T.y1 - v) / step);
    if (n !== 0) { T.y1 -= n * step; T.any = true; T.sent = ms; io.send(wh ? 'wheel' : 'scroll', wh ? [T.col, n] : n); }
  }
}
/** the finger lifted at (u, v) (onDrag DRAG_TYPE_STOP) */
export function tUp(T, F, u, v, ms, io) {
  if (!T.on) return;
  tMove(T, F, u, v, ms, { ...io, pend: false }); // the last sample always goes
  T.on = false; T.end = ms;
  const dx = u - T.x0, dy = v - T.y0, ax = Math.abs(dx), ay = Math.abs(dy);
  if (T.mode === 'px') io.send('dragEnd', ms);
  if (T.lit) { T.lit = false; if (T.done || T.mode || ms - T.t0 > TAP_MAX_MS) io.send('touch', -1); }
  if (T.done) return; // the system's tap / swipe for this gesture came first
  if (ax >= SWIPE_X && ax >= SWIPE_RATIO * ay) { T.done = 'swipe'; io.send(dx < 0 ? 'swipeLeft' : 'swipeRight'); return; }
  if (!T.any && (T.mode === 'none' || T.mode === '') && ay >= SWIPE_X && ay >= SWIPE_RATIO * ax) { T.done = 'swipe'; io.send(dy < 0 ? 'swipeUp' : 'swipeDown'); return; }
  if (T.mode) return;
  if (ms - T.t0 > TAP_MAX_MS) { T.done = 'hold'; return; } // a long touch is no tap
  T.done = 'tap';
  if (!T.caught) tapAt(F, T.x0, T.y0, ms, io);
}
/** this gesture (still down, or ended SYS_DEDUP_MS ago or less) already did something: the system's tap / swipe for it is dropped */
const near = (T, ms) => T.on && ms - T.last < DRAG_IDLE_MS || ms - T.end < SYS_DEDUP_MS;
const busy = (T, ms) => near(T, ms) && (!!T.done || T.any || T.caught);
/** the system's tap (onTap) */
export function sysTap(T, F, u, v, ms, io) {
  if (busy(T, ms)) return;
  if (near(T, ms)) { T.done = 'tap'; T.lit = false; }
  tapAt(F, u, v, ms, io);
}
/** the system's swipe (onSwipe; onBack that came without the BACK key = a swipe right): dir 'swipeLeft' ... */
export function sysSwipe(T, F, dir, ms, io) {
  if (busy(T, ms)) {
    if (T.on && T.mode === 'px' && F.lmode === 1) { T.on = false; T.end = ms; io.send('dragEnd', ms); } // its STOP did not come: the swipe ends it
    return;
  }
  if (near(T, ms)) { T.done = 'swipe'; if (T.lit) { T.lit = false; io.send('touch', -1); } }
  io.send(dir);
}
