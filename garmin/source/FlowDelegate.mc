// RIDEFRAME Strength: buttons and touch -> Flow events. The same mapping as js/watchsim.js (holdable, tapAt, touch):
//   START = select (1.13.2: on the rest = pause, a tap skips it); on a set: weight -> reps -> set logged; START held = weight <-> reps (23.11.)
//   UP, DOWN = scroll / change value (held: 10 kg or 5 reps, repeating)
//   BACK = back (23.11.: on a set or the rest: the exercise list; on the list with sets: Keep / Finish / Discard)
//   BACK held = menu (not while recording)        swipe left = menu, swipe right = back (1.13.6: recording: pages; start screen: nothing)
//   1.13.6: every touch goes through class Touch below (= js/watchtouch.js, function by function): one recogniser for every screen, see
//   there and garmin/README.md "Touch (1.13.6)"; the older notes below say what the gestures do
//   tap = the thing under the finger (a list row, a value, DONE (logs at once), a digit); 27.11.6: a finger dragged over a list moves it
//   by its pixels (Flow E_DRAG), the lift lets it coast and snap onto a row (E_DRAG_END, the app's timer E_ANIM); a tapped row / button
//   flashes PRESS_MS (E_PRESS), a row's action runs after the flash (taps in between are dropped: the screen may change)
//   23.11.7: a finger dragged up / down over kg / reps (the trainer's target) turns it like a wheel, one step per WHEEL_STEP, up = more;
//   a drag is never also a tap or a swipe
//   recording: UP / DOWN = page, START = pause (the pause list), BACK = lap (first it closes the fuel banner / segment popup); BACK held
//   = nothing; swipe up / down = page
//   ready (run / ride): UP / DOWN or a tap on the route line = the Route choice (RPICK)
//   1.13.2: pause screen (every mode): a list in menu style, Resume (selected) / Save / Discard; UP / DOWN move, START or a tap does the
//   row, BACK = Resume; Discard asks once: Keep (selected) / Discard, BACK = Keep. Taps within CONF_MS of it opening / changing are dropped
//   indoor trainer ride (28.11., 27.11.3): UP / DOWN = the previous / next page (wrapping, like Garmin's activity pages), UP / DOWN held =
//   + / - one step (repeating every 350 ms), on the target page a tap on the left / right third = - / +, on the target = the step 5 / 10 / 25,
//   a tap on another page = nothing (1.13.6), START = pause (the pause list), BACK = nothing (no laps), swipe up / down = page
//   1.13.2 (KeyPad): a key with no hold meaning on the screen acts when it goes down (keyNow: START everywhere but the set screen, BACK on
//   the recording, the trainer's ride and the pause screen); the others on the release, a hold only by a timer that came on time
//   1.12.: TODAY: a tap on START / a suggestion's row = that one (E_ITEM), elsewhere like START; the power meter step: its list like the
//   trainer's (rows, drag), one meter's state like START; the ride's fuel banner: a tap closes it (E_TAP)
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.Timer;
import Toybox.WatchUi;

// 27.11.6: the touch diagnostics line under the menu (23.11., gTouch / touchNote) is gone: it redrew on every touch event (touch-concept.md)
// 23.11.7: the wheel on screen (Draw.wheelOn / wheelNb; js/watchsim.js wheelUi): the column turned (-1 none; the trainer's target 0),
// on which screen, and when the finger lifted (System.getTimer(); 0 while it is down); the neighbours go WHEEL_SHOW_MS after the lift
// (27.11.6: the app's timer redraws then, RideframeApp.onTick; no timer of its own)
var gWheel as Number = -1;
var gWheelScr as Number = -1;
var gWheelEnd as Number = 0;
// a number's size as a Float (one helper for Number and Float; the coordinates come as Number)
function absF(x) as Float { return x < 0 ? -x.toFloat() : x.toFloat(); }
// 23.11.8: the row Draw drew nearest to v (within 0.09 of the screen), from gRows ([offset, y / S]); null when none (js/watchtouch.js rowAt)
function rowAt(v as Float) as Array? {
    var b = null, bd = 0.09;
    for (var i = 0; i < gRows.size(); i++) { var r = gRows[i] as Array, d = absF((r[1] as Float) - v); if (d < bd) { b = r; bd = d; } }
    return b;
}

