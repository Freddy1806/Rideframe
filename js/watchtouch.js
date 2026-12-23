// RIDEFRAME watch: the touch concept (1.13.6), one recogniser for every screen. The owner on the fenix 8 with 1.13.5: "touch works fluidly
// now, but it does not FEEL fluid; switching between the menus is stuttery, and touch basically does not work for it at all".
// garmin/source/FlowDelegate.mc class Touch is this file function by function (tools/watchtouch-test.mjs checks the numbers and rules);
// js/watchsim.js drives it with pointer events, the watch with onDrag (START / CONTINUE / STOP), onTap, onSwipe and onBack.
//
// 1.14.0 (the owner on the fenix 8 with 1.13.6: touch "abgehackt", maybe worse): on the watch every LIST is now the firmware's own
// (garmin/source/Nav.mc, WatchUi.CustomMenu): it scrolls, flings and takes taps by itself, smoothly, whatever rate Connect IQ delivers
// onDrag at (Garmin bug CIQQA-4206). The watch's FlowDelegate has no drag recogniser any more: it takes the system's onTap (acts at once,
// no flash, no waiting) and onSwipe / onNextPage / onPreviousPage / onBack-without-key (one page change per gesture, deduplicated).
// This file is the preview's stand-in for both: a pointer gesture becomes the one tap or the one swipe the watch's system would
// deliver; over a list (drawn by js/watchscreens.js, the firmware's list cannot run in a browser) a vertical drag moves it ROW BY ROW
// ('scroll', DRAG_ROW of the screen per row), nothing follows the finger, nothing coasts.
// One gesture = finger down .. finger up. Coordinates are screen fractions (0..1), times ms.
//  - the finger moves TAP_SLOP of the screen: decided once: up / down over a list = row by row ('scroll'), sideways = a swipe candidate.
//  - up: sideways SWIPE_X or more (and at least SWIPE_RATIO times the vertical travel) = swipeLeft / swipeRight; a gesture that moved
//    nothing and travelled SWIPE_X up / down = swipeUp / swipeDown; one that never left TAP_SLOP and was shorter than TAP_MAX_MS = a tap
//    at the point where it went down.
//  - the system's own tap / swipe for the same gesture (whichever order they come in) is taken only when this gesture has done nothing
//    yet: one action per gesture.
import { SCR, dragRow, listItems, tPage, tsPages, spwOn, WQ_ITEM, SUP_ITEM } from './watchflow.js';
import { shown } from './watchtrainer.js';
import { WQ_R } from './watchscreens.js';

/** TAP_SLOP: the finger may move this much (screen fraction: 13 px on 260, 21 px on 416) and it is still a tap, nothing moves yet;
 *  SWIPE_X: a sideways swipe's travel (16 %: 42 px on 260); SWIPE_RATIO: sideways at least this times the vertical travel (a swipe may
 *  drift up to about 40 degrees); TAP_MAX_MS: a longer touch is no tap; SYS_DEDUP_MS: the system's tap / swipe this long after the
 *  gesture ended still belongs to it */
export const TAP_SLOP = .05, SWIPE_X = .16, SWIPE_RATIO = 1.2, TAP_MAX_MS = 800, SYS_DEDUP_MS = 400;
/** a gesture whose end never came is over after DRAG_IDLE_MS */
export const DRAG_IDLE_MS = 1500;

/** a recogniser: on (a finger is down), x0 y0 t0 (where / when it went down), y1 (the anchor of the next row), mode ('' undecided,
 *  'list' a list row by row, 'h' sideways, 'none' a vertical move over nothing), any (it moved a list), done ('' or 'tap', 'swipe',
 *  'hold': what this gesture did), end (ms it ended), last (ms of its last event) */
export function newTouch() {
  return { on: false, x0: 0, y0: 0, t0: 0, y1: 0, mode: '', any: false, done: '', end: -1e9, last: 0 };
}
/** the trainer / power meter screens show their lists (FlowDelegate.tList / pList) */
const tList = F => ['scan', 'off'].includes(shown(F.link));
const pList = (F, now) => !spwOn(F, now) && ['scan', 'off'].includes(shown(F.pm)) && F.pm.list.length > 0;
/** the screens a dragged finger scrolls (FlowDelegate.scrollable) */
export const scrollable = (F, now) => !F.flash && ([SCR.PICK, SCR.MENU, SCR.HOME, SCR.MORE, SCR.SMODE, SCR.RPICK, SCR.END, SCR.SAVEQ, SCR.SUM, SCR.PAUSE, SCR.TPICK, SCR.HIST, SCR.TODAY, SCR.AREAS, SCR.SUPP].includes(F.scr)
  || F.scr === SCR.TSCAN && tList(F) || F.scr === SCR.PSCAN && pList(F, now));
