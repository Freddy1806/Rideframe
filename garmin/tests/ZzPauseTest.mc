// 1.13.2 (the owner on the fenix 8: "I cannot stop. I pressed every button"): the pause list in every mode, as the watch gets it. START
// pauses (S_REC, S_TREC, strength's rest) and opens one list: Resume / Save / Discard; Discard asks once (Keep / Discard). Four modes: an
// outdoor run, a trainer free ride, a trainer workout (the built-in 30 / 15), strength. Each check is a small function (the simulator's
// stack: see ZzSmokeTest.mc); every step is drawn by Draw.screen. KeyPad (FlowDelegate.mc): a key acts once, a late hold timer never
// swallows a short press. The twin: tools/watchflow-test.mjs (1.13.2 pause in every mode), tools/watchtouch-test.mjs (keyDown ... keyUp).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Test;

(:test)
module PauseKit {
    var dc = null;
    var pal = null;
    var t as Number = 1700000000;
    // one input at the next second, then the screen drawn
    function ev(F as Flow, e as Number, arg) as Void {
        if (dc == null) { dc = SmokeKit.smokeDc(); pal = new Palette(); }
        t++;
        F.handle(e, t, arg);
        Draw.screen(dc as Dc, F, pal as Palette, t, null);
    }
    // 1.14.1: the choice first (wk: DOWN to Training, then START down to the 30 / 15; else Free ride), then the trainer's link ready
    // (SmokeKit.smokeTrainer), then START until the ride runs
    function toRide(F as Flow, wk as Boolean) as Void {
        PauseKit.ev(F, E_ITEM, F.homeItems().indexOf("trainer"));
        if (wk) { PauseKit.ev(F, E_DOWN, null); PauseKit.ev(F, E_DOWN, null); } // 1.15.0: Route is between them
        for (var k = 0; k < 4 && F.scr == S_TPICK; k++) { PauseKit.ev(F, E_START, null); }
        Test.assertMessage(F.scr == S_TSCAN, "the choice made: the trainer step");
        SmokeKit.smokeTrainer(F, dc as Dc, pal as Palette, {} as Dictionary, t);
        for (var k2 = 0; k2 < 4 && F.scr != S_TREC; k2++) { PauseKit.ev(F, E_START, null); }
        for (var i = 0; i < 30; i++) { PauseKit.ev(F, E_TICK, System.getTimer()); }
    }
    // a flow recording in mode m: 0 an outdoor run (S_REC), 1 a trainer free ride, 2 a trainer workout (S_TREC), 3 strength (S_REST)
    function mode(m as Number) as Flow {
        var F = new Flow(SmokeKit.smokeSetup(), true, [], null, null, null, null, null);
        if (dc == null) { dc = SmokeKit.smokeDc(); pal = new Palette(); }
        if (m == 0) {
            PauseKit.ev(F, E_ITEM, F.homeItems().indexOf("run"));
            PauseKit.ev(F, E_START, null);
            for (var i = 0; i < 20; i++) { PauseKit.ev(F, E_SAMPLE, { "dt" => 1, "v" => 3.0, "dd" => 3.0, "hr" => 130 }); }
            Test.assertMessage(F.scr == S_REC && (F.rec as Rec).t > 0, "the run records");
        } else if (m == 3) {
            PauseKit.ev(F, E_ITEM, F.homeItems().indexOf("kraft"));
            PauseKit.ev(F, E_START, null);                    // Free: the exercise list
            PauseKit.ev(F, E_START, null);                    // 1.14.3: its first row, Recent (smokeSetup recent ["bench"])
            PauseKit.ev(F, E_START, null);                    // Recent's first exercise
            PauseKit.ev(F, E_DONE, null);                     // a set logged: the rest
            Test.assertMessage(F.scr == S_REST && F.sets.size() == 1, "strength: the rest after a set");
        } else {
            PauseKit.toRide(F, m == 2);
            Test.assertMessage(F.scr == S_TREC && (F.tr as TRide).t > 0 && (m == 2) == (F.wk != null), "the trainer rides (" + m + ")");
        }
        return F;
    }
    // where the recording is: running (outdoors, the trainer) or the rest (strength)
    function running(F as Flow, s0 as Number) as Boolean {
        if (F.scr != s0 || F.pzOn) { return false; }
        if (F.rec != null) { return (F.rec as Rec).st == RS_RUN; }
        if (F.tr != null) { return (F.tr as TRide).st == RS_RUN; }
        return F.start != 0;
    }
    // START: the pause list, Resume selected
    function paused(F as Flow) as Void {
        PauseKit.ev(F, E_START, null);
        var r = F.listItems();
        Test.assertMessage(F.scr == S_PAUSE && F.sel == 0 && r.size() == 3 && r[0].equals("Resume") && r[1].equals("Save") && r[2].equals("Discard"), "START: the pause list");
    }
    // START -> Resume (START on the selected row): it runs on, where it was
    function checkResume(m as Number) as Void {
        var F = PauseKit.mode(m), s0 = F.scr;
        PauseKit.paused(F);
        PauseKit.ev(F, E_START, null);
        Test.assertMessage(PauseKit.running(F, s0), "Resume (" + m + ")");
        PauseKit.paused(F);
        PauseKit.ev(F, E_BACK, null);
        Test.assertMessage(PauseKit.running(F, s0), "BACK = Resume (" + m + ")");
    }
    // START -> Save: the summary at once, with what goes to the phone
    function checkSave(m as Number) as Void {
        var F = PauseKit.mode(m);
        PauseKit.paused(F);
        PauseKit.ev(F, E_DOWN, null);
        PauseKit.ev(F, E_START, null);
        if (m == 0) { Test.assertMessage(F.scr == S_RSUM && F.rsum != null && F.out.size() > 1 && F.out[F.out.size() - 2]["k"] == O_SAVEACT, "Save: the run saved"); }
        else if (m == 3) { Test.assertMessage(F.scr == S_SUM && F.queue.size() == 1 && F.queue[0]["sets"] != null, "Save: the session saved"); }
        else { Test.assertMessage(F.scr == S_TSUM && F.tbody != null && F.tr == null, "Save: the ride saved with its upload (" + m + ")"); }
    }
    // START -> Discard -> Keep: still paused, on the list; BACK on the confirm step = Keep too
    function checkKeep(m as Number) as Void {
        var F = PauseKit.mode(m);
        PauseKit.paused(F);
        PauseKit.ev(F, E_ITEM, 2);
        Test.assertMessage(F.pzConf && F.sel == 0 && F.listItems()[0].equals("Keep") && F.listItems()[1].equals("Discard"), "Discard asks: Keep selected");
        PauseKit.ev(F, E_START, null);
        Test.assertMessage(F.scr == S_PAUSE && !F.pzConf && F.sel == 0, "Keep: the pause list again (" + m + ")");
        PauseKit.ev(F, E_ITEM, 2);
        PauseKit.ev(F, E_BACK, null);
        Test.assertMessage(F.scr == S_PAUSE && !F.pzConf, "BACK on the confirm step = Keep (" + m + ")");
    }
    // START -> Discard -> Discard: home, nothing saved
    function checkDiscard(m as Number) as Void {
        var F = PauseKit.mode(m);
        PauseKit.paused(F);
        PauseKit.ev(F, E_DOWN, null);
        PauseKit.ev(F, E_DOWN, null);
        PauseKit.ev(F, E_START, null);
        Test.assertMessage(F.pzConf, "Discard asks (" + m + ")");
        PauseKit.ev(F, E_DOWN, null);
        PauseKit.ev(F, E_START, null);
        Test.assertMessage(F.scr == S_HOME && F.rec == null && F.tr == null && F.start == 0 && F.queue.size() == 0 && F.rsum == null && F.tbody == null, "discarded (" + m + ")");
    }
}
(:test)
function pauseResume(logger as Logger) as Boolean { for (var m = 0; m < 4; m++) { PauseKit.checkResume(m); } return true; }
(:test)
function pauseSave(logger as Logger) as Boolean { for (var m = 0; m < 4; m++) { PauseKit.checkSave(m); } return true; }
(:test)
function pauseKeep(logger as Logger) as Boolean { for (var m = 0; m < 4; m++) { PauseKit.checkKeep(m); } return true; }
(:test)
function pauseDiscard(logger as Logger) as Boolean { for (var m = 0; m < 4; m++) { PauseKit.checkDiscard(m); } return true; }
(:test)
function pauseBackLap(logger as Logger) as Boolean { // BACK = lap outdoors (never ends anything); the trainer: nothing
    var F = PauseKit.mode(0), R = F.rec as Rec;
    // 1.13.4: a BACK while the lap banner shows only closes it (Flow.step, js the same), so each lap waits LAP_SECS for its banner to go
    // (1.13.3's test sent three BACKs one sample apart and got two laps: the test was wrong, not the flow)
    for (var i = 0; i < 3; i++) {
        PauseKit.ev(F, E_BACK, null);
        for (var k = 0; k <= LAP_SECS; k++) { PauseKit.ev(F, E_SAMPLE, { "dt" => 1, "v" => 3.0, "dd" => 3.0 }); }
        PauseKit.ev(F, E_TICK, System.getTimer());
    }
    Test.assertMessage(F.scr == S_REC && R.lapN == 3 && R.st == RS_RUN, "BACK: three laps, still recording");
    PauseKit.ev(F, E_BACK, null);
    PauseKit.ev(F, E_BACK, null);
    Test.assertMessage(R.lapN == 4 && F.flash == null, "a second BACK while the banner shows only closes it");
    PauseKit.ev(F, E_BACK, null);
    PauseKit.ev(F, E_START, null);
    Test.assertMessage(F.scr == S_PAUSE, "START right after a lap (its banner / page up) still pauses");
    var T = PauseKit.mode(1);
    PauseKit.ev(T, E_BACK, null);
    PauseKit.ev(T, E_MENU, null);
    Test.assertMessage(T.scr == S_TREC && T.tr != null && (T.tr as TRide).st == RS_RUN, "the trainer: BACK / BACK held do nothing");
    return true;
}
(:test)
function pauseTapGuard(logger as Logger) as Boolean { // taps within CONF_MS of the pause screen opening / changing step are dropped
    var F = PauseKit.mode(0);
    F.msNow = 5000;
    PauseKit.paused(F);
    PauseKit.ev(F, E_ITEM, [2, 5100]);                          // 1.14.0: Nav.select's E_ITEM [row, ms]
    Test.assertMessage(F.scr == S_PAUSE && !F.pzConf, "a tap 100 ms after it opened: dropped");
    F.msNow = 5000 + CONF_MS;                                   // RideframeApp.input sets it to the input's System.getTimer()
    PauseKit.ev(F, E_ITEM, [2, 5000 + CONF_MS]);
    Test.assertMessage(F.pzConf, "later: Discard asks");
    PauseKit.ev(F, E_ITEM, [1, 5000 + CONF_MS + 50]);
    Test.assertMessage(F.pzConf && F.rec != null, "a tap right after it asked: dropped (never discards by a double tap)");
    return true;
}
(:test)
function keyPadOnce(logger as Logger) as Boolean { // every press exactly once: on the press, as a hold, or on the release
    var K = new KeyPad();
    Test.assertMessage(keyNow(S_REC, K_START) && keyNow(S_TREC, K_START) && keyNow(S_REST, K_START) && keyNow(S_PAUSE, K_START) && !keyNow(S_SET, K_START), "keyNow: START");
    Test.assertMessage(keyNow(S_REC, K_BACK) && keyNow(S_TREC, K_BACK) && keyNow(S_PAUSE, K_BACK) && !keyNow(S_HOME, K_BACK) && !keyNow(S_REC, K_UP), "keyNow: BACK, UP");
    Test.assertMessage(K.down(K_START, 0, true) == E_START && K.due == 0, "START on the ride: at once, no hold timer");
    Test.assertMessage(K.down(K_START, 5, true) == -1, "the same key again before its release: nothing");
    Test.assertMessage(K.timer(900) == -1 && K.up(K_START) == -1, "no hold, nothing on the release");
    Test.assertMessage(K.down(K_BACK, 0, true) == E_BACK && K.timer(800) == -1 && K.up(K_BACK) == -1, "BACK on the ride: a lap, held: nothing");
    Test.assertMessage(K.up(K_UP) == -1, "a release without its press: nothing");
    return true;
}
(:test)
function keyPadLate(logger as Logger) as Boolean { // a late hold timer never swallows a short press
    var K = new KeyPad();
    Test.assertMessage(K.down(K_START, 0, false) == -1 && K.due == KEY_HOLD[K_START], "the set screen: START waits for its hold");
    Test.assertMessage(K.timer(900) == -1 && K.due == 900 + KEY_RECHECK, "the timer came 200 ms late: no hold, checked again");
    Test.assertMessage(K.up(K_START) == E_START, "the release queued behind it: a short press");
    K.down(K_START, 0, false);
    Test.assertMessage(K.timer(710) == E_START_HOLD && K.up(K_START) == -1, "on time: the hold, nothing on the release");
    K.down(K_UP, 0, false);
    Test.assertMessage(K.timer(510) == E_UP_HOLD && K.due == 510 + KEY_REP && K.timer(860) == E_UP_HOLD && K.up(K_UP) == -1, "UP held repeats");
    // on the ride: a short START whose hold timer fired late (the 1.13.1 bug) still pauses, exactly once
    var F = PauseKit.mode(0), e = K.down(K_START, 0, keyNow(F.scr, K_START));
    Test.assertMessage(K.timer(900) == -1 && K.up(K_START) == -1 && e == E_START, "START: one event, on the press");
    PauseKit.ev(F, e, null);
    Test.assertMessage(F.scr == S_PAUSE && F.pzOn, "paused");
    return true;
}