// 1.13.2 (js/watchflow.js K_UP ... keyUp, the same numbers; the owner on the fenix 8: a short START came out as "START held" and was lost:
// the app acted on the release, the hold timer had marked the key held, and the slow watch handled the release after the timer). The keys
// by index; what a short press and a hold send
const K_UP = 0;
const K_DOWN = 1;
const K_START = 2;
const K_BACK = 3;
const KEY_HOLD = [500, 500, 700, 700];
const KEY_REP = 350;      // UP / DOWN held: the next step
const KEY_LATE = 150;     // a hold timer more late than this is not trusted (a release may be queued behind it): it checks again
const KEY_RECHECK = 50;   // ... this much later (Connect IQ's shortest timer)
const KEY_EV = [E_UP, E_DOWN, E_START, E_BACK];
const KEY_HELD = [E_UP_HOLD, E_DOWN_HOLD, E_START_HOLD, E_MENU];
// js keyNow(scr, k): the key acts when it goes down on screen scr (it has no hold meaning there)
function keyNow(scr as Number, k as Number) as Boolean {
    if (k == K_START) { return scr != S_SET; }
    return k == K_BACK && (scr == S_REC || scr == S_TREC || scr == S_PAUSE);
}
// js newKeys / keyDown / keyTimer / keyUp: the key down (-1 none), since when (ms), held (its hold event went), sent (it acted on the
// press), due (the hold timer's next check, 0 none). Every press is delivered exactly once: on the press, as a hold, or on the release
class KeyPad {
    var k as Number = -1;
    var at as Number = 0;
    var held as Boolean = false;
    var sent as Boolean = false;
    var due as Number = 0;
    function initialize() {}
    // key kk went down at ms; now = it acts now (keyNow). The event to send now, or -1; due: arm the timer for then
    function down(kk as Number, ms as Number, now as Boolean) as Number {
        if (k == kk) { return -1; } // the same key again before its release: once
        k = kk; at = ms; held = false; sent = now; due = now ? 0 : ms + (KEY_HOLD[kk] as Number);
        return now ? (KEY_EV[kk] as Number) : -1;
    }
    // the hold timer ran at ms: the hold event, or -1 (early, or late: checked again at due)
    function timer(ms as Number) as Number {
        if (k < 0 || due == 0) { return -1; }
        if (ms - at < (KEY_HOLD[k] as Number)) { due = at + (KEY_HOLD[k] as Number); return -1; } // early: armed again for the hold
        if (ms - due > KEY_LATE) { due = ms + KEY_RECHECK; return -1; }                          // late: a release may be queued behind it
        held = true; due = k == K_UP || k == K_DOWN ? ms + KEY_REP : 0;
        return KEY_HELD[k] as Number;
    }
    // key kk came up: the short press, or -1 (it acted on the press, or was held, or is not the key down)
    function up(kk as Number) as Number {
        if (kk != k) { return -1; }
        var quick = !sent && !held;
        k = -1; due = 0;
        return quick ? (KEY_EV[kk] as Number) : -1;
    }
}
// the Connect IQ key as a KeyPad index, -1 for the keys the app leaves to the system (LIGHT)
function keyIdx(key) as Number {
    if (key == WatchUi.KEY_UP) { return K_UP; }
    if (key == WatchUi.KEY_DOWN) { return K_DOWN; }
    if (key == WatchUi.KEY_ENTER) { return K_START; }
    if (key == WatchUi.KEY_ESC) { return K_BACK; }
    return -1;
}

