// 1.13.6: the touch recogniser (FlowDelegate.mc class Touch = js/watchtouch.js) driven on the watch with finger strokes as onDrag would
// bring them (down, moves, up; the system's own tap / swipe as onTap / onSwipe / onBack bring them), every frame drawn by Draw.screen on
// this watch's fonts and reported to Flow.frameDone, as FlowView.onUpdate does. The JS twin of every case is tools/watchgesture-test.mjs.
// smokeTouch: a tap with jitter on a start list row, the History / Menu rows, short and diagonal swipes left / right, no exit by a swipe,
// a flick that coasts and snaps, a recording paged by swipes in all four directions (no lap, no stop), a tap on a data page that does
// nothing. perfTouch: the cost of a frame while a finger drags a list ("PERF touch <case> <avg ms> <max ms>").
// Only in test builds ((:test), monkey.jungle).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Test;

(:test)
module TouchKit {
    // what RideframeApp is for Touch: input() (here: the flow, then a frame), pending (never: every sample goes), frameMs
    class App {
        var flow as Flow;
        var dc as Dc;
        var pal as Palette;
        var pending as Boolean = false;
        var frameMs as Number = 0;
        var n as Number = 0;       // inputs sent
        var drawMs as Number = 0;  // the last frame's ms
        function initialize(f as Flow) { flow = f; dc = SmokeKit.smokeDc(); pal = new Palette(); frame(); }
        function input(ev as Number, arg) as Void { n++; flow.handle(ev, 1700000000, arg); frame(); }
        function frame() as Void {
            var t0 = System.getTimer();
            Draw.screen(dc, flow, pal, 1700000000, { "pts" => 245, "delta" => 12 });
            drawMs = System.getTimer() - t0;
            flow.frameDone(drawMs); frameMs = flow.frameMs;
        }
    }
    // one stroke from (u0, v0) to (u1, v1) in k moves, dt ms apart, starting at ms; the ms it ended
    function stroke(T as Touch, u0 as Float, v0 as Float, u1 as Float, v1 as Float, ms as Number, k as Number, dt as Number) as Number {
        T.down(u0, v0, ms);
        for (var i = 1; i <= k; i++) { T.move(u0 + (u1 - u0) * i / k, v0 + (v1 - v0) * i / k, ms + i * dt, false); }
        T.up(u1, v1, ms + k * dt);
        return ms + k * dt;
    }
    // the y (screen fraction) of the drawn row at offset off from the selection (gRows), -1.0 none
    function rowY(off as Number) as Float {
        for (var i = 0; i < gRows.size(); i++) { var r = gRows[i] as Array; if ((r[0] as Number) == off) { return r[1] as Float; } }
        return -1.0;
    }
    // the recording's page and laps (-1 without one)
    function pg(F as Flow) as Number { var r = F.rec; return r != null ? r.pg : -1; }
    function laps(F as Flow) as Number { var r = F.rec; return r != null ? r.lapN : -1; }
    function hasExit(F as Flow) as Boolean {
        for (var i = 0; i < F.out.size(); i++) { if (numOf(F.out[i]["k"]) == O_EXIT) { return true; } }
        return false;
    }
}

