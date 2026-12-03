// 1.13.1 (the owner's first ride with 1.13.0 on his fenix 8: "everything is extremely jerky, in the workout chooser the touchscreen does
// not work at all, not even the buttons scroll"): what a frame and an input cost on this watch, with System.getTimer(). The data as the
// server sends it: 24 ride workouts like GET /api/watch/rides (folded repeats, categories), a strength setup with 21 exercises with last
// time's sets. Each case 30 times; prints "PERF <case> <avg ms> <max ms>" (the simulator's Test output; on the watch: the log). It always
// passes, except that the trainer chooser's workout list (tlev 2) may cost at most 3 x the menu's frame (+ PF_SLACK ms: the timer counts
// whole ms). The JS twin is tools/watch-perf.mjs (the same cases; there the text measurements per frame are counted). 1.13.3: every
// screen type (the trainer's pages, the data page layouts, ready, the pause list and its confirm step, the summaries, strength's set,
// rest and summary); each line ends with the screen drawn (F.scr) so a case that landed elsewhere shows.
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
    // one frame RUNS times, a second later each time (1.13.3: the recording's clock and distance go on, as on the watch): [avg, max] ms
    function frames(F as Flow, dc as Dc, P as Palette, name as String) as Array<Number> {
        var sum = 0, mx = 0, R = F.rec, T = F.tr, r0 = R != null ? R.t : 0, d0 = R != null ? R.d : 0.0, t0r = T != null ? T.t : 0;
        for (var i = 0; i < PF_RUNS; i++) {
            if (F.scr != S_PAUSE) {
                if (R != null) { R.t = r0 + i; R.d = d0 + 8.0 * i; }
                if (T != null) { T.t = t0r + i; }
            }
            var t0 = System.getTimer();
            Draw.screen(dc, F, P, 1700000000 + i, { "pts" => 245, "delta" => 12 });
            var d = System.getTimer() - t0; sum += d; if (d > mx) { mx = d; }
        }
        var avg = sum / PF_RUNS;
        System.println("PERF frame " + name + " " + avg.toString() + " " + mx.toString() + " scr " + F.scr.toString());
        return [avg, mx] as Array<Number>;
    }
    // 1.13.3 (js trec): the trainer's ride 30 minutes into a VO2max workout (free: none) on its page pg (Flow.tPages)
    function trec(pg as String, free as Boolean) as Flow {
        var T = PerfKit.tpick(0), now = 1700000000, R = new TRide(now - 1800, 300);
        R.t = 1800; R.pwSum = 250 * 1800; R.kj = 450.0; R.hrSum = 150 * 1800; R.hrN = 1800; R.hrMax = 172; R.bN = 600; R.bSum = 250 * 600;
        R.cadSum = 90 * 1800; R.cadN = 1800;
        T.tr = R;
        if (!free) { var W = newWk(T.rideList()[0]); T.wk = W; T.wkSum = W; if (W != null) { W.at(1800); } }
        var k = T.tPages().indexOf(pg); R.pg = k < 0 ? 0 : k;
        T.hr = 150; T.hrAt = now; T.scr = S_TREC;
        return T;
    }
    // 1.13.3 (js rec): an outdoor recording of sport sp an hour in, on page pg (ids: its only page, the phone's editor; null: the defaults)
    function recF(sp as String, pg as Number, ids) as Flow {
        var F = PerfKit.flow(), now = 1700000000, R = new Rec(now - 3600);
        F.sp = sp; F.hr = 150;
        if (ids != null && F.cfg[sp] instanceof Dictionary) { var cd = F.cfg[sp] as Dictionary; cd["p"] = [ids]; }
        F.pages = F.dataPages(); // the pages of this sport / these fields (else no page: nothing drawn, nothing measured)
        R.t = 3600; R.d = 30000.0; R.v = 8.5; R.hr = 150; R.cad = 88; R.pw = 240; R.p3 = [240, 240, 240] as Array<Number>; R.pwSum = 240.0 * 3600;
        R.gain = 420.0; R.kcal = 900.0; R.pg = pg; R.lapT0 = 3000; R.lapD0 = 25000.0;
        F.rec = R; F.scr = S_REC;
        return F;
    }
    // 1.13.3 (js kraft, logSet, kSet, kRest, kSum): strength's exercise list, the set screen of row 5 with 2 sets logged, the rest, the summary
    function kraft() as Flow {
        var K = PerfKit.flow(), now = 1700000000; K.handle(E_ITEM, now, K.homeItems().indexOf("kraft"));
        for (var k = 0; k < 3 && K.scr != S_PICK; k++) { K.handle(E_START, now, null); }
        return K;
    }
    function logSet(F as Flow, t as Number) as Void {
        var n = F.sets.size();
        for (var k = 0; k < 3 && F.sets.size() == n; k++) { F.handle(E_START, t, null); }
    }
    function kSet() as Flow {
        var K = PerfKit.kraft(), now = 1700000000; K.sel = 5; K.handle(E_START, now, null); K.hr = 150;
        for (var i = 0; i < 2; i++) { PerfKit.logSet(K, now + i * 120); K.handle(E_TAP, now + i * 120 + 30, null); }
        return K;
    }
    // START, DOWN, START: the pause list's Save (conf: DOWN twice, Discard: its confirm step)
    function pauseKeys(F as Flow, n as Number, t as Number) as Void {
        F.handle(E_START, t, null);
        for (var i = 0; i < n; i++) { F.handle(E_DOWN, t, null); }
        if (n > 0) { F.handle(E_START, t, null); }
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
    // the trainer's pages, 30 minutes into a VO2max workout (trec-free: no workout)
    PerfKit.frames(PerfKit.trec("target", false), dc, P, "trec-target");
    PerfKit.frames(PerfKit.trec("target", true), dc, P, "trec-free");
    PerfKit.frames(PerfKit.trec("wk", false), dc, P, "trec-wk");
    PerfKit.frames(PerfKit.trec("skip", false), dc, P, "trec-skip");
    PerfKit.frames(PerfKit.trec("body", false), dc, P, "trec-body");
    PerfKit.frames(PerfKit.trec("stats", false), dc, P, "trec-stats");
    // an outdoor ride's data page (the ride's first page after a few samples)
    var D = PerfKit.flow(); D.handle(E_ITEM, now, D.homeItems().indexOf("ride"));
    for (var k = 0; k < 5 && D.scr != S_REC; k++) { D.handle(E_START, now, null); }
    for (var i = 0; i < 20; i++) { D.handle(E_SAMPLE, now + i, { "dt" => 1, "v" => 8.5, "hr" => 150, "pw" => 240, "cad" => 88, "dd" => 8.5, "up" => 1 }); }
    PerfKit.frames(D, dc, P, "data-page");
    // 1.13.3: the other page layouts (js watch-perf data-4, data-2, data-grid, data-hrbar)
    PerfKit.frames(PerfKit.recF("run", 0, null), dc, P, "data-4");
    PerfKit.frames(PerfKit.recF("run", 0, ["time", "dist"]), dc, P, "data-2");
    PerfKit.frames(PerfKit.recF("ride", 0, ["time", "dist", "speed", "hr", "power", "cadence"]), dc, P, "data-grid");
    PerfKit.frames(PerfKit.recF("ride", 1, null), dc, P, "data-hrbar");
    return true;
}
// 1.13.3: the screens around a recording (js watch-perf ready, pause, pause-conf, rsum, tsum) and strength's (set, rest, sum)
(:test)
function perfStates(logger as Logger) as Boolean {
    var dc = SmokeKit.smokeDc(), P = new Palette(), now = 1700000000;
    var Y = PerfKit.flow(); Y.handle(E_ITEM, now, Y.homeItems().indexOf("run")); PerfKit.frames(Y, dc, P, "ready");
    var A = PerfKit.recF("run", 0, null); PerfKit.pauseKeys(A, 0, now); PerfKit.frames(A, dc, P, "pause");
    Test.assertMessage(A.scr == S_PAUSE, "START: the pause list");
    var C = PerfKit.recF("run", 0, null); PerfKit.pauseKeys(C, 2, now); PerfKit.frames(C, dc, P, "pause-conf");
    var S = PerfKit.recF("ride", 0, null); PerfKit.pauseKeys(S, 1, now); PerfKit.frames(S, dc, P, "rsum");
    var T = PerfKit.trec("target", false); PerfKit.pauseKeys(T, 1, now); PerfKit.frames(T, dc, P, "tsum");
    var K = PerfKit.kSet(); PerfKit.frames(K, dc, P, "set");
    var R = PerfKit.kSet(); PerfKit.logSet(R, now + 400); PerfKit.frames(R, dc, P, "rest");
    var U = PerfKit.kSet(); PerfKit.logSet(U, now + 400); PerfKit.pauseKeys(U, 1, now + 401); PerfKit.frames(U, dc, P, "sum");
    return true;
}
(:test)
function perfInputs(logger as Logger) as Boolean {
    PerfKit.events(E_DRAG, "drag");
    PerfKit.events(E_ANIM, "anim");
    PerfKit.events(E_DOWN, "down");
    PerfKit.events(E_SCROLL, "scroll");
    PerfKit.events(E_TOUCH, "touch"); // 1.13.6: a finger down on a row (it lights)
    return true;
}
