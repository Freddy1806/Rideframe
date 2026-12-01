// 1.13.1 (the owner's first ride with 1.13.0 on his fenix 8: "everything is extremely jerky, in the workout chooser the touchscreen does
// not work at all, not even the buttons scroll"): what a frame and an input cost on this watch, with System.getTimer(). The data as the
// server sends it: 24 ride workouts like GET /api/watch/rides (folded repeats, categories), a strength setup with 21 exercises with last
// time's sets. Each case 30 times; prints "PERF <case> <avg ms> <max ms>" (the simulator's Test output; on the watch: the log). It always
// passes, except that the trainer chooser's workout list (tlev 2) may cost at most 3 x the menu's frame (+ PF_SLACK ms: the timer counts
// whole ms). The JS twin is tools/watch-perf.mjs (the same cases; there the text measurements per frame are counted).
// Only in test builds ((:test), monkey.jungle).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Test;

const PF_RUNS = 30;
const PF_K = 50;      // inputs per timed run (the timer counts whole ms)
const PF_SLACK = 3;

(:test)
module PerfKit {
    // 24 workouts as rideWorkouts sends them (watts at FTP 250): warm-up ramp, a folded repeat (trim 1), cool-down; six categories
    function rides() as Array {
        var cats = ["v", "t", "e", "a", "s", "f"] as Array<String>, names = ["VO2max 5 x 5 min", "Threshold 3 x 12", "Endurance 75 min", "Anaerobic 8 x 30 s",
            "Sweet Spot 2 x 20", "Ramp test (FTP)"] as Array<String>, r = [] as Array;
        for (var k = 0; k < 24; k++) {
            var c = k % 6, n = (k < 6 ? names[c] : "My " + names[c] + " variant " + k.toString());
            if (n.length() > 24) { n = n.substring(0, 24) as String; }
            r.add({ "id" => "r" + k.toString(), "n" => n, "c" => cats[c], "s" => [[480, 100, 190, 0, "Warm-up"], [120, 130, null, 0, "Spin"],
                [3, [[13, [[30, 370, null, 1, "30/15"], [15, 125, null, 0, "Float"]], 1], [180, 130, null, 0, "Rest"]], 1],
                [5, [[300, 300 + k, null, 1, "5 min"], [240, 130, null, 0, "Easy"]], 1], [600, 125, 90, 0, "Cool-down"]] });
        }
        return r;
    }
    // 21 exercises with last time's sets, a workout
    function setup() as Dictionary {
        var ex = [] as Array, top = [] as Array;
        for (var i = 0; i < 21; i++) {
            var id = "e" + i.toString(), w = 40.0 + i * 2.5;
            ex.add({ "id" => id, "n" => "Exercise number " + i.toString() + (i % 3 == 0 ? " with a long name" : ""), "t" => i % 7 == 6 ? "time" : "w",
                "s" => [[w, 10], [w, 8], [w - 2.5, 8], [35, 12]], "b" => 60 + i });
            top.add(id);
        }
        return { "ex" => ex, "rest" => 90, "top" => top, "recent" => ["e0", "e1", "e2"],
            "workouts" => [{ "id" => "w1", "n" => "Push day", "it" => [["e0", 4, 8, 80, 120], ["e1", 3, 8, 50, 90]] }] } as Dictionary;
    }
    function flow() as Flow {
        var F = new Flow(PerfKit.setup(), true, [], null, null, null, null, null);
        F.setRides(PerfKit.rides(), 250);
        return F;
    }
    // the trainer connected, its chooser at step lev (2: VO2max, the category with the most workouts)
    function tpick(lev as Number) as Flow {
        var F = PerfKit.flow(), L = F.link;
        L.st = TL_READY; L.name = "KICKR CORE 2"; L.ctl = true; L.ever = true; L.pw = 250; L.cad = 90; L.at = 1700000000; L.cadAt = 1700000000;
        F.scr = S_TPICK; F.tlev = lev; F.tcat = "v"; F.sel = lev == 1 ? 2 : (lev == 2 ? 3 : 1);
        return F;
    }
    // one frame RUNS times: [avg, max] ms
    function frames(F as Flow, dc as Dc, P as Palette, name as String) as Array<Number> {
        var sum = 0, mx = 0;
        for (var i = 0; i < PF_RUNS; i++) {
            var t0 = System.getTimer();
            Draw.screen(dc, F, P, 1700000000, { "pts" => 245, "delta" => 12 });
            var d = System.getTimer() - t0; sum += d; if (d > mx) { mx = d; }
        }
        var avg = sum / PF_RUNS;
        System.println("PERF frame " + name + " " + avg.toString() + " " + mx.toString());
        return [avg, mx] as Array<Number>;
    }
    // one input on the trainer's workout list (tlev 2), PF_K per run, RUNS runs: ms per handle()
    function events(ev as Number, name as String) as Void {
        var F = PerfKit.tpick(2), sum = 0, mx = 0, ms = 1000;
        for (var r = 0; r < PF_RUNS; r++) {
            var t0 = System.getTimer();
            for (var i = 0; i < PF_K; i++) {
                ms += 50;
                if (ev == E_DRAG) { F.handle(E_DRAG, 1700000000, [(i % 2 == 0 ? 0.02 : -0.02), ms]); }
                else if (ev == E_ANIM) { F.lmode = 3; F.lscr = F.scr; F.ltgt = F.sel; F.lpos = F.sel - 0.5; F.lt = ms - 50; F.handle(E_ANIM, 1700000000, ms); }
                else if (ev == E_SCROLL) { F.handle(E_SCROLL, 1700000000, i % 2 == 0 ? 1 : -1); }
                else { F.handle(ev, 1700000000, null); }
            }
            var d = System.getTimer() - t0; sum += d; if (d > mx) { mx = d; }
        }
        System.println("PERF event " + name + " " + (sum.toFloat() / (PF_RUNS * PF_K)).format("%.3f") + " " + (mx.toFloat() / PF_K).format("%.3f"));
        Test.assertMessage(F.scr == S_TPICK, "the inputs stay on the chooser");
    }
}

