// 1.14.5 (the owner 22.12.: the headphones said "lap 6, 20 seconds" when the round was over; at the START of a round he wants to know what
// comes): the round cues on the watch's own Flow. The decision functions (roundCue, preCue), THE cue table (cueVibe, cueTone, cueTone0),
// the trainer's 30 / 15 ridden second by second (each step's cue, the 3-2-1, the card and its content, a key puts it away and still acts,
// the end), strength's rest (3-2-1, the next set's cue, the marked lines) and the setting in History & settings. The twin:
// tools/watchcue-test.mjs. Only in test builds ((:test), monkey.jungle). No name is declared twice in one function (Monkey C has no
// block scope for var).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Test;

(:test)
module CueKit {
    var dc = null;
    var pal = null;
    function draw(F as Flow, now as Number) as Void {
        if (dc == null) { dc = SmokeKit.smokeDc(); pal = new Palette(); }
        Draw.screen(dc as Dc, F, pal as Palette, now, null);
    }
    // a trainer ride on the built-in 30 / 15 (FTP 250) at ride second 0, Round cues m
    function ride(m as Number, now as Number) as Flow {
        var F = new Flow(null, true, [], null, "trainer", null, null, null);
        var W = newWk(wkFallback(250));
        F.wk = W; F.wkSum = W; F.tr = new TRide(now, 100); F.scr = S_TREC; F.rcm = m;
        return F;
    }
    // the ride second where step i starts
    function at(W as TWork, i as Number) as Number {
        var s = 0;
        for (var k = 0; k < i; k++) { s += W.dur[k]; }
        return s;
    }
    // the hard step of rep r (1-based) in set st (1-based)
    function rep(W as TWork, st as Number, r as Number) as Number {
        for (var i = 0; i < W.dur.size(); i++) { var p = W.posOf(i); if (W.hard[i] && p[0] == r - 1 && p[2] == st - 1) { return i; } }
        return -1;
    }
    // n seconds of the ride (one tick each); the cues of the last second
    function secs(F as Flow, n as Number) as Array<Number> {
        var R = F.tr as TRide;
        for (var k = 0; k < n; k++) { F.cues = [] as Array<Number>; F.handle(E_TICK, R.ts + 1, System.getTimer()); }
        return F.cues;
    }
    // the cue (or -1) of the last second
    function last(c as Array<Number>) as Number { return c.size() > 0 ? c[c.size() - 1] : -1; }
}

// roundCue: the kind's cue, nothing without a change, Off silences the rounds, the end cues always
(:test)
function cueDecide(logger as Logger) as Boolean {
    Test.assertMessage(roundCue(3, 4, RK_WORK, RC_TV) == C_WORK && roundCue(3, 4, RK_REST, RC_TV) == C_RECOV && roundCue(3, 4, RK_LAST, RC_TV) == C_LASTR && roundCue(3, 4, RK_DONE, RC_TV) == C_FIN, "Tone + vibration");
    Test.assertMessage(roundCue(3, 4, RK_WORK, RC_VIB) == C_WORK && roundCue(3, 4, RK_REST, RC_VIB) == C_RECOV, "Vibration only: the same cues (no tone)");
    Test.assertMessage(roundCue(3, 4, RK_WORK, RC_OFF) == -1 && roundCue(3, 4, RK_LAST, RC_OFF) == -1 && roundCue(3, 4, RK_DONE, RC_OFF) == C_FIN, "Off: only the end");
    Test.assertMessage(roundCue(4, 4, RK_WORK, RC_TV) == -1, "the same step: nothing");
    return true;
}

// preCue: 3-2-1 before a step longer than PRE_LONG s ends, only the 1 up to PRE_LONG s, none for PRE_MIN s or less or with Off
(:test)
function cuePre(logger as Logger) as Boolean {
    Test.assertMessage(preCue(30, 4, RC_TV) == -1 && preCue(30, 3, RC_TV) == C_PRE && preCue(30, 2, RC_TV) == C_PRE && preCue(30, 1, RC_TV) == C_PRE && preCue(30, 0, RC_TV) == -1, "30 s: 3, 2, 1");
    Test.assertMessage(preCue(15, 3, RC_TV) == -1 && preCue(15, 2, RC_TV) == -1 && preCue(15, 1, RC_TV) == C_PRE, "15 s: only the 1");
    Test.assertMessage(preCue(20, 2, RC_TV) == -1 && preCue(21, 2, RC_TV) == C_PRE, "the border: PRE_LONG");
    Test.assertMessage(preCue(5, 1, RC_TV) == -1 && preCue(6, 1, RC_TV) == C_PRE, "the border: PRE_MIN");
    Test.assertMessage(preCue(90, 1, RC_VIB) == C_PRE && preCue(90, 1, RC_OFF) == -1, "Vibration only ticks, Off does not");
    return true;
}