// ---- 1.13.6 (js/watchtouch.js; the owner on the fenix 8 with 1.13.5: "switching between the menus [the data pages while riding] by touch
// basically does not work"): one recogniser for every screen. A gesture = finger down (onDrag START) .. up (STOP); coordinates in screen
// fractions. Down lights the row under the finger (E_TOUCH); past TAP_SLOP the gesture is decided once (up / down over a list: the list,
// over kg / reps or the trainer's target: the wheel, sideways: a swipe candidate); up: SWIPE_X sideways (at least SWIPE_RATIO x the
// vertical travel) = a swipe left / right from anywhere, also after a list moved a little; SWIPE_X up / down over nothing = a page swipe;
// a list dragged in smooth mode coasts / snaps; never past TAP_SLOP and shorter than TAP_MAX_MS = a tap where it went down. The system's
// own onTap / onSwipe / onBack (a swipe right) for the same gesture count only when the gesture has done nothing yet: one action each.
const TAP_SLOP = 0.05;
const SWIPE_X = 0.16;
const SWIPE_RATIO = 1.2;
const TAP_MAX_MS = 800;
const SYS_DEDUP_MS = 400;
// js T.mode: '' undecided, 'px', 'list', 'wheel', 'h', 'none'
const TM_NEW = 0;
const TM_PX = 1;
const TM_LIST = 2;
const TM_WHEEL = 3;
const TM_H = 4;
const TM_NODRAG = 5;
// js T.done: '', 'tap', 'swipe', 'hold'
const TD_NO = 0;
const TD_TAP = 1;
const TD_SWIPE = 2;
const TD_HOLD = 3;

class Touch {
    var flow as Flow;
    var app;
    var on as Boolean = false;
    var x0 as Float = 0.0;
    var y0 as Float = 0.0;
    var t0 as Number = 0;
    var y1 as Float = 0.0;
    var mode as Number = TM_NEW;
    var col as Number = 0;
    var any as Boolean = false;
    var acc as Float = 0.0;
    var sent as Number = 0;
    var done as Number = TD_NO;
    var caught as Boolean = false;
    var lit as Boolean = false;
    var end as Number = -1000000;
    var last as Number = 0;

