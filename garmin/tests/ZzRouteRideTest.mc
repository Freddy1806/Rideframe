// 1.15.0: the route ride on the trainer (RouteRide.mc, Trainer.mc setGrade, Flow.mc rOpen ... rStep). Its twin: tools/watchroute-test.mjs,
// which has the same route and expects the same numbers of js/ebike.js and js/watchroute.js (the test "the watch's numbers"); here with a
// Float's precision. Then the whole way: Route, its profile, the trainer, the ride, a stage's end, the finish, the summary; every page drawn.
// Only in test builds ((:test), monkey.jungle).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Test;

(:test)
module RouteKit {
    var dc = null;
    var pal = null;
    var t as Number = 1700000000;
    // 1 km at 6 %, then 1 km flat, a stage each; an e-bike with two modes and a table of three places (js TINY)
    function tiny() as Dictionary {
        return { "id" => "tiny", "name" => "Tiny", "dist" => 2000, "climb" => 60, "e0" => 1000, "dd" => [500, 500, 1000], "de" => [300, 300, 0], "st" => [1000, 2000], "ph" => [850, 45, 34],
                 "eb" => { "n" => "Test bike", "kg" => 929, "crr" => 65, "cda" => 37, "mw" => 600, "nm" => 60, "eff" => 78, "wh" => 95, "cap" => 100, "m" => -1,
                           "md" => [["Low", 50], ["High", 100]], "pw" => 150, "nd" => [[20, 10, 0], [40, 20, 0]] } } as Dictionary;
    }
    function near(logger as Logger, a, b as Float, e as Float, what as String) as Void {
        var d = fltOf(a) - b;
        if (d < 0) { d = -d; }
        logger.debug(what + ": " + a.toString() + " (" + b.toString() + ")");
        Test.assertMessage(d <= e, what + ": " + a.toString() + " is not " + b.toString());
    }
    // one input at the second now, the radio's writes answered, the screen drawn (a list too: the fallback)
    function ev(F as Flow, e as Number, arg) as Void {
        if (dc == null) { dc = SmokeKit.smokeDc(); pal = new Palette(); }
        F.handle(e, t, arg);
        Draw.screen(dc as Dc, F, pal as Palette, t, null);
    }
    // one second: the trainer's data (FTMS Indoor Bike Data: speed, cadence, power), the tick, its control point's answers
    function sec(F as Flow, pw as Number, cad as Number) as Void {
        t++;
        RouteKit.ev(F, E_BLE, { "k" => "ind", "ch" => "ibd", "v" => [0x44, 0x00, 0x10, 0x0e, (cad * 2) & 255, (cad * 2) >> 8, pw & 255, pw >> 8] });
        RouteKit.ev(F, E_TICK, System.getTimer());
        RouteKit.answer(F);
    }
    // the last write went through (the FTMS control point says so too); the last gradient written, in 0.01 %
    var grade as Number = -9999;
    function answer(F as Flow) as Void {
        for (var k = 0; k < 8 && F.link.act.size() > 0; k++) {
            var l = F.link.act;
            F.link.act = [] as Array<Dictionary>;
            for (var i = 0; i < l.size(); i++) {
                if (!"write".equals(l[i]["k"])) { continue; }
                var v = arrOf(l[i]["v"]), op = numOf(v[0]);
                if (op == 0x11) { var g = numOf(v[3]) + (numOf(v[4]) << 8); grade = g >= 32768 ? g - 65536 : g; }
                RouteKit.ev(F, E_BLE, { "k" => "done", "ok" => true });
                RouteKit.ev(F, E_BLE, { "k" => "ind", "ch" => "fcp", "v" => [0x80, op, 0x01] });
            }
        }
    }
}

