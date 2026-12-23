// 1.14.2: the set screen's wheel (Wheel.mc, the firmware's WatchUi.Picker). The Picker is never pushed here (that needs a running app's
// view stack); the test drives what the app gives it: the factory (size, the value at an index, the start index, a drawable per row),
// the title, the flow's E_SETVAL (the buttons' limits, the focus kept), and Nav's guards (Nav.sync leaves the stack alone while the wheel
// is open; an accept right after opening and a close with no wheel open do nothing, so popView is never reached here).
// Only in test builds ((:test), monkey.jungle).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Test;
import Toybox.WatchUi;

(:test)
module WheelKit {
    // a strength session on the set screen of exercise id (SmokeKit.smokeSetup: bench, last time 80x8 80x8 77.5x7 75x10 (1.14.2: it
    // starts on the last, 75 x 10), pull (bodyweight, last 10 x 8), plank (timed, 90 s), squat (never done)); 1.14.3: through its step
    function set(id as String) as Flow {
        var F = new Flow(SmokeKit.smokeSetup(), true, [], null, "kraft", null, null, null), now = 1700000000;
        F.handle(E_ITEM, now, F.homeItems().indexOf("kraft"));
        F.handle(E_ITEM, now, 1); // Exercises
        SmokeKit.pickEx(F, id, now);
        return F;
    }
}