(:test)
function smokeTouch(logger as Logger) as Boolean {
    // the start list: a tap with jitter on row 1 (Ride: its power meter step), lit on the touch, chosen on the release
    var H = new Flow(SmokeKit.smokeSetup(), true, [], null, "run", null, null, null), A = new TouchKit.App(H), T = new Touch(H, A);
    var y = TouchKit.rowY(1);
    Test.assertMessage(y > 0.0, "row 1 drawn");
    T.down(0.5, y, 0);
    Test.assertMessage(H.prRow() == 1, "the row under the finger is lit");
    T.move(0.52, y - 0.02, 30, false);
    T.up(0.53, y + 0.02, 60);
    Test.assertMessage(H.scr == S_PSCAN, "jitter inside TAP_SLOP: still a tap, Ride chosen at once");
    // swipes: left = the menu, right = back, right on the start screen = nothing (never exit), the BACK key exits
    var M = new Flow(SmokeKit.smokeSetup(), true, [], null, "run", null, null, null), B = new TouchKit.App(M), U = new Touch(M, B);
    TouchKit.stroke(U, 0.6, 0.3, 0.42, 0.33, 0, 4, 16);
    Test.assertMessage(M.scr == S_MENU, "a short swipe left (18 %): the menu");
    TouchKit.stroke(U, 0.2, 0.8, 0.4, 0.66, 500, 4, 16);
    Test.assertMessage(M.scr == S_HOME, "a diagonal swipe right: back");
    TouchKit.stroke(U, 0.3, 0.5, 0.7, 0.5, 1000, 4, 16);
    U.sysSwipe(E_SWIPE_RIGHT, 3000);
    Test.assertMessage(M.scr == S_HOME && !TouchKit.hasExit(M), "a swipe right on the start screen never exits");
    // History and Menu are rows of the start list
    M.handle(E_ITEM, 1700000000, M.homeItems().indexOf("hist"));
    Test.assertMessage(M.scr == S_HIST, "the History row");
    M.handle(E_BACK, 1700000000, null);
    Test.assertMessage(M.scr == S_HOME && M.sel == M.homeItems().indexOf("hist"), "back on the History row");
    M.handle(E_ITEM, 1700000000, M.homeItems().indexOf("menu"));
    Test.assertMessage(M.scr == S_MENU && M.menu.indexOf(M_HIST) < 0, "the Menu row; History only on the start list");
    // a flick on the exercise list: it coasts and snaps onto a row (smooth while the frames are fast)
    var K = new Flow(SmokeKit.smokeSetup(), true, [], null, "kraft", null, null, null), C = new TouchKit.App(K), W = new Touch(K, C);
    K.handle(E_ITEM, 1700000000, K.homeItems().indexOf("kraft"));
    for (var k = 0; k < 3 && K.scr != S_PICK; k++) { K.handle(E_START, 1700000000, null); }
    C.frame();
    var ms = TouchKit.stroke(W, 0.5, 0.75, 0.5, 0.3, 0, 5, 12);
    logger.debug("flick: lmode " + K.lmode + " stepLists " + K.stepLists + " frame " + C.drawMs + " ms");
    for (var a = 0; a < 60 && K.animating(); a++) { ms += ANIM_MS; C.input(E_ANIM, ms); }
    Test.assertMessage(!K.animating() && K.listPos() == K.sel.toFloat(), "it ends on a row");
    // a recording: pages by swipes in all four directions, the system's swipe right too; no lap, no stop; a tap on the page: nothing
    var R = new Flow(SmokeKit.smokeSetup(), true, [], null, "run", null, null, null), D = new TouchKit.App(R), V = new Touch(R, D);
    R.handle(E_ITEM, 1700000000, R.homeItems().indexOf("run"));
    for (var s = 0; s < 4 && R.scr != S_REC; s++) { R.handle(E_START, 1700000000, null); }
    D.frame();
    Test.assertMessage(R.scr == S_REC && R.pageCount() >= 2, "recording");
    var n = R.pageCount();
    TouchKit.stroke(V, 0.8, 0.5, 0.6, 0.55, 0, 4, 16);
    Test.assertMessage(TouchKit.pg(R) == 1, "left: the next page");
    TouchKit.stroke(V, 0.3, 0.5, 0.5, 0.45, 200, 4, 16);
    Test.assertMessage(TouchKit.pg(R) == 0, "right: the page before");
    TouchKit.stroke(V, 0.5, 0.7, 0.52, 0.5, 400, 4, 16);
    Test.assertMessage(TouchKit.pg(R) == 1, "up: the next page");
    TouchKit.stroke(V, 0.5, 0.3, 0.5, 0.5, 600, 4, 16);
    Test.assertMessage(TouchKit.pg(R) == 0, "down: the page before");
    V.sysSwipe(E_SWIPE_RIGHT, 2000);
    Test.assertMessage(TouchKit.pg(R) == n - 1, "onBack without the key (a swipe right): the page before, never a lap");
    TouchKit.stroke(V, 0.5, 0.5, 0.5, 0.5, 3000, 1, 16);
    Test.assertMessage(TouchKit.pg(R) == n - 1 && TouchKit.laps(R) == 0 && R.scr == S_REC && !TouchKit.hasExit(R), "a tap on a data page: nothing; no lap, no stop");
    return true;
}

// the cost of a frame while a finger drags a list (one sample, one frame each), PF_RUNS frames
(:test)
function perfTouch(logger as Logger) as Boolean {
    var names = ["home", "pick", "menu"] as Array<String>;
    for (var c = 0; c < names.size(); c++) {
        var F = PerfKit.flow();
        if (c == 1) { F = PerfKit.kraft(); F.sel = 5; } else if (c == 2) { F.handle(E_MENU, 1700000000, null); } else { F.scr = S_HOME; }
        var A = new TouchKit.App(F), T = new Touch(F, A), sum = 0, mx = 0, ms = 1000;
        T.down(0.5, 0.5, ms);
        for (var i = 0; i < PF_RUNS; i++) {
            ms += 33;
            var t0 = System.getTimer();
            T.move(0.5, 0.5 + (i % 10 < 5 ? 0.06 + 0.012 * (i % 5) : 0.06 - 0.012 * (i % 5)), ms, false);
            var d = System.getTimer() - t0; sum += d; if (d > mx) { mx = d; }
        }
        T.up(0.5, 0.5, ms + 33);
        System.println("PERF touch " + names[c] + " " + (sum / PF_RUNS).toString() + " " + mx.toString() + " stepLists " + F.stepLists + " listMs " + F.listMs);
    }
    return true;
}