    function initialize(f as Flow, a) { flow = f; app = a; }
    // js tList / pList: the trainer / power meter screens show their lists
    function tList() as Boolean { var v = flow.link.shown(); return v == TL_SCAN || v == TL_OFF; }
    function pList() as Boolean { var v = flow.pm.shown(); return !flow.spwOn(Time.now().value()) && (v == TL_SCAN || v == TL_OFF) && flow.pm.list.size() > 0; }
    // js scrollable(F, now): the screens a dragged finger scrolls
    function scrollable() as Boolean {
        var s = flow.scr;
        return flow.flash == null && (s == S_PICK || s == S_MENU || s == S_HOME || s == S_MORE || s == S_SMODE || s == S_RPICK || s == S_END || s == S_SAVEQ || s == S_SUM
            || s == S_PAUSE || s == S_TPICK || s == S_HIST || (s == S_TSCAN && tList()) || (s == S_PSCAN && pList()));
    }
    // js dragModeAt(F, u, v, L, now): TM_WHEEL (col: the column) over the set screen's numbers or the trainer's target as drawn, TM_LIST, TM_NODRAG
    function dragModeAt(u as Float, v as Float) as Number {
        var s = flow.scr;
        col = 0;
        if (flow.flash != null) { return TM_NODRAG; }
        if (s == S_SET && v > 0.36 && v < 0.72) { col = flow.isTime(flow.curEx()) || u >= 0.51 ? 1 : 0; return TM_WHEEL; }
        if (s == S_TREC && flow.tr != null) { if (flow.tPage().equals("target") && v > gT0 && v < gT1) { return TM_WHEEL; } }
        return scrollable() ? TM_LIST : TM_NODRAG;
    }
    function isMenu(s as Number) as Boolean { return s == S_MENU || s == S_END || s == S_SAVEQ || s == S_PAUSE; }
    function isPick(s as Number) as Boolean { return s == S_PICK || s == S_MORE || s == S_SMODE || s == S_RPICK || s == S_TSCAN || s == S_TPICK || s == S_PSCAN || s == S_HIST; }
    // js rowHit(F, u, v, L, now): the list row a finger at v is on (as drawn, gRows), -1 none
    function rowHit(v as Float) as Number {
        var s = flow.scr;
        if (flow.flash != null || (s == S_TSCAN && !tList()) || (s == S_PSCAN && !pList())) { return -1; }
        if (s != S_HOME && s != S_TODAY && !isMenu(s) && !isPick(s)) { return -1; }
        var r = rowAt(v), n = s == S_TODAY ? flow.todayList().size() : flow.listItems().size(), i = r == null ? -1 : flow.sel + (r[0] as Number);
        return i >= 0 && i < n ? i : -1;
    }
    // js tapAt(F, u, v, ms, io): the tap table. Recording: only controls take a tap
    function tapAt(u as Float, v as Float, ms as Number) as Void {
        var s = flow.scr;
        if (flow.flash != null) { app.input(E_TAP, null); return; }
        if (flow.prWait()) { app.input(E_ANIM, ms); if (flow.scr != s || flow.prWait()) { return; } } // a row still waiting for its flash: it first
        if (s == S_SET) {
            if (v > 0.72 && absF(u - 0.5) < 0.24) { app.input(E_PRESS, [PK_DONE, -1, E_DONE, null, ms, true]); }
            else if (v > 0.36 && v < 0.72) { app.input(E_FOCUS, u < 0.51 ? 0 : 1); }
            return;
        }
        if (s == S_READY && !flow.sp.equals("other") && gRouteY > 0 && absF(v - gRouteY) < 0.04) { app.input(E_DOWN, null); return; } // the route line as drawn
        if (s == S_TREC) {
            if (flow.tr == null) { return; }
            if (flow.tPage().equals("skip")) { // the SKIP pill as drawn (gK0 .. gK1, half width gKw) skips at once; elsewhere nothing
                if (gKw > 0 && v > gK0 - 0.02 && v < gK1 + 0.02 && absF(u - 0.5) < gKw + 0.02) { app.input(E_PRESS, [PK_SKIP, -1, E_ITEM, 3, ms, false]); }
                return;
            }
            if (!flow.tPage().equals("target")) { return; } // 1.13.6: another page: no control, nothing
            if (v > gT0 && v < gT1) { var z = u < 0.31 ? 0 : (u > 0.69 ? 1 : 2); app.input(E_PRESS, [z == 0 ? PK_MINUS : (z == 1 ? PK_PLUS : PK_TGT), -1, E_ITEM, z, ms, false]); }
            return;
        }
        if (s == S_THR || (s == S_TSCAN && !tList()) || (s == S_PSCAN && !pList())) { app.input(E_TAP, null); return; }
        if (s == S_TODAY) { var it = rowHit(v); if (it >= 0) { app.input(E_PRESS, [PK_ROW, it, E_ITEM, it, ms, true]); } else { app.input(E_TAP, null); } return; }
        if (s == S_TSUM) { var n = flow.tsPages().size(); app.input(flow.sel % n == n - 1 && v > 0.78 ? E_DONE : E_TAP, null); return; } // the last page's DONE
        if (s == S_HOME || isMenu(s) || isPick(s)) { var i = rowHit(v); if (i >= 0) { app.input(E_PRESS, [PK_ROW, i, E_ITEM, i, ms, true]); } return; }
        if (s == S_PAIR) {
            if (v > 0.4 && v < 0.6 && u > 0.13 && u < 0.87) { var d = ((u - 0.146) / 0.118).toNumber(); app.input(E_FOCUS, d < 0 ? 0 : (d > 5 ? 5 : d)); }
            else { app.input(E_TAP, null); }
            return;
        }
        app.input(E_TAP, null); // REC: closes the banner / popup (else nothing); READY / REST / SUM / RSUM / HDET: like START
    }
    // js tDown: finger down at (u, v)
    function down(u as Float, v as Float, ms as Number) as Void {
        on = true; x0 = u; y0 = v; t0 = ms; y1 = v; mode = TM_NEW; col = 0; any = false; acc = 0.0; done = TD_NO; caught = false; lit = false; last = ms;
        if ((flow.lmode == 2 || flow.lmode == 3) && !flow.lbtn) { caught = true; app.input(E_TOUCH, -1); return; } // a coasting list: caught
        var i = rowHit(v);
        if (i >= 0 && !flow.prWait()) { lit = true; app.input(E_TOUCH, i); }
    }
    // js tMove: the finger at (u, v); pend: a frame asked for is not drawn yet (RideframeApp.pending: samples merge)
    function move(u as Float, v as Float, ms as Number, pend as Boolean) as Void {
        if (!on) { return; }
        last = ms;
        var ax = absF(u - x0), ay = absF(v - y0);
        if (mode == TM_NEW) {
            if ((ax > ay ? ax : ay) < TAP_SLOP) { return; }
            if (lit) { lit = false; app.input(E_TOUCH, -1); }
            if (flow.prWait()) { app.input(E_ANIM, ms + PRESS_MS); } // a tapped row's action first
            var m = ay > ax ? dragModeAt(x0, y0) : TM_H;
            mode = m == TM_LIST && flow.pxList() ? TM_PX : m;
            if (mode == TM_WHEEL) { gWheel = col; gWheelScr = flow.scr; gWheelEnd = 0; }
            if (mode == TM_NODRAG || mode == TM_H) { return; }
        }
        if (mode == TM_PX) {
            acc += y1 - v; y1 = v;
            if (acc != 0.0 && !(pend && ms - sent < flow.frameMs)) { var dd = acc; acc = 0.0; any = true; sent = ms; app.input(E_DRAG, [dd, ms]); }
            return;
        }
        if (mode == TM_LIST || mode == TM_WHEEL) { // the anchor moves by whole steps (nothing lost)
            var step = mode == TM_WHEEL ? WHEEL_STEP : flow.dragRow(), n = ((y1 - v) / step).toNumber();
            if (n != 0) {
                y1 = y1 - n * step; any = true; sent = ms;
                if (mode == TM_WHEEL) { app.input(E_WHEEL, [col, n]); } else { app.input(E_SCROLL, n); }
            }
        }
    }
    // js tUp: the finger lifted at (u, v)
    function up(u as Float, v as Float, ms as Number) as Void {
        if (!on) { return; }
        move(u, v, ms, false); // the last sample always goes
        on = false; end = ms;
        var dx = u - x0, dy = v - y0, ax = absF(dx), ay = absF(dy);
        if (mode == TM_PX) { app.input(E_DRAG_END, ms); }
        if (lit) { lit = false; if (done != TD_NO || mode != TM_NEW || ms - t0 > TAP_MAX_MS) { app.input(E_TOUCH, -1); } }
        if (done != TD_NO) { return; } // the system's tap / swipe for this gesture came first
        if (ax >= SWIPE_X && ax >= SWIPE_RATIO * ay) { done = TD_SWIPE; app.input(dx < 0 ? E_SWIPE_LEFT : E_SWIPE_RIGHT, null); return; }
        if (!any && (mode == TM_NODRAG || mode == TM_NEW) && ay >= SWIPE_X && ay >= SWIPE_RATIO * ax) { done = TD_SWIPE; app.input(dy < 0 ? E_SWIPE_UP : E_SWIPE_DOWN, null); return; }
        if (mode != TM_NEW) { return; }
        if (ms - t0 > TAP_MAX_MS) { done = TD_HOLD; return; } // a long touch is no tap
        done = TD_TAP;
        if (!caught) { tapAt(x0, y0, ms); }
    }
    // js near / busy: this gesture (down, or ended SYS_DEDUP_MS ago or less) already did something: the system's tap / swipe is dropped
    function near(ms as Number) as Boolean { return (on && ms - last < DRAG_IDLE_MS) || ms - end < SYS_DEDUP_MS; }
    function busy(ms as Number) as Boolean { return near(ms) && (done != TD_NO || any || caught); }
    // js sysTap: the system's onTap
    function sysTap(u as Float, v as Float, ms as Number) as Void {
        if (busy(ms)) { return; }
        if (near(ms)) { done = TD_TAP; lit = false; }
        tapAt(u, v, ms);
    }
    // js sysSwipe: the system's onSwipe, or onBack without the BACK key (a swipe right); ev = E_SWIPE_*
    function sysSwipe(ev as Number, ms as Number) as Void {
        if (busy(ms)) {
            if (on && mode == TM_PX && flow.lmode == 1) { on = false; end = ms; app.input(E_DRAG_END, ms); } // its STOP did not come: the swipe ends it
            return;
        }
        if (near(ms)) { done = TD_SWIPE; if (lit) { lit = false; app.input(E_TOUCH, -1); } }
        app.input(ev, null);
    }
}