(:test)
function wheelSet(logger as Logger) as Boolean {
    var now = 1700000000, P = new Palette();
    var F = WheelKit.set("bench");
    Test.assertMessage(F.scr == S_SET && "bench".equals(strOf(F.curEx()["id"])) && F.kg == 75.0 && F.reps == 10 && F.focus == 0, "the set screen: Bench press, 75 kg x 10 (last time's last set), the weight focused");
    // the weight wheel: 0 .. 500 kg in 2.5, opened on 75
    F.handle(E_FOCUS, now, 0);
    Test.assertMessage(F.wheelOn() == 0, "a tap on the weight: the weight wheel");
    var W = wheelFactory(F, 0, P);
    Test.assertMessage(W.getSize() == 201, "201 weights, got " + W.getSize());
    Test.assertMessage(fltOf(W.getValue(0)) == 0.0 && fltOf(W.getValue(1)) == 2.5 && fltOf(W.getValue(200)) == 500.0, "0, 2.5 ... 500");
    Test.assertMessage(W.getValue(-1) == null && W.getValue(201) == null, "no value outside");
    var k0 = wheelStart(F, W);
    Test.assertMessage(k0 == 30 && fltOf(W.getValue(k0)) == 75.0, "opens on 75 kg (index 30), got " + k0);
    var d = W.getDrawable(k0, true), d2 = W.getDrawable(k0 + 1, false);
    Test.assertMessage(d != null && d instanceof WatchUi.Text && d2 != null && W.getDrawable(201, false) == null, "a Text per row, none outside");
    Test.assertMessage("Bench press · kg".equals(F.wheelTitle(0)) && "Reps".equals(F.wheelTitle(1)), "titles: " + F.wheelTitle(0) + " / " + F.wheelTitle(1));
    Test.assertMessage("80".equals(wheelTxt(80.0, 0, false, false)) && "22.5".equals(wheelTxt(22.5, 0, false, false)) && "12".equals(wheelTxt(12, 1, false, false)), "the labels as the set screen's");
    // VERIFY (Picker.initialize): the Picker can be made without being shown (its options: :title, :pattern, :defaults)
    Test.assertMessage(wheelPicker(F, 0, P) != null, "the weight Picker is made");
    // accepted: E_SETVAL, the focus kept; the limits of the buttons
    F.handle(E_SETVAL, now, [0, 102.5]);
    Test.assertMessage(F.kg == 102.5 && F.focus == 0 && F.scr == S_SET && F.sets.size() == 0, "102.5 kg taken, focus on the weight, nothing logged");
    F.handle(E_SETVAL, now, [0, 9999.0]); Test.assertMessage(F.kg == KG_MAX, "clamped to KG_MAX");
    F.handle(E_SETVAL, now, [0, -5.0]); Test.assertMessage(F.kg == 0.0, "clamped to 0");
    F.handle(E_SETVAL, now, [0, 21]);
    var W2 = wheelFactory(F, 0, P), k2 = wheelStart(F, W2);
    Test.assertMessage(F.kg == 21.0 && W2.getSize() == 202 && fltOf(W2.getValue(k2)) == 21.0 && fltOf(W2.getValue(k2 - 1)) == 20.0 && fltOf(W2.getValue(k2 + 1)) == 22.5, "21 kg (a Number) taken, off the grid: its own place");
    F.handle(E_UP, now, null); Test.assertMessage(F.kg == 23.5, "the buttons go on from it");
    // the reps wheel: 1 .. 100, opened on the reps now; cancel = no event at all
    F.handle(E_FOCUS, now, 1);
    Test.assertMessage(F.focus == 1 && F.wheelOn() == 1, "a tap on the reps: the reps wheel");
    var R = wheelFactory(F, 1, P), r0 = wheelStart(F, R);
    Test.assertMessage(R.getSize() == REPS_MAX && numOf(R.getValue(0)) == 1 && numOf(R.getValue(99)) == 100 && r0 == 9 && numOf(R.getValue(r0)) == 10, "1 .. 100, opened on 10 (index 9), got " + r0);
    F.handle(E_SETVAL, now, [1, 12]);
    Test.assertMessage(F.reps == 12 && F.kg == 23.5 && F.focus == 1, "12 reps, the weight untouched, focus on the reps");
    F.handle(E_SETVAL, now, [1, 999]); Test.assertMessage(F.reps == REPS_MAX, "clamped to REPS_MAX");
    F.handle(E_SETVAL, now, null); F.handle(E_SETVAL, now, [1]); F.handle(E_SETVAL, now, [1, null]);
    Test.assertMessage(F.reps == REPS_MAX && F.kg == 23.5, "a broken event changes nothing");
    // bodyweight: "+kg", 0 = BW
    var B = WheelKit.set("pull");
    Test.assertMessage("pull".equals(strOf(B.curEx()["id"])) && "Pull-ups · +kg".equals(B.wheelTitle(0)), "bodyweight: " + B.wheelTitle(0));
    var BW = wheelFactory(B, 0, P);
    Test.assertMessage(BW.bw && "BW".equals(wheelTxt(BW.getValue(0), 0, true, false)) && BW.getDrawable(0, true) != null, "BW at 0");
    // timed: any tap is the seconds, 5 .. 600 in 5
    var T = WheelKit.set("plank");
    T.handle(E_FOCUS, now, 0);
    Test.assertMessage(T.isTime(T.curEx()) && T.focus == 1 && T.wheelOn() == 1 && "Seconds".equals(T.wheelTitle(1)), "timed: the seconds");
    var TS = wheelFactory(T, 1, P), t0 = wheelStart(T, TS);
    Test.assertMessage(TS.getSize() == SEC_MAX / SEC_STEP && numOf(TS.getValue(0)) == SEC_STEP && numOf(TS.getValue(t0)) == T.reps, "5 .. 600, opened on the seconds now (" + T.reps + ")");
    Test.assertMessage("1:30".equals(wheelTxt(90, 1, false, true)), "seconds as a clock");
    T.handle(E_SETVAL, now, [1, 9999]); Test.assertMessage(T.reps == SEC_MAX, "clamped to SEC_MAX");
    // no wheel off the set screen; E_SETVAL there does nothing
    F.handle(E_BACK, now, null);
    Test.assertMessage(F.scr == S_PICK && F.wheelOn() == -1, "the exercise list: no wheel");
    F.handle(E_SETVAL, now, [0, 50.0]); Test.assertMessage(F.kg == 23.5, "E_SETVAL off the set screen: nothing");
    // Nav: while the wheel is open sync() switches nothing (the exercise list would get its menu otherwise)
    var A = new NavKit.App(F), N = new Nav(A, F, null, null);
    Test.assertMessage(N.isNative() && N.menu == null, "the list would be native");
    N.wheel = 0; N.sync();
    Test.assertMessage(N.menu == null, "the wheel open: Nav.sync leaves the stack alone");
    // an accept right after the wheel opened is dropped (the wheel stays); a close with no wheel open does nothing (popView not reached)
    var S2 = WheelKit.set("bench"), N2 = new Nav(new NavKit.App(S2), S2, null, null), del = new WheelDel(N2, 0);
    N2.wheel = 0; N2.wheelMs = System.getTimer();
    Test.assertMessage(del.onAccept([50.0]) && N2.wheel == 0 && S2.kg == 75.0, "an accept within NAV_GUARD_MS: dropped");
    N2.wheel = -1;
    Test.assertMessage(del.onCancel() && del.onAccept([50.0]) && S2.kg == 75.0 && N2.wheel == -1, "no wheel open: nothing");
    N2.openWheel(-1);
    Test.assertMessage(N2.wheel == -1, "column -1: no wheel");
    return true;
}