/** what a vertical drag does: 'list' on a list, else 'none' (1.14.0: no wheel over kg / reps or the trainer's target) */
export const dragModeAt = (F, now) => scrollable(F, now) ? 'list' : 'none';
/** the row drawn nearest to v (within 0.09 S): [offset, y] or null (the rows as the screen drew them, js/watchscreens.js LAY.rows) */
export const rowAt = (rows, v) => { let b = null; for (const r of rows) if (Math.abs(r[1] - v) < .09 && (!b || Math.abs(r[1] - v) < Math.abs(b[1] - v))) b = r; return b; };
const MENUS = [SCR.MENU, SCR.END, SCR.SAVEQ, SCR.PAUSE, SCR.SUPP], PICKS = [SCR.PICK, SCR.MORE, SCR.SMODE, SCR.RPICK, SCR.TSCAN, SCR.TPICK, SCR.PSCAN, SCR.HIST, SCR.TODAY, SCR.AREAS];
/** the list row (its index) a finger at v is on, -1 none: the start menu, the menus, the pick lists, TODAY (the rows as drawn) */
export function rowHit(F, u, v, L, now) {
  const s = F.scr;
  if (F.flash || s === SCR.TSCAN && !tList(F) || s === SCR.PSCAN && !pList(F, now)) return -1;
  if (s !== SCR.HOME && !MENUS.includes(s) && !PICKS.includes(s)) return -1;
  const r = rowAt(L.rows, v), n = listItems(F).length, i = r ? F.sel + r[0] : -1;
  return i >= 0 && i < n ? i : -1;
}
/** 1.14.0: the watt page's button under a finger at (u, v): its quadrant (0 top left -5, 1 top right +5, 2 bottom left -1, 3 bottom
 *  right +1), -1 in the centre disc (WQ_R: the watts and the target, no area) or off the round screen (FlowDelegate.mc wattQ) */
export function wattQ(u, v) {
  const d = (u - .5) * (u - .5) + (v - .5) * (v - .5);
  if (d < WQ_R * WQ_R || d > .25) return -1;
  return (v >= .5 ? 2 : 0) + (u >= .5 ? 1 : 0);
}
/** 1.15.0: the support page's button under a finger at (u, v): 0 one mode down (the left third), 1 one up (the right third), -1 between
 *  them or below the buttons' band (FlowDelegate.mc suppQ) */
export function suppQ(u, v) { return v < .18 || v > .62 ? -1 : u < .36 ? 0 : u > .64 ? 1 : -1; }
/** a tap at (u, v): the flow's event (the tap table; FlowDelegate.mc Touch.tapAt). Recording: only controls take a tap (the trainer's
 *  - / + / target and SKIP, the banner / popup on a data page), a sleeve or rain on another page does nothing */