(:test)
function perfLists(logger as Logger) as Boolean {
    var dc = SmokeKit.smokeDc(), P = new Palette(), now = 1700000000;
    var H = PerfKit.flow(); H.scr = S_HOME;
    PerfKit.frames(H, dc, P, "home");
    var K = PerfKit.flow(); K.handle(E_ITEM, now, K.homeItems().indexOf("kraft"));
    for (var k = 0; k < 3 && K.scr != S_PICK; k++) { K.handle(E_START, now, null); }
    K.sel = 5; PerfKit.frames(K, dc, P, "pick");
    var M = PerfKit.flow(); M.handle(E_MENU, now, null);
    var menu = PerfKit.frames(M, dc, P, "menu");
    PerfKit.frames(PerfKit.tpick(0), dc, P, "tpick0");
    PerfKit.frames(PerfKit.tpick(1), dc, P, "tpick1");
    var t2 = PerfKit.frames(PerfKit.tpick(2), dc, P, "tpick2");
    Test.assertMessage(t2[0] <= 3 * menu[0] + PF_SLACK, "the workout list's frame (" + t2[0] + " ms) at most 3 x the menu's (" + menu[0] + " ms)");
    return true;
}
(:test)
function perfRide(logger as Logger) as Boolean {
    var dc = SmokeKit.smokeDc(), P = new Palette(), now = 1700000000;
    // the trainer's target page, 30 minutes into a VO2max workout
    var T = PerfKit.tpick(0), R = new TRide(now - 1800, 300), W = newWk(T.rideList()[0]);
    R.t = 1800; R.pwSum = 250 * 1800; R.kj = 450.0; R.hrSum = 150 * 1800; R.hrN = 1800; R.hrMax = 172;
    T.tr = R; T.wk = W; T.wkSum = W; if (W != null) { W.at(1800); } T.hr = 150; T.hrAt = now; T.scr = S_TREC;
    PerfKit.frames(T, dc, P, "trec-target");
    // an outdoor ride's data page (the ride's first page after a few samples)
    var D = PerfKit.flow(); D.handle(E_ITEM, now, D.homeItems().indexOf("ride"));
    for (var k = 0; k < 5 && D.scr != S_REC; k++) { D.handle(E_START, now, null); }
    for (var i = 0; i < 20; i++) { D.handle(E_SAMPLE, now + i, { "dt" => 1, "v" => 8.5, "hr" => 150, "pw" => 240, "cad" => 88, "dd" => 8.5, "up" => 1 }); }
    PerfKit.frames(D, dc, P, "data-page");
    return true;
}
(:test)
function perfInputs(logger as Logger) as Boolean {
    PerfKit.events(E_DRAG, "drag");
    PerfKit.events(E_ANIM, "anim");
    PerfKit.events(E_DOWN, "down");
    PerfKit.events(E_SCROLL, "scroll");
    return true;
}