// 1.14.2 (the owner 18.12. 12:47): every exercise starts on the weight and reps last used for it (Flow.prefillOf / lastUsed): in a
// session its previous set, else the last set of its last session ("ls", an old setup: the last of "s"), also in a workout row; only an
// exercise never done takes the row's numbers or the start value; a finished session (paired or not) is the next start at once
(:test)
function wheelStartsLast(logger as Logger) as Boolean {
    var now = 1700000000;
    var F = WheelKit.set("bench");
    Test.assertMessage(F.kg == 75.0 && F.reps == 10, "Bench press: last time's last set (75 x 10), not its first (80 x 8)");
    F.handle(E_SETVAL, now, [0, 82.5]); F.handle(E_SETVAL, now, [1, 6]); F.handle(E_DONE, now + 10, null);
    if (F.flash != null) { F.handle(E_TAP, now + 11, null); }
    F.handle(E_TAP, now + 12, null);
    Test.assertMessage(F.scr == S_SET && F.setNo() == 2 && F.kg == 82.5 && F.reps == 6, "set 2: the set just done");
    var lu = F.lastUsed({ "s" => [[50, 5], [55, 4]] } as Dictionary);
    Test.assertMessage(lu != null && fltOf((lu as Array)[0]) == 55.0 && numOf((lu as Array)[1]) == 4, "no ls: the last of s");
    Test.assertMessage(F.lastUsed({ "id" => "x" } as Dictionary) == null, "never done: none");
    var lx = F.lastUsed({ "s" => [[60, 10]], "ls" => [72.5, 6] } as Dictionary);
    Test.assertMessage(lx != null && fltOf((lx as Array)[0]) == 72.5 && numOf((lx as Array)[1]) == 6, "ls first");
    // more than 6 sets: s keeps the first 6, ls the last
    var st = SmokeKit.smokeSetup(), ss = [] as Array;
    var ks = [60.0, 70.0, 80.0, 90.0, 95.0, 97.5, 100.0] as Array<Float>;
    for (var i = 0; i < ks.size(); i++) { ss.add({ "ex" => "bench", "kg" => ks[i], "reps" => 3 } as Dictionary); }
    keepLast(st, { "start" => 5, "sets" => ss } as Dictionary);
    var b0 = (st["ex"] as Array)[0] as Dictionary, bl = b0["ls"] as Array;
    Test.assertMessage((b0["s"] as Array).size() == 6 && fltOf(bl[0]) == 100.0 && numOf(bl[1]) == 3, "keepLast: ls = the 7th set");
    // a workout row: the last used numbers win (Push day: bench 10 x 8 at 102.5); never done: the row's
    var W = new Flow(SmokeKit.smokeSetup(), true, [], null, "kraft", null, null, null);
    W.handle(E_ITEM, now, W.homeItems().indexOf("kraft"));
    var wi = W.listItems().indexOf("Push day with a very long name");
    Test.assertMessage(wi >= 0, "Push day listed");
    W.handle(E_ITEM, now, wi);
    Test.assertMessage(W.scr == S_SET && "bench".equals(strOf(W.curEx()["id"])) && W.kg == 75.0 && W.reps == 10, "Push day's bench: 75 x 10 (last used), not 102.5 x 8");
    var G = new Flow(SmokeKit.smokeSetup(), true, [], null, "kraft", null, null, null);
    G.handle(E_ITEM, now, G.homeItems().indexOf("kraft"));
    G.handle(E_ITEM, now, G.listItems().indexOf("Leg day"));
    Test.assertMessage(G.scr == S_SET && "squat".equals(strOf(G.curEx()["id"])) && G.kg == 100.0 && G.reps == 5, "Leg day's squat, never done: the row's 100 x 5");
    // never done, free: the start values
    var N = WheelKit.set("squat");
    Test.assertMessage("squat".equals(strOf(N.curEx()["id"])) && N.kg == 20.0 && N.reps == 8, "squat never done: 20 x 8");
    // a session finished not paired: queued, the next session starts on its last set; the server's older setup does not undo it
    var O = new Flow(SmokeKit.smokeSetup(), false, [], null, "kraft", null, null, null);
    O.handle(E_ITEM, now, O.homeItems().indexOf("kraft")); O.handle(E_ITEM, now, 1); SmokeKit.pickEx(O, "bench", now);
    O.handle(E_SETVAL, now, [0, 90.0]); O.handle(E_SETVAL, now, [1, 4]); O.handle(E_DONE, now + 10, null);
    if (O.flash != null) { O.handle(E_TAP, now + 11, null); }
    O.handle(E_MENU, now + 20, null);
    O.handle(E_ITEM, now + 20, O.menu.indexOf(M_FIN));
    Test.assertMessage(O.scr == S_SUM && O.queue.size() == 1, "finished, queued (not paired)");
    O.setSetup(SmokeKit.smokeSetup());
    var ol = ((O.setup["ex"] as Array)[0] as Dictionary)["ls"] as Array;
    Test.assertMessage(fltOf(ol[0]) == 90.0 && numOf(ol[1]) == 4, "the queued session over the server's setup");
    var lo = O.lastUsed((O.setup["ex"] as Array)[0] as Dictionary) as Array;
    Test.assertMessage(fltOf(lo[0]) == 90.0 && numOf(lo[1]) == 4, "the next session starts on 90 x 4");
    return true;
}
