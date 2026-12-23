// RIDEFRAME Strength: buttons and touch -> Flow events on the screens FlowView draws (1.14.0: the lists are the firmware's own menus,
// Nav.mc; this delegate takes every other screen). The same mapping as js/watchsim.js (holdable, tapAt) and js/watchtouch.js:
//   START = select (1.13.2: on the rest = pause, a tap skips it); on a set: weight -> reps -> set logged; START held = weight <-> reps (23.11.)
//   UP, DOWN = change value (held: 10 kg or 5 reps, repeating); on a recording's / the trainer ride's / a summary's pages: the page before /
//   after (one page per press)
//   BACK = back (23.11.: on a set or the rest: the exercise list); BACK held = menu (not while recording)
//   1.14.0 (the owner on the fenix 8 with 1.13.6: touch "abgehackt"): no finger-following anywhere. The system's onTap acts at once (the
//   tap table tapAt: DONE, kg / reps, the route line, the trainer's controls, SKIP, the pairing digits, a fallback list's row); a swipe
//   (onSwipe, onNextPage / onPreviousPage, onBack without the BACK key = a swipe right) is ONE page change, deduplicated over PAGE_DEDUP_MS
//   (the fenix 8 sends onNextPage before onSwipe for the same swipe). Up / left = the next page, down / right = the one before; never a
//   lap, a pause or the app left by a swipe (Flow). onNextPage / onPreviousPage while a key is down or within KEY_PAGE_MS of a key's
//   release are that key's (taken in onKeyPressed) and dropped.
//   recording: START = pause (the pause list), BACK = lap (first it closes the fuel banner / segment popup); BACK held = nothing
//   ready (run / ride): UP / DOWN or a tap on the route line = the Route choice (RPICK)
//   indoor trainer ride: UP / DOWN = the previous / next page, UP / DOWN held = + / - one step, a tap on the controls of its page
//   1.13.2 (KeyPad): a key with no hold meaning on the screen acts when it goes down (keyNow: START everywhere but the set screen, BACK on
//   the recording, the trainer's ride and the pause screen); the others on the release, a hold only by a timer that came on time
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.Timer;
import Toybox.WatchUi;

// a number's size as a Float (one helper for Number and Float; the coordinates come as Number)
function absF(x) as Float { return x < 0 ? -x.toFloat() : x.toFloat(); }
// 1.14.0 (js wattQ): the watt page's button under a finger at (u, v): its quadrant (0 top left -5, 1 top right +5, 2 bottom left -1,
// 3 bottom right +1), -1 in the centre disc (Draw WQ_R: the watts and the target, no area) or off the round screen
function wattQ(u as Float, v as Float) as Number {
    var d = (u - 0.5) * (u - 0.5) + (v - 0.5) * (v - 0.5);
    if (d < WQ_R * WQ_R || d > 0.25) { return -1; }
    return (v >= 0.5 ? 2 : 0) + (u >= 0.5 ? 1 : 0);
}
// 1.15.0 (js suppQ): the support page's button under a finger: 0 the left one (-), 1 the right one (+), -1 none (the mode between them, the battery)
function suppQ(u as Float, v as Float) as Number { return v < 0.18 || v > 0.62 ? -1 : (u < 0.36 ? 0 : (u > 0.64 ? 1 : -1)); }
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

// 1.14.0: one swipe = one page change: the same swipe's second report (onNextPage, then onSwipe) within this many ms is dropped;
// onNextPage / onPreviousPage this soon after a key's release belong to that key
const PAGE_DEDUP_MS = 300;
const KEY_PAGE_MS = 600;

class FlowDelegate extends WatchUi.BehaviorDelegate {
    var flow as Flow;
    var app;
    var pad as KeyPad = new KeyPad(); // 1.13.2: the keys (press / hold / release)
    var holdTimer = null;
    var escAt as Number = -100000;   // the BACK key's last press / release (its onBack, if the system still sends one, is the same back)
    var keyAt as Number = -100000;   // 28.11.: the last release of a key this delegate handles (a behaviour that comes with it is the key's)
    var pageAt as Number = -100000;  // 1.14.0: the last page change by a swipe, and which (E_SWIPE_*)
    var pageEv as Number = -1;
    var scrS as Float = 260.0;       // the screen size, once

    function initialize(f as Flow, a) {
        BehaviorDelegate.initialize();
        flow = f; app = a;
        scrS = System.getDeviceSettings().screenWidth.toFloat();
    }