export function tapAt(F, u, v, ms, io) {
  const s = F.scr, L = io.lay, send = io.send, row = i => send('item', [i, ms]); // 1.14.0: at once ([i, ms]: the pause screen's guard)
  if (F.flash) return send('tap');
  if (s === SCR.SET) { if (v > .72 && Math.abs(u - .5) < .24) return send('done'); if (v > .36 && v < .72) return send('focus', u < .51 ? 0 : 1); return; }
  if (s === SCR.READY && F.sp !== 'other' && L.route > 0 && Math.abs(v - L.route) < .04) return send('down'); // the route line
  if (s === SCR.TREC) {
    if (F.tr && tPage(F) === 'skip') { if (L.kw > 0 && v > L.k0 - .02 && v < L.k1 + .02 && Math.abs(u - .5) < L.kw + .02) send('item', 3); return; }
    if (F.tr && tPage(F) === 'watts') { const q = wattQ(u, v); if (q >= 0) send('item', WQ_ITEM + q); } // 1.14.0: the four quarters
    if (F.tr && tPage(F) === 'supp') { const q = suppQ(u, v); if (q >= 0) send('item', SUP_ITEM + q); } // 1.15.0: - / +
    return; // 1.13.6: another page (1.14.0: the target page too): no control, nothing
  }
  if (s === SCR.THR || s === SCR.TSCAN && !tList(F) || s === SCR.PSCAN && !pList(F, io.now)) return send('tap');
  if (s === SCR.TSUM) { const n = tsPages(F).length; return send(F.sel % n === n - 1 && v > .78 ? 'done' : 'tap'); } // the last page's DONE: done, else the next page
  if (s === SCR.HOME || MENUS.includes(s) || PICKS.includes(s)) { const i = rowHit(F, u, v, L, io.now); if (i >= 0) row(i); return; }
  if (s === SCR.PAIR) { if (v > .4 && v < .6 && u > .13 && u < .87) return send('focus', Math.min(5, Math.max(0, Math.floor((u - .146) / .118)))); return send('tap'); }
  send('tap'); // REC: closes the banner / popup (else nothing); READY / REST / SUM / RSUM / HDET: like START
}
/** finger down at (u, v) (the preview's pointerdown) */
export function tDown(T, F, u, v, ms) { Object.assign(T, { on: true, x0: u, y0: v, t0: ms, y1: v, mode: '', any: false, done: '', last: ms }); }
/** the finger at (u, v) (pointermove; also the start of up): a list moves row by row ('scroll'), nothing follows the finger */
export function tMove(T, F, u, v, ms, io) {
  if (!T.on) return;
  T.last = ms;
  const ax = Math.abs(u - T.x0), ay = Math.abs(v - T.y0);
  if (!T.mode) {
    if (Math.max(ax, ay) < TAP_SLOP) return;
    T.mode = ay > ax ? dragModeAt(F, io.now) : 'h';
    if (T.mode !== 'list') return;
  }
  if (T.mode === 'list') { const step = dragRow(F.scr), n = Math.trunc((T.y1 - v) / step); if (n !== 0) { T.y1 -= n * step; T.any = true; io.send('scroll', n); } }
}
/** the finger lifted at (u, v) (pointerup) */
export function tUp(T, F, u, v, ms, io) {
  if (!T.on) return;
  tMove(T, F, u, v, ms, io); // the last sample always goes
  T.on = false; T.end = ms;
  const dx = u - T.x0, dy = v - T.y0, ax = Math.abs(dx), ay = Math.abs(dy);
  if (T.done) return; // the system's tap / swipe for this gesture came first
  if (ax >= SWIPE_X && ax >= SWIPE_RATIO * ay) { T.done = 'swipe'; io.send(dx < 0 ? 'swipeLeft' : 'swipeRight'); return; }
  if (!T.any && (T.mode === 'none' || T.mode === '') && ay >= SWIPE_X && ay >= SWIPE_RATIO * ax) { T.done = 'swipe'; io.send(dy < 0 ? 'swipeUp' : 'swipeDown'); return; }
  if (T.mode) return;
  if (ms - T.t0 > TAP_MAX_MS) { T.done = 'hold'; return; } // a long touch is no tap
  T.done = 'tap';
  tapAt(F, T.x0, T.y0, ms, io);
}
/** this gesture (still down, or ended SYS_DEDUP_MS ago or less) already did something: the system's tap / swipe for it is dropped */
const near = (T, ms) => T.on && ms - T.last < DRAG_IDLE_MS || ms - T.end < SYS_DEDUP_MS;
const busy = (T, ms) => near(T, ms) && (!!T.done || T.any);
/** the system's tap (onTap) */
export function sysTap(T, F, u, v, ms, io) {
  if (busy(T, ms)) return;
  if (near(T, ms)) T.done = 'tap';
  tapAt(F, u, v, ms, io);
}
/** the system's swipe (onSwipe, onNextPage / onPreviousPage, onBack without the BACK key = a swipe right): dir 'swipeLeft' ... */
export function sysSwipe(T, F, dir, ms, io) {
  if (busy(T, ms)) return;
  if (near(T, ms)) T.done = 'swipe';
  io.send(dir);
}