class FlowDelegate extends WatchUi.BehaviorDelegate {
    var flow as Flow;
    var app;
    var pad as KeyPad = new KeyPad(); // 1.13.2: the keys (press / hold / release)
    var holdTimer = null;
    var touch as Touch;              // 1.13.6: every touch
    var escAt as Number = -100000;   // the BACK key's last press / release (its onBack, if the system still sends one, is the same back)
    var keyAt as Number = -100000;   // 28.11.: the last release of a key this delegate handles (a menu behaviour that comes with it is the key's)
    var scrS as Float = 260.0;       // 27.11.6: the screen size, once (no getDeviceSettings per drag event)

    function initialize(f as Flow, a) {
        BehaviorDelegate.initialize();
        flow = f; app = a;
        scrS = System.getDeviceSettings().screenWidth.toFloat();
        touch = new Touch(f, a);
    }

    // ---- 1.13.4: the crash guard (RideframeApp.guard): every input entry point in one shallow try; an exception is noted, the input dropped ----
    function onKeyPressed(evt as WatchUi.KeyEvent) as Boolean { try { return keyDown(evt); } catch (ex) { app.guard("key", ex); } return true; }
    function onKeyHold() as Void { try { keyHold(); } catch (ex) { app.guard("hold", ex); } }
    function onKeyReleased(evt as WatchUi.KeyEvent) as Boolean { try { return keyUp(evt); } catch (ex) { app.guard("key", ex); } return true; }
    function onSwipe(evt as WatchUi.SwipeEvent) as Boolean { try { return swipe(evt); } catch (ex) { app.guard("swipe", ex); } return true; }
    function onDrag(evt as WatchUi.DragEvent) as Boolean { try { return drag(evt); } catch (ex) { app.guard("drag", ex); } return true; }
    function onTap(evt as WatchUi.ClickEvent) as Boolean { try { return tap(evt); } catch (ex) { app.guard("tap", ex); } return true; }