// THE cue table: work a strong double, the last round work + one pulse, recovery one soft, a tone exactly where a built-in one is
(:test)
function cueTable(logger as Logger) as Boolean {
    var w = cueVibe(C_WORK), l = cueVibe(C_LASTR), r = cueVibe(C_RECOV), p = cueVibe(C_PRE);
    Test.assertMessage(w.size() == 6 && w[0] == 100 && w[4] == 100, "work: two strong pulses");
    Test.assertMessage(l.size() == w.size() + 4 && l[0] == w[0] && l[8] == 100, "the last round: work + one pulse");
    Test.assertMessage(r.size() == 2 && r[0] <= 60, "recovery: one soft pulse");
    Test.assertMessage(p.size() == 2 && p[1] <= 50, "the tick: short");
    var tw = cueTone(C_WORK), tr = cueTone(C_RECOV), tl = cueTone(C_LASTR);
    Test.assertMessage(tw[0] < tw[2] && tw[2] < tw[4] && tr[0] > tr[2] && tr[2] > tr[4] && tl.size() == tw.size() + 2, "work rises, recovery falls, the last round one note more");
    var cs = [C_WORK, C_RECOV, C_LASTR, C_PRE, C_FIN, C_HOLD, C_SET, C_PR, C_DONE, C_TICK] as Array<Number>;
    for (var i = 0; i < cs.size(); i++) {
        var v = cueVibe(cs[i]), t = cueTone(cs[i]);
        Test.assertMessage(v.size() >= 2 && v.size() % 2 == 0 && t.size() % 2 == 0, "cue " + cs[i] + ": pairs");
        Test.assertMessage((t.size() > 0) == (cueTone0(cs[i]) > 0), "cue " + cs[i] + ": a built-in tone exactly when it has a tone");
    }
    Test.assertMessage(cueTone(C_SET).size() == 0 && cueVibe(C_SET)[1] == 150, "the old cues: their vibration, no tone");
    return true;
}

// the trainer: every step's start cues its kind and shows the card CARD_S s (its content); the 3-2-1; a key puts it away and still acts; the end
(:test)
function cueCard(logger as Logger) as Boolean {
    var now = 1700000000, F = CueKit.ride(RC_TV, now), W = F.wk as TWork, R = F.tr as TRide;
    var c = CueKit.secs(F, W.dur[0]);
    Test.assertMessage(W.i == 1 && CueKit.last(c) == C_RECOV && F.cardOn(R.ts) && F.rcI == 1, "warm-up -> build: recovery, the card");
    CueKit.draw(F, R.ts);
    var r7 = CueKit.rep(W, 1, 7), s7 = CueKit.at(W, r7);
    CueKit.secs(F, s7 - 2 - R.t);
    c = CueKit.secs(F, 1);
    Test.assertMessage(CueKit.last(c) == C_PRE, "the 15 s float: one tick at 1 s");
    c = CueKit.secs(F, 1);
    Test.assertMessage(W.i == r7 && R.t == s7 && CueKit.last(c) == C_WORK && F.cardOn(R.ts), "round 7: work, the card");
    var q = F.roundCard(W, r7);
    Test.assertMessage("ROUND 7 OF 13|ROUND 7/13".equals(q[0]) && "0:30".equals(q[1]) && "370 W".equals(q[2]) && "then 0:15, 125 W|0:15, 125 W|then 0:15".equals(q[3]) && (q[4] as Number) == RK_WORK, "round 7's card: " + q[0] + " / " + q[3]);
    var qr = F.roundCard(W, r7 + 1);
    Test.assertMessage("RECOVER".equals(qr[0]) && "125 W".equals(qr[2]) && "next: round 8 of 13|next: 8/13".equals(qr[3]), "the float's card: " + qr[3]);
    var ql = F.roundCard(W, CueKit.rep(W, 3, 13));
    Test.assertMessage("LAST ROUND".equals(ql[0]) && (ql[4] as Number) == RK_LAST, "the last round's card");
    CueKit.draw(F, R.ts);
    CueKit.secs(F, CARD_S - 1);
    Test.assertMessage(F.cardOn(R.ts), "still on");
    CueKit.secs(F, 1);
    Test.assertMessage(!F.cardOn(R.ts) && F.rcU == 0, "gone after CARD_S s");
    c = CueKit.secs(F, 30 - CARD_S - 4);
    var pre = 0;
    for (var k = 0; k < 3; k++) { c = CueKit.secs(F, 1); if (CueKit.last(c) == C_PRE) { pre++; } }
    Test.assertMessage(pre == 3, "3-2-1 before the 30 s ends");
    c = CueKit.secs(F, 1);
    Test.assertMessage(CueKit.last(c) == C_RECOV && F.cardOn(R.ts), "the float: recovery, its card");
    var pg = R.pg;
    F.handle(E_DOWN, R.ts, null);
    Test.assertMessage(!F.cardOn(R.ts) && R.pg != pg, "DOWN puts the card away and still pages");
    CueKit.secs(F, 15);
    F.handle(E_START, R.ts, null);
    Test.assertMessage(F.scr == S_PAUSE && !F.cardOn(R.ts), "START puts it away and pauses");
    F.handle(E_BACK, R.ts, null); // BACK on the pause list = Resume
    Test.assertMessage(F.scr == S_TREC && R.st == RS_RUN, "resumed");
    var laps = R.lapN;
    var nEnd = W.tot - R.t + 1, fin = false;
    for (var s2 = 0; s2 < nEnd && !fin; s2++) { c = CueKit.secs(F, 1); if (c.indexOf(C_FIN) >= 0) { fin = true; } }
    Test.assertMessage(F.wk == null && fin && R.lapN > laps, "the end: C_FIN; the laps stay");
    var O = CueKit.ride(RC_OFF, now), WO = O.wk as TWork;
    c = CueKit.secs(O, WO.dur[0]);
    Test.assertMessage(c.size() == 0 && O.cardOn((O.tr as TRide).ts), "Off: no cue, the card anyway");
    return true;
}