(:test)
function routeModel(logger as Logger) as Boolean { // the e-bike model and the ride: js "the watch's numbers"
    var p = new RouteProf(RouteKit.tiny()), E = p.eb as RouteEb;
    Test.assertMessage(p.ok && p.n == 3 && p.len == 2000 && p.st.size() == 2 && p.hi == 1600 && p.lo == 1000 && E != null, "the profile");
    RouteKit.near(logger, p.up, 60.0, 0.001, "climb"); RouteKit.near(logger, p.grade(0), 6.0, 0.001, "gradient"); RouteKit.near(logger, p.ele(250.0, 0), 1150.0, 0.01, "height");
    RouteKit.near(logger, p.kg, 92.9, 0.001, "kg");
    RouteKit.near(logger, fade(5.0), 1.0, 0.0001, "fade 18 km/h"); RouteKit.near(logger, fade(6.8), 0.68, 0.001, "fade 24.5 km/h"); RouteKit.near(logger, fade(7.2), 0.0, 0.0001, "fade 26 km/h");
    RouteKit.near(logger, motorW(E, 340.0, 150, 5.0, 75), 471.24, 0.05, "motor at its torque limit");
    RouteKit.near(logger, motorW(E, 140.0, 150, 5.0, 75), 210.0, 0.01, "motor 140 %");
    RouteKit.near(logger, motorW(E, 140.0, 4, 5.0, 75), 0.0, 0.0001, "motor without legs");
    RouteKit.near(logger, drainWh(E, 210.0), 0.075617, 0.00001, "battery a second");
    RouteKit.near(logger, feelGrade(8.0, 210.0, 4.0, 92.9), 2.3833, 0.001, "felt gradient"); RouteKit.near(logger, feelGrade(8.0, 210.0, 1.0, 92.9), -0.9868, 0.001, "felt gradient, slow");
    RouteKit.near(logger, autoFactor(E, 0.0, 2000, 50.0), 100.0, 0.01, "auto: enough"); RouteKit.near(logger, autoFactor(E, 0.0, 2000, 35.0), 75.0, 0.01, "auto: between");
    RouteKit.near(logger, autoFactor(E, 1000.0, 2000, 10.0), 25.0, 0.01, "auto: half way"); RouteKit.near(logger, autoFactor(E, 0.0, 2000, 5.0), 0.0, 0.01, "auto: the reserve");
    var Q = new RouteRide(p);
    Test.assertMessage(Q.md == RM_AUTO && Q.pct() == 100, "starts on Auto, full");
    Q.mode(1);
    Test.assertMessage("High".equals(p.modeName(Q.md)) && Q.ix() == 2 && Q.next(1) == RM_AUTO && Q.next(-1) == 0, "High; Auto above, Low below");
    for (var i = 0; i < 60; i++) { Q.sec(150, 75); }
    RouteKit.near(logger, Q.x, 260.637, 0.05, "60 s: metres"); RouteKit.near(logger, Q.v, 4.5005, 0.002, "60 s: speed"); RouteKit.near(logger, Q.up, 15.638, 0.01, "60 s: climb"); RouteKit.near(logger, Q.bat, 91.745, 0.01, "60 s: battery");
    Test.assertMessage(Q.fg == 24, "60 s: the trainer's gradient 2.4 %, got " + Q.fg);
    var bad = RouteKit.tiny(); bad["de"] = [1];
    Test.assertMessage(!(new RouteProf(bad)).ok && !(new RouteProf(null)).ok, "no profile");
    var pl = RouteKit.tiny(); pl.remove("eb");
    var q = new RouteProf(pl);
    Test.assertMessage(q.ok && q.eb == null, "a plain bike"); RouteKit.near(logger, q.kg, 85.0, 0.001, "plain kg");
    return true;
}

(:test)
function routeLink(logger as Logger) as Boolean { // the gradient's bytes, FTMS and Wahoo (js: the same)
    var L = new TLink("", false);
    L.setBike(92.9, 0.0065, 0.37); L.mode = TM_FTMS;
    var b = L.gradeBytes(81), w = L.gradeBytes(-73);
    Test.assertMessage(b.size() == 7 && b[0] == 0x11 && b[3] == 42 && b[4] == 3 && b[5] == 65 && b[6] == 22, "0x11, +8.1 %: " + b);
    Test.assertMessage(w[3] == 38 && w[4] == 253, "0x11, -7.3 %: " + w);
    L.mode = TM_WAHOO;
    var z = L.gradeBytes(0), k = L.bikeBytes();
    Test.assertMessage(z[0] == 0x46 && z[1] + (z[2] << 8) == 32768, "0x46, 0 %: " + z);
    Test.assertMessage(k[0] == 0x43 && k[1] + (k[2] << 8) == 9290 && k[3] == 65 && k[5] == 222, "0x43: " + k);
    // latest wins: one write under way, then the newest
    L.mode = TM_FTMS; L.st = TL_READY; L.ctl = true; L.setGrade(1.0, 100); L.setGrade(2.0, 100); L.setGrade(3.0, 100);
    Test.assertMessage(L.act.size() == 1 && L.gs == 10, "one write under way");
    L.bleEv(100, { "k" => "done", "ok" => true });
    Test.assertMessage(L.act.size() == 2 && L.gs == 30, "then the newest");
    L.bleEv(100, { "k" => "done", "ok" => true }); L.setGrade(3.04, 101);
    Test.assertMessage(L.act.size() == 2, "the same 0.1 %: nothing");
    return true;
}