    // ---- buttons: pressed / released (1.13.2: KeyPad; a key acts on the press where it has no hold meaning) ----
    // VERIFY (Toybox.WatchUi.InputDelegate onKeyPressed / onKeyReleased): returning true here keeps the system from also
    // sending onSelect / onBack / onNextPage / onPreviousPage (onBack drops one within 1 s of the BACK key anyway: escAt); onKeyPressed
    // comes before its onKeyReleased (a release without its press is dropped: KeyPad.up)
    function keyDown(evt as WatchUi.KeyEvent) as Boolean {
        var k = keyIdx(evt.getKey());
        if (k < 0) { return false; } // LIGHT stays the system's
        var t = System.getTimer();
        if (k == K_BACK) { escAt = t; }
        keySend(pad.down(k, t, keyNow(flow.scr, k)));
        keyArm(t);
        return true;
    }
    // the hold timer (once, re-armed for the next check / repeat)
    function keyHold() as Void {
        var t = System.getTimer();
        keySend(pad.timer(t));
        keyArm(t);
    }
    function keyUp(evt as WatchUi.KeyEvent) as Boolean {
        var k = keyIdx(evt.getKey());
        if (k < 0) { return false; }
        var t = System.getTimer();
        keyAt = t;
        if (k == K_BACK) { escAt = t; }
        if (k != pad.k) { return true; }
        if (holdTimer != null) { holdTimer.stop(); }
        keySend(pad.up(k));
        return true;
    }
    // the timer for KeyPad.due (at least 50 ms: Connect IQ's shortest), or none
    function keyArm(t as Number) as Void {
        if (holdTimer == null) { holdTimer = new Timer.Timer(); }
        holdTimer.stop();
        if (pad.due == 0) { return; }
        var d = pad.due - t;
        holdTimer.start(method(:onKeyHold), d < 50 ? 50 : d, false);
    }
    // one key event to the flow (BACK through back(): the BACK key's back)
    function keySend(e as Number) as Void {
        if (e < 0) { return; }
        if (e == E_BACK) { back(); } else { app.input(e, null); }
    }
    function back() as Void { app.input(E_BACK, null); }
    // behaviours the keys above already cover (and that touch devices also send for swipes): swallowed
    // 23.11. (Freddy on the fenix 8: no touch anywhere): a BehaviorDelegate that returns true for a behaviour stops the matching
    // InputDelegate call (SDK BehaviorDelegate overview). A tap is the Select behaviour and swipes are next / previous page, so
    // returning true here ate every onTap / onSwipe. false lets them through; the keys are handled in onKeyPressed / onKeyReleased.
    // onBack stays true: false would let the system leave the app on BACK.
    function onSelect() as Boolean { return false; }
    // 1.13.6: the BACK behaviour that comes without the BACK key (escAt) is the touch screen's swipe right (on the fenix 8 it comes
    // instead of onSwipe(SWIPE_RIGHT)): a swipe, never a back. Until 1.13.5 it was E_BACK: a lap on a data page, the app left on the
    // start screen. The Touch recogniser drops it when the gesture already swiped (its own SWIPE_X), and the flow never leaves the app,
    // never laps and never stops for a swipe.
    function onBack() as Boolean {
        try { var t = System.getTimer(); if (t - escAt > 1000) { touch.sysSwipe(E_SWIPE_RIGHT, t); } } catch (ex) { app.guard("back", ex); }
        return true;
    }
    function onNextPage() as Boolean { return false; }
    function onPreviousPage() as Boolean { return false; }
    // 28.11.: on the fenix 8 the menu behaviour is UP held (VERIFY: whether it still comes when onKeyPressed took KEY_UP). UP held is + one
    // step on the ride, so a menu behaviour while one of our keys is down (or just released) belongs to that key and is dropped; a real
    // MENU key (other watches: not handled in onKeyPressed) still opens the menu. 1.13.6: also dropped while a finger is down (a touch hold)
    function onMenu() as Boolean {
        if (pad.k >= 0 || System.getTimer() - keyAt < 600 || touch.on) { return true; }
        app.input(E_MENU, null); return true;
    }