// strength (the standard One-arm push-up): the rest's 3-2-1, the next set's cue (the item's last set: C_LASTR), the marked lines; Round cues in the menu
(:test)
function cueStrength(logger as Logger) as Boolean {
    var now = 1700000000, F = OneArmKit.start("std-oapush", now), ticks = 0;
    F.handle(E_DONE, now, null);
    Test.assertMessage(F.scr == S_REST && F.restLen == 60, "push-ups: rest 60 s");
    for (var k = 1; k <= 60; k++) { F.cues = [] as Array<Number>; F.handle(E_TICK, now + k, System.getTimer()); if (F.cues.indexOf(C_PRE) >= 0) { ticks++; } if (k == 60) { Test.assertMessage(F.cues.indexOf(C_LASTR) >= 0, "SET 2 OF 2: the last set"); } }
    Test.assertMessage(ticks == 3 && F.scr == S_SET && F.setNo() == 2, "3-2-1, then the second set");
    Test.assertMessage(F.markOn(now + 60) && !F.sfN, "SET marked");
    OneArmKit.draw(F, now + 60);
    F.handle(E_TAP, now + 61, null);
    Test.assertMessage(!F.markOn(now + 61), "a tap puts the marks away");
    now += 100;
    F.handle(E_DONE, now, null);
    for (var j = 1; j <= 60; j++) { F.cues = [] as Array<Number>; F.handle(E_TICK, now + j, System.getTimer()); }
    Test.assertMessage("oapu_hold_r".equals(strOf(F.curEx()["id"])) && F.cues.indexOf(C_WORK) >= 0 && F.sfN, "the right arm's hold: work, its name marked");
    OneArmKit.draw(F, now + 60);
    // History & settings: Round cues
    var M = new Flow(null, true, [], null, "run", null, null, null);
    M.handle(E_MENU, now, null);
    Test.assertMessage(M.scr == S_MENU && M_CUES.equals(M.menu[1]) && M.rcm == RC_TV, "Round cues below History, Tone + vibration");
    M.handle(E_ITEM, now, 1);
    Test.assertMessage(M.rcm == RC_VIB && M.scr == S_MENU && M.cues.indexOf(C_WORK) >= 0, "Vibration only, felt at once");
    M.handle(E_ITEM, now, 1); M.handle(E_ITEM, now, 1);
    Test.assertMessage(M.rcm == RC_TV, "Off, then Tone + vibration again");
    M.setRcm(RC_OFF);
    Test.assertMessage(M.rcm == RC_OFF, "from Storage");
    M.setRcm("x");
    Test.assertMessage(M.rcm == RC_TV, "anything else: the default");
    return true;
}
