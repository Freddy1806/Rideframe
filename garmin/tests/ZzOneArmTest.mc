// 1.14.4 (the owner 19.12., his own plan): the standard workouts One-arm pull-up and One-arm push-up walked set by set on the watch's
// own Flow, every screen drawn: the warm-up, the one-arm holds alternating right / left (30 s, 60 s) with the hold clock and its cues
// (START: C_START, the planned 10 s: C_HOLD, the second START logs the seconds held), the negatives in reps alternating (60 s, 90 s),
// the weighted sets (5 kg x 5 / 10 kg x 8 added, never done before), the end by itself and the summary. The twin:
// tools/watchflow-test.mjs "1.14.4 One-arm pull-up / push-up: walked set by set". Only in test builds ((:test), monkey.jungle).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Test;

(:test)
module OneArmKit {
    var dc = null;
    var pal = null;
    // a setup that knows none of the workout's exercises (all start on the plan's numbers)
    function setup() as Dictionary {
        return { "ex" => [{ "id" => "bench", "n" => "Bench press", "t" => "w" }] as Array, "rest" => 90, "top" => ["bench"], "recent" => [] } as Dictionary;
    }
    // the order a rider goes through: [exercise, kg, reps / seconds on the set screen, SET n, OF m, rest after it (0 = the end)]
    function order(push as Boolean) as Array<Array> {
        var w0 = push ? "push" : "pull", h = push ? "oapu_hold_" : "oap_hold_", g = push ? "oapu_negr_" : "oap_negr_";
        var w0r = push ? 10 : 6, r = [[w0, 0.0, w0r, 1, 2, 60], [w0, 0.0, w0r, 2, 2, 60]] as Array<Array>;
        for (var k = 1; k <= 3; k++) { r.add([h + "r", 0.0, 10, k, 3, 30]); r.add([h + "l", 0.0, 10, k, 3, 60]); }
        for (var m = 1; m <= 3; m++) { r.add([g + "r", 0.0, 4, m, 3, 60]); r.add([g + "l", 0.0, 4, m, 3, 90]); }
        var wx = push ? "wpush" : "wpull", wk = push ? 10.0 : 5.0, wr = push ? 8 : 5;
        r.add([wx, wk, wr, 1, 3, 120]); r.add([wx, wk, wr, 2, 3, 120]); r.add([wx, wk, wr, 3, 3, 0]);
        return r;
    }
    function draw(F as Flow, now as Number) as Void {
        if (dc == null) { dc = SmokeKit.smokeDc(); pal = new Palette(); }
        Draw.screen(dc as Dc, F, pal as Palette, now, null);
    }
    // Strength -> the standard workout id: its first set screen
    function start(id as String, now as Number) as Flow {
        var F = new Flow(setup(), true, [], null, "kraft", null, null, null), ws = F.workouts(), w = -1;
        F.handle(E_ITEM, now, F.homeItems().indexOf("kraft"));
        Test.assertMessage(F.scr == S_SMODE, id + ": the strength choice");
        for (var i = 0; i < ws.size() && w < 0; i++) { if (id.equals(strOf(ws[i]["id"]))) { w = i; } }
        Test.assertMessage(w >= 0, id + ": a standard workout");
        F.handle(E_ITEM, now, w + 2); // after Free session and Exercises
        draw(F, now);
        return F;
    }
    // one planned set x (the k-th): checked, held or logged, the rest checked and run out; the next second to go on with
    function step(F as Flow, x as Array, k as Number, now as Number) as Number {
        // VERIFY (1.14.4): the casts of the plan's Array entries (x[1] as Float, x[2] as Number) pass the type checker
        var id = x[0] as String, m = id + " #" + (k + 1), it = F.planItem();
        Test.assertMessage(F.scr == S_SET && id.equals(strOf(F.curEx()["id"])), m + ": its set screen, got " + strOf(F.curEx()["id"]));
        Test.assertMessage(F.kg == (x[1] as Float) && F.reps == (x[2] as Number), m + ": prefilled, got " + F.kg + " x " + F.reps);
        Test.assertMessage(it != null && F.setNo() == (x[3] as Number) && numOf((it as Array)[1]) == (x[4] as Number), m + ": SET " + x[3] + " OF " + x[4]);
        if (F.isTime(F.curEx())) {
            F.cues = [] as Array<Number>;
            F.handle(E_START, now, null);
            Test.assertMessage(F.holdAt == now && F.scr == S_SET && F.cues.indexOf(C_START) >= 0, m + ": START starts the hold clock with a short cue");
            draw(F, now + 5);
            F.handle(E_TICK, now + 9, System.getTimer());
            Test.assertMessage(F.cues.indexOf(C_HOLD) < 0, m + ": no hold cue at 9 s");
            F.handle(E_TICK, now + 10, System.getTimer());
            Test.assertMessage(F.cues.indexOf(C_HOLD) >= 0 && F.scr == S_SET, m + ": the hold cue at 10 s, the clock runs on");
            now += 12;
            F.handle(E_START, now, null); // logged 12 s (2 s after the cue); the next round still aims at 10 s
        } else {
            draw(F, now);
            F.handle(E_DONE, now, null);
        }
        var rest = x[5] as Number;
        if (rest == 0) { return now; }
        draw(F, now + 1);
        Test.assertMessage(F.scr == S_REST && F.restLen == rest, m + ": rest " + rest + " s, got " + F.restLen);
        F.handle(E_TICK, now + rest - 1, System.getTimer());
        Test.assertMessage(F.scr == S_REST, m + ": the rest runs");
        now += rest;
        F.handle(E_TICK, now, System.getTimer());
        return now + 15;
    }
    function walk(id as String, push as Boolean) as Void {
        var now = 1700000000, F = start(id, now), l = order(push);
        for (var k = 0; k < l.size(); k++) { now = step(F, l[k], k, now); }
        draw(F, now);
        var s = F.sum, q = F.queue[F.queue.size() - 1], qs = q["sets"] as Array;
        Test.assertMessage(F.scr == S_SUM && s != null && F.plan == null, id + ": the last set ends the workout");
        Test.assertMessage(numOf((s as Dictionary)["sets"]) == 17 && numOf((s as Dictionary)["exs"]) == 6, id + ": 17 sets, 6 exercises");
        Test.assertMessage(qs.size() == 17, id + ": 17 sets queued");
        for (var j = 0; j < qs.size(); j++) { Test.assertMessage(strOf(l[j][0]).equals(strOf((qs[j] as Dictionary)["ex"])), id + ": set " + (j + 1) + " in the planned order"); }
        Test.assertMessage(F.saveq == null, id + ": done as planned, no Save as workout");
    }
}