(:test)
function routeWalk(logger as Logger) as Boolean { // Route -> its profile -> the trainer -> the ride -> a stage -> the finish -> the summary
    var F = new Flow(SmokeKit.smokeSetup(), true, [], null, null, null, null, null);
    RouteKit.ev(F, E_ITEM, F.homeItems().indexOf("trainer"));
    Test.assertMessage(F.scr == S_TPICK && ROUTE_ROW.equals(F.listItems()[1]), "Indoor trainer: Free ride, Route, Training");
    F.setRoutes([{ "id" => "flat", "name" => "No heights", "dist" => 9000, "climb" => 0 }, { "id" => "tiny", "name" => "Tiny", "dist" => 2000, "climb" => 60, "h" => 1, "eb" => 1 }], false);
    RouteKit.ev(F, E_ITEM, 1);
    Test.assertMessage(F.tlev == T_RT && F.listItems().size() == 2 && Draw.offOf(F, 0) && !Draw.offOf(F, 1) && "2.0 km · 60 m · E-bike".equals(Draw.first(F.tSub(1) as String)), "the routes, the first without heights");
    NavKit.show(F, "routes");
    RouteKit.ev(F, E_ITEM, 0);
    Test.assertMessage(F.rtLd.length() == 0 && F.scr == S_TPICK, "without heights: nothing");
    F.out = [] as Array<Dictionary>;
    RouteKit.ev(F, E_ITEM, 1);
    Test.assertMessage(F.out.size() == 1 && numOf(F.out[0]["k"]) == O_PROFILE && "Loading ...".equals(F.tSub(1)), "its profile is asked for");
    F.setProfile("tiny", null, RouteKit.t);
    Test.assertMessage(F.scr == S_TPICK && "tiny".equals(F.rtBad), "it did not come: the row says so");
    RouteKit.ev(F, E_ITEM, 1);
    F.setProfile("tiny", RouteKit.tiny(), RouteKit.t);
    Test.assertMessage(F.scr == S_TSCAN && F.tw == T_ROUTE && !F.tSkipOn(), "the profile there: the trainer step, no Skip");
    SmokeKit.smokeTrainer(F, RouteKit.dc as Dc, RouteKit.pal as Palette, {} as Dictionary, RouteKit.t);
    for (var k = 0; k < 4 && F.scr != S_TREC; k++) { RouteKit.ev(F, E_START, null); }
    var Q = F.rr, R = F.tr;
    Test.assertMessage(F.scr == S_TREC && Q != null && R != null && F.tPages().size() == 5 && F.tPage().equals("route"), "the route rides: route, profile, support, body, stats");
    if (Q == null || R == null) { return false; }
    for (var i = 0; i < 10; i++) { RouteKit.sec(F, 200, 80); RouteKit.ev(F, E_DOWN, null); } // every page twice
    Test.assertMessage(Q.x > 0.0 && Q.g == 6.0 && RouteKit.grade == Q.fg * 10, "it moves; the trainer has the gradient " + RouteKit.grade);
    RouteKit.ev(F, E_DOWN_HOLD, null);
    Test.assertMessage(Q.md == 1, "DOWN held: one mode down from Auto");
    RouteKit.ev(F, E_START, null);
    Test.assertMessage(F.scr == S_PAUSE && F.listItems().size() == 4 && "Support: High".equals(F.listItems()[3]) && F.link.gt == 0, "paused: flat, Support last");
    RouteKit.ev(F, E_ITEM, 3);
    Test.assertMessage(F.scr == S_SUPP && F.sel == 2 && F.listItems().size() == 4, "Off, Low, High, Auto");
    NavKit.show(F, "support");
    RouteKit.ev(F, E_ITEM, 3);
    Test.assertMessage(F.scr == S_PAUSE && Q.md == RM_AUTO, "Auto; the pause list again");
    RouteKit.ev(F, E_ITEM, 0);
    var stage = false;
    for (var j = 0; j < 900 && !Q.done; j++) {
        RouteKit.sec(F, 220, 80);
        var f = F.flash;
        if (f != null && !stage) { stage = true; Test.assertMessage("stage".equals(f["k"]) && Q.s == 1 && R.lapN == 1, "1 km: stage 1 done, a lap"); }
    }
    var f2 = F.flash;
    Test.assertMessage(stage && Q.done && f2 != null && "fin".equals(f2["k"]) && R.lapN == 2, "2 km: the finish");
    RouteKit.near(logger, Q.up, 60.0, 0.1, "climbed");
    for (var m = 0; m < 8; m++) { RouteKit.sec(F, 150, 80); RouteKit.ev(F, E_DOWN, null); }
    Test.assertMessage(RouteKit.grade == 0 && Q.x > 2000.0 && Q.m == 0.0, "after it: a flat road, the motor off");
    RouteKit.ev(F, E_START, null); RouteKit.ev(F, E_ITEM, 1);
    var s = F.tsum, b = F.tbody;
    Test.assertMessage(F.scr == S_TSUM && s != null && b != null && F.rr == null && F.tsPages().size() == 4 && F.tsPages()[0].equals("rt"), "saved: the summary, the route first");
    if (b == null) { return false; }
    Test.assertMessage("tiny".equals(b["rt"]) && numOf(b["dist"]) > 2000 && numOf(b["climb"]) == 60 && b["eb"] instanceof Dictionary, "the upload: rt, dist, climb, eb");
    for (var p = 0; p < 4; p++) { RouteKit.ev(F, E_DOWN, null); }
    RouteKit.ev(F, E_START, null);
    Test.assertMessage(F.scr == S_HOME, "START: done");
    return true;
}
