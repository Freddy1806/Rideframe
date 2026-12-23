// 1.14.0: touch on the screens FlowView draws (FlowDelegate.mc; the lists are the firmware's, Nav.mc, see ZzNavTest.mc). No finger-
// following any more: the system's tap acts at once (FlowDelegate.tapAt), a swipe is ONE page change (FlowDelegate.page, deduplicated:
// the fenix 8 sends onNextPage before onSwipe for the same swipe), onNextPage / onPreviousPage right after a key are that key's.
// The JS twin of these cases is tools/watchgesture-test.mjs. Every input is followed by a frame drawn by Draw.screen on this watch's fonts.
// Only in test builds ((:test), monkey.jungle).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Test;

(:test)
module TouchKit {
    // what RideframeApp is for FlowDelegate: input() (here: the flow, then a frame), guard()
    class App {
        var flow as Flow;
        var dc as Dc;
        var pal as Palette;
        var n as Number = 0;       // inputs sent
        var errs as Number = 0;    // guard() calls
        var wheels as Array<Number> = [] as Array<Number>; // 1.14.2: the wheels FlowDelegate asked for (RideframeApp.wheel; the Picker itself is not pushed here)
        function initialize(f as Flow) { flow = f; dc = SmokeKit.smokeDc(); pal = new Palette(); frame(); }
        function input(ev as Number, arg) as Void { n++; flow.handle(ev, 1700000000, arg); frame(); }
        function guard(where as String, ex) as Void { errs++; System.println("guard " + where); }
        function wheel(c as Number) as Void { wheels.add(c); }
        function frame() as Void { Draw.screen(dc, flow, pal, 1700000000, { "pts" => 245, "delta" => 12 }); }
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
    // a run recording on its first page
    function run() as Flow {
        var F = new Flow(SmokeKit.smokeSetup(), true, [], null, "run", null, null, null);
        F.handle(E_ITEM, 1700000000, F.homeItems().indexOf("run"));
        for (var k = 0; k < 4 && F.scr != S_REC; k++) { F.handle(E_START, 1700000000, null); }
        return F;
    }
}

(:test)
function smokeTouch(logger as Logger) as Boolean {
    // a recording: one swipe = one page; the same swipe's second report (onNextPage, then onSwipe) goes once; never a lap, a stop, an exit
    var F = TouchKit.run(), A = new TouchKit.App(F), D = new FlowDelegate(F, A), t = System.getTimer() + 10000;
    Test.assertMessage(F.scr == S_REC && TouchKit.pg(F) == 0, "a run records, its first page");
    D.page(E_SWIPE_UP, t); D.page(E_SWIPE_UP, t + 100);
    Test.assertMessage(TouchKit.pg(F) == 1, "swipe up, reported twice within PAGE_DEDUP_MS: one page on");
    D.page(E_SWIPE_UP, t + PAGE_DEDUP_MS + 50);
    Test.assertMessage(TouchKit.pg(F) == 2 % F.pageCount(), "the next swipe: the next page");
    D.page(E_SWIPE_DOWN, t + 1000); D.page(E_SWIPE_LEFT, t + 2000); D.page(E_SWIPE_RIGHT, t + 3000);
    Test.assertMessage(TouchKit.laps(F) == 0 && F.scr == S_REC && !TouchKit.hasExit(F), "all four directions: pages only, no lap, no stop, no exit");
    var p0 = TouchKit.pg(F);
    D.tapAt(0.5, 0.5, t + 4000);
    Test.assertMessage(TouchKit.pg(F) == p0 && TouchKit.laps(F) == 0, "a tap on a data page with nothing open: nothing");
    // onNextPage / onPreviousPage right after a key's release are that key's (taken in onKeyPressed): dropped
    D.keyAt = System.getTimer(); D.onNextPage();
    Test.assertMessage(TouchKit.pg(F) == p0, "onNextPage within KEY_PAGE_MS of a key: dropped");
    // the set screen: a tap on DONE logs at once; a tap on the reps focuses them
    var K = new Flow(SmokeKit.smokeSetup(), true, [], null, "kraft", null, null, null), B = new TouchKit.App(K), E = new FlowDelegate(K, B);
    K.handle(E_ITEM, 1700000000, K.homeItems().indexOf("kraft")); K.handle(E_START, 1700000000, null); SmokeKit.pickEx(K, "bench", 1700000000); // 1.14.3: through its step
    Test.assertMessage(K.scr == S_SET, "the set screen");
    E.tapAt(0.72, 0.5, t); Test.assertMessage(K.focus == 1, "a tap on the reps: focused");
    Test.assertMessage(B.wheels.size() == 1 && B.wheels[0] == 1, "1.14.2: and the reps wheel asked for");
    E.tapAt(0.28, 0.5, t); Test.assertMessage(K.focus == 0 && B.wheels.size() == 2 && B.wheels[1] == 0, "1.14.2: a tap on the weight: focused, the weight wheel");
    E.tapAt(0.72, 0.5, t); Test.assertMessage(K.focus == 1 && B.wheels.size() == 3 && B.wheels[2] == 1, "the reps again (the set is logged from there as before)");
    E.tapAt(0.5, 0.82, t); Test.assertMessage(K.sets.size() == 1, "a tap on DONE: the set logged at once");
    // the start screen (FlowView draws it only when Nav leaves it, e.g. under a flash): a swipe right never leaves the app
    var H = new Flow(SmokeKit.smokeSetup(), true, [], null, "run", null, null, null), C = new TouchKit.App(H), G = new FlowDelegate(H, C);
    G.page(E_SWIPE_RIGHT, t);
    Test.assertMessage(H.scr == S_HOME && !TouchKit.hasExit(H), "swipe right on the start screen: never an exit");
    var y = TouchKit.rowY(1);
    G.tapAt(0.5, y, t + 1000);
    Test.assertMessage(H.scr != S_HOME, "a tap on its second row: chosen at once");
    // 1.14.0 the trainer's watt page (page 2): a tap in each quadrant = -5 / +5 / -1 / +1 exactly; the centre block and the target page: nothing
    var Tf = new Flow(SmokeKit.smokeSetup(), true, [], null, null, null, null, null), Ta = new TouchKit.App(Tf), Td = new FlowDelegate(Tf, Ta);
    Tf.handle(E_ITEM, 1700000000, Tf.homeItems().indexOf("trainer"));
    for (var k = 0; k < 6 && Tf.scr != S_TREC; k++) { Tf.handle(E_START, 1700000000, null); }
    Test.assertMessage(Tf.scr == S_TREC && Tf.tr != null && Tf.tPages()[1].equals("watts"), "a trainer ride, the watt page second");
    var TR = Tf.tr as TRide, w0 = TR.tgt;
    Td.tapAt(0.85, 0.5, t); Td.tapAt(0.15, 0.5, t); Test.assertMessage(TR.tgt == w0, "the target page: no buttons");
    TR.pg = 1; Ta.frame();
    var qs = [[0.25, 0.2, -5], [0.75, 0.3, 5], [0.3, 0.8, -1], [0.7, 0.72, 1]] as Array<Array>;
    for (var q = 0; q < qs.size(); q++) {
        var a = TR.tgt, qq = qs[q] as Array; Td.tapAt(qq[0] as Float, qq[1] as Float, t);
        Test.assertMessage(TR.tgt == a + (qq[2] as Number), "the watt page: quadrant " + q + " = " + qq[2]);
    }
    var a2 = TR.tgt; Td.tapAt(0.5, 0.5, t); Test.assertMessage(TR.tgt == a2, "the centre block: nothing");
    for (var q2 = 0; q2 < 40; q2++) { Td.tapAt(0.25, 0.2, t); } Test.assertMessage(TR.tgt == TW_MIN, "-5 down to TW_MIN");
    Test.assertMessage(wattQ(0.25, 0.2) == 0 && wattQ(0.75, 0.2) == 1 && wattQ(0.25, 0.8) == 2 && wattQ(0.75, 0.8) == 3 && wattQ(0.5, 0.5) == -1 && wattQ(0.5, 0.3) == -1 && wattQ(0.45, 0.2) == 0 && wattQ(0.02, 0.02) == -1, "wattQ");
    Test.assertMessage(A.errs + B.errs + C.errs + Ta.errs == 0, "no input threw");
    return true;
}