(:test)
function oneArmPull(logger as Logger) as Boolean {
    OneArmKit.walk("std-oapull", false);
    return true;
}

(:test)
function oneArmPush(logger as Logger) as Boolean {
    OneArmKit.walk("std-oapush", true);
    return true;
}

// the exercise list of a one-arm workout: one row per arm (its item), the left arm picked first goes on with the right
(:test)
function oneArmList(logger as Logger) as Boolean {
    var now = 1700000000, F = OneArmKit.start("std-oapull", now);
    F.handle(E_BACK, now, null);
    var li = F.listItems();
    Test.assertMessage(F.scr == S_PICK && li.size() > 6 && "OA lock-off right".equals(li[1]) && "OA lock-off left".equals(li[2]) && "Negatives right".equals(li[3]) && "Weighted pull-ups".equals(li[5]), "one row per arm");
    OneArmKit.draw(F, now);
    F.handle(E_ITEM, now, 2);
    Test.assertMessage(F.scr == S_SET && "oap_hold_l".equals(strOf(F.curEx()["id"])) && F.altOf(2) == 1 && F.altOf(1) == 2 && F.altOf(0) == -1 && F.altOf(5) == -1, "the left arm; right <-> left");
    F.handle(E_START, now, null); F.handle(E_START, now + 10, null);
    Test.assertMessage(F.scr == S_REST && F.restLen == 60, "the left arm's rest");
    F.handle(E_TICK, now + 70, System.getTimer());
    Test.assertMessage(F.scr == S_SET && "oap_hold_r".equals(strOf(F.curEx()["id"])) && F.setNo() == 1, "then the right arm");
    return true;
}