    // ---- touch: everything in Touch (js/watchtouch.js) ----
    function swipe(evt as WatchUi.SwipeEvent) as Boolean {
        var d = evt.getDirection(), e = -1;
        if (d == WatchUi.SWIPE_UP) { e = E_SWIPE_UP; }
        else if (d == WatchUi.SWIPE_DOWN) { e = E_SWIPE_DOWN; }
        else if (d == WatchUi.SWIPE_LEFT) { e = E_SWIPE_LEFT; }
        else if (d == WatchUi.SWIPE_RIGHT) { e = E_SWIPE_RIGHT; }
        if (e >= 0) { touch.sysSwipe(e, System.getTimer()); }
        return true;
    }
    // VERIFY (Toybox.WatchUi.InputDelegate.onDrag / DragEvent, API 3.3.0): DRAG_TYPE_START / CONTINUE / STOP with screen pixel coordinates;
    // whether START comes when the finger goes down (then the row lights at once) or only once it moves (then the tap flashes one frame).
    // A CONTINUE without its START starts the gesture there. true while the gesture moves a list / a wheel (the system's swipe for it is
    // dropped by Touch anyway)
    function drag(evt as WatchUi.DragEvent) as Boolean {
        var xy = evt.getCoordinates(), t = evt.getType(), S = scrS, ms = System.getTimer();
        var u = xy[0].toFloat() / S, v = xy[1].toFloat() / S;
        if (t == WatchUi.DRAG_TYPE_START || !touch.on) { touch.down(u, v, ms); if (t == WatchUi.DRAG_TYPE_START) { return false; } }
        if (t == WatchUi.DRAG_TYPE_STOP) {
            var wh = touch.mode == TM_WHEEL;
            touch.up(u, v, ms);
            if (wh) { gWheelEnd = ms; WatchUi.requestUpdate(); } // the neighbours stay WHEEL_SHOW_MS (RideframeApp.onTick redraws then)
        } else { touch.move(u, v, ms, app.pending); }
        var m = touch.mode;
        return m == TM_PX || m == TM_LIST || m == TM_WHEEL;
    }
    function tap(evt as WatchUi.ClickEvent) as Boolean {
        var xy = evt.getCoordinates(), S = scrS;
        touch.sysTap(xy[0].toFloat() / S, xy[1].toFloat() / S, System.getTimer());
        return true;
    }
}
