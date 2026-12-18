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
    // a strength session on the set screen of exercise row i of the exercise list (SmokeKit.smokeSetup: 0 Bench press 80 x 8, 2 Pull-ups
    // (bodyweight), 3 Plank (timed, 90 s))
    function set(i as Number) as Flow {
        var F = new Flow(SmokeKit.smokeSetup(), true, [], null, "kraft", null, null, null), now = 1700000000;
        F.handle(E_ITEM, now, F.homeItems().indexOf("kraft"));
        F.handle(E_ITEM, now, 1); // Exercises
        F.handle(E_ITEM, now, i);
        return F;
    }
}

(:test)
function wheelSet(logger as Logger) as Boolean {
    var now = 1700000000, P = new Palette();
    var F = WheelKit.set(0);
    Test.assertMessage(F.scr == S_SET && "bench".equals(strOf(F.curEx()["id"])) && F.kg == 80.0 && F.reps == 8 && F.focus == 0, "the set screen: Bench press, 80 kg x 8, the weight focused");
    // the weight wheel: 0 .. 500 kg in 2.5, opened on 80
    F.handle(E_FOCUS, now, 0);
    Test.assertMessage(F.wheelOn() == 0, "a tap on the weight: the weight wheel");
    var W = wheelFactory(F, 0, P);
    Test.assertMessage(W.getSize() == 201, "201 weights, got " + W.getSize());
    Test.assertMessage(fltOf(W.getValue(0)) == 0.0 && fltOf(W.getValue(1)) == 2.5 && fltOf(W.getValue(200)) == 500.0, "0, 2.5 ... 500");
    Test.assertMessage(W.getValue(-1) == null && W.getValue(201) == null, "no value outside");
    var k0 = wheelStart(F, W);
    Test.assertMessage(k0 == 32 && fltOf(W.getValue(k0)) == 80.0, "opens on 80 kg (index 32), got " + k0);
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
    Test.assertMessage(R.getSize() == REPS_MAX && numOf(R.getValue(0)) == 1 && numOf(R.getValue(99)) == 100 && r0 == 7 && numOf(R.getValue(r0)) == 8, "1 .. 100, opened on 8 (index 7), got " + r0);
    F.handle(E_SETVAL, now, [1, 12]);
    Test.assertMessage(F.reps == 12 && F.kg == 23.5 && F.focus == 1, "12 reps, the weight untouched, focus on the reps");
    F.handle(E_SETVAL, now, [1, 999]); Test.assertMessage(F.reps == REPS_MAX, "clamped to REPS_MAX");
    F.handle(E_SETVAL, now, null); F.handle(E_SETVAL, now, [1]); F.handle(E_SETVAL, now, [1, null]);
    Test.assertMessage(F.reps == REPS_MAX && F.kg == 23.5, "a broken event changes nothing");
    // bodyweight: "+kg", 0 = BW
    var B = WheelKit.set(2);
    Test.assertMessage("pull".equals(strOf(B.curEx()["id"])) && "Pull-ups · +kg".equals(B.wheelTitle(0)), "bodyweight: " + B.wheelTitle(0));
    var BW = wheelFactory(B, 0, P);
    Test.assertMessage(BW.bw && "BW".equals(wheelTxt(BW.getValue(0), 0, true, false)) && BW.getDrawable(0, true) != null, "BW at 0");
    // timed: any tap is the seconds, 5 .. 600 in 5
    var T = WheelKit.set(3);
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
    var S2 = WheelKit.set(0), N2 = new Nav(new NavKit.App(S2), S2, null, null), del = new WheelDel(N2, 0);
    N2.wheel = 0; N2.wheelMs = System.getTimer();
    Test.assertMessage(del.onAccept([50.0]) && N2.wheel == 0 && S2.kg == 80.0, "an accept within NAV_GUARD_MS: dropped");
    N2.wheel = -1;
    Test.assertMessage(del.onCancel() && del.onAccept([50.0]) && S2.kg == 80.0 && N2.wheel == -1, "no wheel open: nothing");
    N2.openWheel(-1);
    Test.assertMessage(N2.wheel == -1, "column -1: no wheel");
    return true;
}