    // ---- 1.13.4: the crash guard (RideframeApp.guard): every input entry point in one shallow try; an exception is noted, the input dropped ----
    function onKeyPressed(evt as WatchUi.KeyEvent) as Boolean { try { return keyDown(evt); } catch (ex) { app.guard("key", ex); } return true; }
    function onKeyHold() as Void { try { keyHold(); } catch (ex) { app.guard("hold", ex); } }
    function onKeyReleased(evt as WatchUi.KeyEvent) as Boolean { try { return keyUp(evt); } catch (ex) { app.guard("key", ex); } return true; }
    function onSwipe(evt as WatchUi.SwipeEvent) as Boolean { try { return swipe(evt); } catch (ex) { app.guard("swipe", ex); } return true; }
    function onTap(evt as WatchUi.ClickEvent) as Boolean { try { return tap(evt); } catch (ex) { app.guard("tap", ex); } return true; }

    // ---- buttons: pressed / released (1.13.2: KeyPad; a key acts on the press where it has no hold meaning) ----
    // VERIFY (Toybox.WatchUi.InputDelegate onKeyPressed / onKeyReleased): returning true here keeps the system from also
    // sending onSelect / onBack / onNextPage / onPreviousPage (onBack drops one within 1 s of the BACK key anyway: escAt, and
    // onNextPage / onPreviousPage one within KEY_PAGE_MS: keyAt); onKeyPressed comes before its onKeyReleased (a release without its
    // press is dropped: KeyPad.up)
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
    // 23.11. (Freddy on the fenix 8: no touch anywhere): a BehaviorDelegate that returns true for a behaviour stops the matching
    // InputDelegate call (SDK BehaviorDelegate overview). A tap is the Select behaviour: false lets onTap through.
    function onSelect() as Boolean { return false; }
    // 1.13.6: the BACK behaviour that comes without the BACK key (escAt) is the touch screen's swipe right (on the fenix 8 it comes
    // instead of onSwipe(SWIPE_RIGHT)): a page swipe, never a back (Flow never laps, stops or leaves the app for a swipe)
    function onBack() as Boolean {
        try { var t = System.getTimer(); if (t - escAt > 1000) { page(E_SWIPE_RIGHT, t); } } catch (ex) { app.guard("back", ex); }
        return true;
    }
    // 1.14.0: the Next / Previous Page behaviours (BehaviorDelegate.html: KEY_DOWN or SWIPE_UP / KEY_UP or SWIPE_DOWN). The keys are taken
    // in onKeyPressed, so one that comes with a key down or just released is that key's and dropped; else it is a swipe: one page.
    // true: handled, the system's onSwipe for it should not follow (if it does: PAGE_DEDUP_MS)
    function onNextPage() as Boolean {
        try { var t = System.getTimer(); if (pad.k < 0 && t - keyAt >= KEY_PAGE_MS) { page(E_SWIPE_UP, t); } } catch (ex) { app.guard("page", ex); }
        return true;
    }
    function onPreviousPage() as Boolean {
        try { var t = System.getTimer(); if (pad.k < 0 && t - keyAt >= KEY_PAGE_MS) { page(E_SWIPE_DOWN, t); } } catch (ex) { app.guard("page", ex); }
        return true;
    }
    // 28.11.: on the fenix 8 the menu behaviour is UP held (VERIFY: whether it still comes when onKeyPressed took KEY_UP). UP held is + one
    // step on the ride, so a menu behaviour while one of our keys is down (or just released) belongs to that key and is dropped; a real
    // MENU key (other watches: not handled in onKeyPressed) still opens the menu
    function onMenu() as Boolean {
        if (pad.k >= 0 || System.getTimer() - keyAt < 600) { return true; }
        app.input(E_MENU, null); return true;
    }
    // one swipe, one page change: the same swipe reported twice (onNextPage, then onSwipe) within PAGE_DEDUP_MS goes once
    function page(ev as Number, t as Number) as Void {
        if (ev == pageEv && t - pageAt < PAGE_DEDUP_MS) { return; }
        pageEv = ev; pageAt = t;
        app.input(ev, null);
    }
    function swipe(evt as WatchUi.SwipeEvent) as Boolean {
        var d = evt.getDirection(), e = -1;
        if (d == WatchUi.SWIPE_UP) { e = E_SWIPE_UP; }
        else if (d == WatchUi.SWIPE_DOWN) { e = E_SWIPE_DOWN; }
        else if (d == WatchUi.SWIPE_LEFT) { e = E_SWIPE_LEFT; }
        else if (d == WatchUi.SWIPE_RIGHT) { e = E_SWIPE_RIGHT; }
        if (e >= 0) { page(e, System.getTimer()); }
        return true;
    }
    function tap(evt as WatchUi.ClickEvent) as Boolean {
        var xy = evt.getCoordinates(), S = scrS;
        tapAt(xy[0].toFloat() / S, xy[1].toFloat() / S, System.getTimer());
        return true;
    }
    function tList() as Boolean { var v = flow.link.shown(); return v == TL_SCAN || v == TL_OFF; }
    function pList() as Boolean { var v = flow.pm.shown(); return !flow.spwOn(Time.now().value()) && (v == TL_SCAN || v == TL_OFF) && flow.pm.list.size() > 0; }
    // js rowHit: the row of a list FlowView drew (a list Nav left to it: a flash over it, the first frame) a finger at v is on, -1 none
    function rowHit(v as Float) as Number {
        var s = flow.scr;
        if (flow.flash != null || (s == S_TSCAN && !tList()) || (s == S_PSCAN && !pList())) { return -1; }
        if (s != S_TSCAN && s != S_PSCAN && !flow.isListScr(s)) { return -1; }
        var r = rowAt(v), n = flow.listItems().size(), i = r == null ? -1 : flow.sel + (r[0] as Number);
        return i >= 0 && i < n ? i : -1;
    }
    // js tapAt(F, u, v, ms, io): the tap table, acting at once. Recording: only controls take a tap
    function tapAt(u as Float, v as Float, ms as Number) as Void {
        var s = flow.scr;
        if (flow.flash != null) { app.input(E_TAP, null); return; }
        if (s == S_SET) {
            if (v > 0.72 && absF(u - 0.5) < 0.24) { app.input(E_DONE, null); }
            else if (v > 0.36 && v < 0.72) { app.input(E_FOCUS, u < 0.51 ? 0 : 1); app.wheel(flow.wheelOn()); } // 1.14.2: then that value's wheel (Wheel.mc)
            return;
        }
        if (s == S_READY && !flow.sp.equals("other") && gRouteY > 0 && absF(v - gRouteY) < 0.04) { app.input(E_DOWN, null); return; } // the route line as drawn
        if (s == S_TREC) {
            if (flow.tr == null) { return; }
            if (flow.tPage().equals("skip")) { // the SKIP pill as drawn (gK0 .. gK1, half width gKw) skips at once; elsewhere nothing
                if (gKw > 0 && v > gK0 - 0.02 && v < gK1 + 0.02 && absF(u - 0.5) < gKw + 0.02) { app.input(E_ITEM, 3); }
                return;
            }
            if (flow.tPage().equals("watts")) { var q = wattQ(u, v); if (q >= 0) { app.input(E_ITEM, WQ_ITEM + q); } } // 1.14.0: the four quarters
            else if (flow.tPage().equals("supp")) { var z = suppQ(u, v); if (z >= 0) { app.input(E_ITEM, SUP_ITEM + z); } } // 1.15.0: - / +
            return; // 1.13.6: another page (1.14.0: the target page too): no control, nothing
        }
        if (s == S_THR || (s == S_TSCAN && !tList()) || (s == S_PSCAN && !pList())) { app.input(E_TAP, null); return; }
        if (s == S_TSUM) { var n = flow.tsPages().size(); app.input(flow.sel % n == n - 1 && v > 0.78 ? E_DONE : E_TAP, null); return; } // the last page's DONE
        if (s == S_HOME || s == S_TSCAN || s == S_PSCAN || flow.isListScr(s)) { var i = rowHit(v); if (i >= 0) { app.input(E_ITEM, [i, ms]); } return; }
        if (s == S_PAIR) {
            if (v > 0.4 && v < 0.6 && u > 0.13 && u < 0.87) { var d = ((u - 0.146) / 0.118).toNumber(); app.input(E_FOCUS, d < 0 ? 0 : (d > 5 ? 5 : d)); }
            else { app.input(E_TAP, null); }
            return;
        }
        app.input(E_TAP, null); // REC: closes the banner / popup (else nothing); READY / REST / SUM / RSUM / HDET: like START
    }
}
