// 1.14.0: the firmware's lists (Nav.mc). Every list screen is reached through Flow as the rider would, then Nav builds its CustomMenu:
// one RowItem per row, every row and the title / footer drawn into a screen-sized bitmap on this watch's fonts, a row chosen through
// MenuDel.onSelect (E_ITEM [index, ms]) and BACK through MenuDel.onBack (E_BACK). Nav.sync() (WatchUi.switchToView) is not called here:
// it needs a running app's view stack; nav.isNative() and the identity key it uses are checked instead.
// Only in test builds ((:test), monkey.jungle).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Test;
import Toybox.WatchUi;

(:test)
module NavKit {
    // what RideframeApp is for Nav: input() (the flow), guard() (counted: a row that throws fails the test), summary
    class App {
        var flow as Flow;
        var errs as Number = 0;
        var summary = { "pts" => 1245, "delta" => -120 };
        function initialize(f as Flow) { flow = f; }
        function input(ev as Number, arg) as Void { flow.handle(ev, 1700000000, arg); }
        function guard(where as String, ex) as Void { errs++; System.println("guard " + where); }
    }
    // the list on screen as the firmware would show it: built, every row drawn (focused and not), title and footer; returns the Nav
    function show(F as Flow, name as String) as Nav {
        var A = new NavKit.App(F), N = new Nav(A, F, null, null), dc = SmokeKit.smokeDc();
        Test.assertMessage(N.isNative(), name + ": a native list");
        N.build();
        var n = N.rows();
        Test.assertMessage(n > 0 && N.count == n && N.menu != null, name + ": " + n + " rows");
        for (var i = 0; i < n; i++) {
            (N.menu as WatchUi.CustomMenu).getItem(i); // VERIFY (Menu2.getItem): the item at index i
            N.drawRow(dc, i, i == F.sel);
            N.drawRow(dc, i, false);
            Test.assertMessage(Draw.labelOf(F, i).length() > 0, name + ": row " + i + " has a label");
        }
        N.drawHead(dc, false);
        N.drawHead(dc, true);
        Test.assertMessage(A.errs == 0, name + ": nothing threw");
        N.shownAt = System.getTimer() - NAV_GUARD_MS - 1; // past the select guard
        return N;
    }
    // row i chosen as the firmware reports it
    function pick(N as Nav, i as Number) as Void {
        var m = N.menu as WatchUi.CustomMenu, it = m.getItem(i);
        (N.mdel as MenuDel).onSelect(it as WatchUi.MenuItem);
    }
    function flow(last as String) as Flow { return new Flow(SmokeKit.smokeSetup(), true, [], Fields.defaultCfg(), last, null, null, null); }
}

(:test)
function navLists(logger as Logger) as Boolean {
    var now = 1700000000;
    // the start list (1.14.0, the owner 08.12.): the sports, More, History & settings last (set apart); a row chosen = its screen; BACK
    // on it = the app left (O_EXIT)
    var H = NavKit.flow("run"), N = NavKit.show(H, "home"), hk = H.homeItems();
    Test.assertMessage(hk.size() == 6 && hk[4].equals("more") && hk[5].equals(SET_ROW) && Draw.setRow(H, 5) && !Draw.setRow(H, 4), "home: four sports, More, History & settings");
    Test.assertMessage("RIDEFRAME".equals(Draw.titleOf(H, now)[0]) && SET_LAB.equals(Draw.labelOf(H, 5)) && "set".equals(Draw.iconOf(H, 5)), "home: the title, the settings row's label and gear");
    var Un = new Flow(SmokeKit.smokeSetup(), false, [], Fields.defaultCfg(), "run", null, null, null);
    Test.assertMessage(Un.scr == S_HOME && M_PAIR.equals(Draw.subOf(SmokeKit.smokeDc(), Un, 260, 5, now)), "not paired: the start list, the settings row says Pair with phone");
    NavKit.show(Un, "home (not paired)");
    NavKit.pick(N, H.homeItems().indexOf("kraft"));
    Test.assertMessage(H.scr == S_SMODE, "home: Strength chosen");
    var X = NavKit.flow("run"), NX = NavKit.show(X, "home");
    (NX.mdel as MenuDel).onBack();
    var ex = false;
    for (var i = 0; i < X.out.size(); i++) { if (numOf(X.out[i]["k"]) == O_EXIT) { ex = true; } }
    Test.assertMessage(ex, "BACK on the start list leaves the app");
    // the select guard: a row chosen right after the menu appeared is the key that opened it
    var Q = NavKit.flow("run"), NQ = NavKit.show(Q, "home");
    NQ.shownAt = System.getTimer(); NavKit.pick(NQ, 0);
    Test.assertMessage(Q.scr == S_HOME, "a select within NAV_GUARD_MS: dropped");
    // strength: the choice, the exercise list (a row = the set screen), END (BACK with sets), the menu
    var S = NavKit.flow("kraft"); S.handle(E_ITEM, now, S.homeItems().indexOf("kraft"));
    var NS = NavKit.show(S, "smode");
    Test.assertMessage(S.sel == SMODE_SEL && FREE_SESS.equals(Draw.labelOf(S, 0)) && FREE_ROW.equals(Draw.labelOf(S, 1)), "1.14.0: Free session first, the choice on Exercises");
    NavKit.pick(NS, 1);
    var NP = NavKit.show(S, "pick");
    Test.assertMessage(S.scr == S_PICK && !NP.keyOf().equals(NS.key), "another screen, another menu");
    // 1.14.3: the first step: Recent (smokeSetup recent ["bench"]) on top, then the groups with exercises (Legs squat, Back pull, Chest
    // bench + incline, Core plank); a group row opens its exercises in a new menu (Nav.keyOf has pgrp), BACK there = the groups on its row
    var pl = S.listItems();
    Test.assertMessage(S.pgrp == -1 && pl.size() == 5 && RECENT_LAB.equals(pl[0]) && "Legs".equals(pl[1]) && "Back".equals(pl[2]) && "Chest".equals(pl[3]) && "Core".equals(pl[4]), "1.14.3: Recent, then the groups");
    Test.assertMessage("EXERCISES".equals(Draw.titleOf(S, now)[0]) && "2 exercises".equals(Draw.subOf(SmokeKit.smokeDc(), S, 260, 3, now)), "1.14.3: the groups' title, a group's count");
    NavKit.pick(NP, 3);
    var NC = NavKit.show(S, "pick: Chest");
    Test.assertMessage(S.scr == S_PICK && S.pgrp == 3 && S.listItems().size() == 2 && !NC.keyOf().equals(NP.key) && "CHEST".equals(Draw.titleOf(S, now)[0]), "1.14.3: Chest, its own menu");
    (NC.mdel as MenuDel).onBack();
    Test.assertMessage(S.scr == S_PICK && S.pgrp == -1 && S.sel == 3, "1.14.3: BACK in a group: the groups, on Chest");
    NP = NavKit.show(S, "pick (back from Chest)");
    NavKit.pick(NP, 0);
    var NRC = NavKit.show(S, "pick: Recent");
    Test.assertMessage(S.pgrp == PG_RECENT && "Bench press".equals(S.listItems()[0]) && "RECENT".equals(Draw.titleOf(S, now)[0]), "1.14.3: Recent's exercises");
    NavKit.pick(NRC, 0);
    Test.assertMessage(S.scr == S_SET && "bench".equals(S.curEx()["id"]), "pick: an exercise");
    S.handle(E_DONE, now, null); S.handle(E_BACK, now + 5, null);
    if (S.scr != S_PICK) { S.handle(E_BACK, now + 6, null); }
    var NP2 = NavKit.show(S, "pick with a set");
    Test.assertMessage(S.pgrp == PG_RECENT && S.sel == 0, "1.14.3: after a set: Recent, on the exercise (one START picks it again)");
    (NP2.mdel as MenuDel).onBack();
    Test.assertMessage(S.scr == S_PICK && S.pgrp == -1, "1.14.3: BACK: the groups");
    var NGR = NavKit.show(S, "pick with a set: the groups");
    (NGR.mdel as MenuDel).onBack();
    var NE = NavKit.show(S, "end");
    Test.assertMessage(S.scr == S_END, "BACK with sets: END");
    NavKit.pick(NE, 0);
    Test.assertMessage(S.scr == S_PICK, "end: Keep training");
    (NP2.mdel as MenuDel).onFooter();
    Test.assertMessage(S.scr == S_MENU, "pick: the footer (touch) opens the menu");
    var NM = NavKit.show(S, "menu (training)");
    (NM.mdel as MenuDel).onBack();
    // History & settings (not training): History, Sync now, Connected, Pair again; the version under the list
    var M = NavKit.flow("run"); M.setAcct("Garmin Gary"); M.handle(E_ITEM, now, M.homeItems().indexOf(SET_ROW));
    var NMM = NavKit.show(M, "history & settings");
    Test.assertMessage(M.menu.size() == 5 && M_HIST.equals(M.menu[0]) && M_CUES.equals(M.menu[1]) && M_SYNC.equals(M.menu[2]) && M_CONN.equals(M.menu[3]) && M_REPAIR.equals(M.menu[4]), "paired: History, Round cues, Sync now, Connected, Pair again");
    var mf = Draw.footOf(M, new Palette(), now, null);
    Test.assertMessage(mf.size() == 1 && ((mf[0] as Array)[0] as String).find("v" + RF_VERSION) == 0, "the version under the list");
    (NMM.mdel as MenuDel).onBack();
    Test.assertMessage(M.scr == S_HOME && M.sel == M.homeItems().indexOf(SET_ROW), "BACK: the start list on its row");
    M.handle(E_MENU, now, null);
    Test.assertMessage("Garmin Gary".equals(Draw.subOf(SmokeKit.smokeDc(), M, 260, M.menu.indexOf(M_CONN), now)), "Connected: the account's name under it");
    // the run: the route choice, the pause list (Discard asks: a new menu for the confirm step)
    var R = NavKit.flow("run"); R.handle(E_ITEM, now, R.homeItems().indexOf("run")); R.handle(E_DOWN, now, null);
    if (R.scr == S_RPICK) { var NR = NavKit.show(R, "rpick"); (NR.mdel as MenuDel).onBack(); }
    for (var k = 0; k < 4 && R.scr != S_REC; k++) { R.handle(E_START, now, null); }
    R.msNow = 1000; R.handle(E_START, now + 60, null);
    var NZ = NavKit.show(R, "pause");
    var k0 = NZ.keyOf();
    R.msNow = 5000; NavKit.pick(NZ, 2);
    Test.assertMessage(R.scr == S_PAUSE && R.pzConf && !NZ.keyOf().equals(k0), "pause: Discard asks (a new menu: the key changed)");
    var NZ2 = NavKit.show(R, "pause confirm");
    (NZ2.mdel as MenuDel).onBack();
    Test.assertMessage(R.scr == S_PAUSE && !R.pzConf, "BACK on the confirm step: Keep");
    // more sports, history, today
    var O = NavKit.flow("run"); O.handle(E_ITEM, now, O.homeItems().indexOf("more"));
    if (O.scr == S_MORE && O.listItems().size() > 0) { NavKit.show(O, "more"); }
    var Y = NavKit.flow("run");
    Y.setHist([["run", "", 1700000000, 12081230, 1800, 5000, 150, 170, 0, 0, 400, 1, 0, 1, "a1"], ["trainer", "VO2 5x4", 1700090000, 12091800, 3600, 0, 140, 175, 220, 230, 800, 0, 0, 0, "a2"]]);
    Y.handle(E_ITEM, now, Y.homeItems().indexOf(SET_ROW));
    var NYS = NavKit.show(Y, "history & settings (history)");
    NavKit.pick(NYS, 0);
    var NY = NavKit.show(Y, "hist");
    NavKit.pick(NY, 1);
    Test.assertMessage(Y.scr == S_HDET, "hist: an entry's detail");
    var T = NavKit.flow("run");
    T.setToday({ "id" => "t1", "n" => "Tempo run", "sp" => "run", "min" => 40 }, [{ "id" => "s1", "n" => "Easy spin", "sp" => "ride", "min" => 30, "why" => "Fresh legs" }]);
    var NTH = NavKit.show(T, "home with today");
    Test.assertMessage(T.homeItems()[0].equals("run") && "Today · Tempo run".equals(Draw.subOf(SmokeKit.smokeDc(), T, 260, 0, now)), "today: Run carries it as its sub line");
    NavKit.pick(NTH, 0);
    Test.assertMessage(T.scr == S_TODAY, "Run: its choice");
    var NT = NavKit.show(T, "today");
    Test.assertMessage(T.listItems().size() == 2 && "Today's workout".equals(Draw.labelOf(T, 0)) && Draw.hotOf(T, 0) && "RUN".equals(Draw.titleOf(T, now)[0]), "Today's workout / Start, the first highlighted");
    NavKit.pick(NT, 0);
    Test.assertMessage(T.scr == S_READY && T.sp.equals("run"), "today: the workout starts its sport");
    // the trainer: 1.14.1 the choice first (Free ride picked: the trainer step), the trainers found (a row added while shown: patch),
    // BACK on the trainer's list: the choice again, Free ride focused; the chooser's three steps
    var U = NavKit.flow("run"); U.handle(E_ITEM, now, U.homeItems().indexOf("trainer"));
    Test.assertMessage(U.scr == S_TPICK && U.link.st == TL_OFF, "1.14.1: Indoor trainer: the choice first, the radio off");
    var NUP = NavKit.show(U, "tpick (first)");
    NavKit.pick(NUP, 0);
    Test.assertMessage(U.scr == S_TSCAN && U.tw == 0, "Free ride: the trainer step");
    U.handle(E_BLE, now, { "k" => "found", "list" => [{ "name" => "KICKR CORE 2", "ftms" => true, "rssi" => -50 }] });
    var NU = NavKit.show(U, "tscan"), c0 = NU.count;
    U.handle(E_BLE, now, { "k" => "found", "list" => [{ "name" => "KICKR CORE 2", "ftms" => true, "rssi" => -50 }, { "name" => "Assioma DUO", "cps" => true, "rssi" => -60 }] });
    NU.patch();
    Test.assertMessage(NU.count == NU.rows() && NU.count >= c0, "tscan: the rows follow the trainers found (" + c0 + " -> " + NU.count + ")");
    (NU.mdel as MenuDel).onBack();
    Test.assertMessage(U.scr == S_TPICK && U.tlev == 0 && U.sel == 0 && U.link.st == TL_OFF, "BACK on the trainer's list: the choice, Free ride focused, the radio off");
    for (var lv = 0; lv < 3; lv++) { var P = PerfKit.tpick(lv); var NK = NavKit.show(P, "tpick" + lv); (NK.mdel as MenuDel).onBack(); }
    // the outdoor ride's power meter step with meters found
    var W = NavKit.flow("ride"); W.handle(E_ITEM, now, W.homeItems().indexOf("ride"));
    W.handle(E_PBLE, now, { "k" => "found", "list" => [{ "name" => "Assioma DUO", "cps" => true, "rssi" => -60 }] });
    if (W.scr == S_PSCAN && W.pm.list.size() > 0) { NavKit.show(W, "pscan"); }
    // a screen that is no list stays FlowView's
    var V = TouchKit.run(), NV = new Nav(new NavKit.App(V), V, null, null);
    Test.assertMessage(!NV.isNative(), "a recording's data page: FlowView");
    return true;
}

// 1.14.0 (the owner 08.12.): Free session: one row starts the timed recording (S_KREC, out O_KREC); START = the pause list; Save asks once
// "What did you train?" as the firmware's own check list (Nav.buildAreas: a Menu2 of ToggleMenuItems, Done, Skip); BACK or Skip saves
// without areas; the queue gets { free: true, sets: [], areas: [keys] } (tools/watch-api.mjs validate takes it)
(:test)
function navAreas(logger as Logger) as Boolean {
    var now = 1700000000;
    var F = NavKit.flow("kraft"); F.handle(E_ITEM, now, F.homeItems().indexOf("kraft"));
    Test.assertMessage(F.scr == S_SMODE && F.sel == SMODE_SEL, "the choice, on Exercises");
    F.handle(E_ITEM, now, 0);
    var kr = false;
    for (var i = 0; i < F.out.size(); i++) { if (numOf(F.out[i]["k"]) == O_KREC) { kr = true; } }
    Test.assertMessage(F.scr == S_KREC && F.free && F.start == now && kr, "Free session: the timed recording at once (O_KREC)");
    F.handle(E_HR, now + 60, 120); F.handle(E_HR, now + 61, 140);
    F.handle(E_BACK, now + 100, null); F.handle(E_TAP, now + 100, null); F.handle(E_UP, now + 100, null);
    Test.assertMessage(F.scr == S_KREC, "BACK, a tap, UP: nothing");
    F.msNow = 1000; F.handle(E_START, now + 1200, null);
    Test.assertMessage(F.scr == S_PAUSE && F.pausedTime() == 1200, "START: the pause list, the time");
    F.msNow = 5000; F.handle(E_ITEM, now + 1300, [1, 5000]);
    Test.assertMessage(F.scr == S_AREAS && F.listItems().size() == 8 && AREA_DONE.equals(F.listItems()[6]) && AREA_SKIP.equals(F.listItems()[7]), "Save: What did you train?");
    var A = new NavKit.App(F), N = new Nav(A, F, null, null);
    Test.assertMessage(N.isNative(), "a native list");
    N.build();
    Test.assertMessage(N.menu instanceof WatchUi.Menu2 && !(N.menu instanceof WatchUi.CustomMenu) && N.count == 8, "a Menu2 (toggles), not a CustomMenu");
    var t0 = (N.menu as WatchUi.Menu2).getItem(0);
    Test.assertMessage(t0 instanceof WatchUi.ToggleMenuItem && !(t0 as WatchUi.ToggleMenuItem).isEnabled(), "Push: a toggle, off");
    N.shownAt = System.getTimer() - NAV_GUARD_MS - 1;
    var m = N.menu as WatchUi.Menu2;
    (N.mdel as MenuDel).onSelect(m.getItem(2) as WatchUi.MenuItem); (N.mdel as MenuDel).onSelect(m.getItem(3) as WatchUi.MenuItem);
    (N.mdel as MenuDel).onSelect(m.getItem(0) as WatchUi.MenuItem); (N.mdel as MenuDel).onSelect(m.getItem(0) as WatchUi.MenuItem);
    Test.assertMessage(F.scr == S_AREAS && F.areas == 12 && (m.getItem(2) as WatchUi.ToggleMenuItem).isEnabled() && !(m.getItem(0) as WatchUi.ToggleMenuItem).isEnabled(), "Legs, Core ticked; Push twice: off (areaSync)");
    (N.mdel as MenuDel).onSelect(m.getItem(6) as WatchUi.MenuItem);
    var q = F.queue[F.queue.size() - 1] as Dictionary, ar = q["areas"] as Array, su = F.sum as Dictionary;
    Test.assertMessage(F.scr == S_SUM && q["free"] == true && (q["sets"] as Array).size() == 0 && numOf(q["duration"]) == 1200 && ar.size() == 2 && "legs".equals(ar[0]) && "core".equals(ar[1]), "Done: queued free, no sets, the areas' keys");
    Test.assertMessage(q["hr"] instanceof Dictionary && numOf((q["hr"] as Dictionary)["max"]) == 140 && su["free"] == true && !F.free, "the heart rate; the summary");
    Draw.screen(SmokeKit.smokeDc(), F, new Palette(), now, null);
    F.handle(E_START, now + 1400, null);
    Test.assertMessage(F.scr == S_HOME, "DONE: the start list");
    // BACK on the question: saved, no areas
    var G = NavKit.flow("kraft"); G.handle(E_ITEM, now, G.homeItems().indexOf("kraft")); G.handle(E_ITEM, now, 0); G.handle(E_START, now + 90, null);
    G.msNow = 9000; G.handle(E_ITEM, now + 90, [1, 9000]); G.handle(E_ITEM, now + 90, 0);
    var NG = new Nav(new NavKit.App(G), G, null, null); NG.build(); NG.shownAt = System.getTimer() - NAV_GUARD_MS - 1;
    (NG.mdel as MenuDel).onBack();
    var qg = G.queue[G.queue.size() - 1] as Dictionary;
    Test.assertMessage(G.scr == S_SUM && qg["free"] == true && (qg["areas"] as Array).size() == 0, "BACK: saved without areas (Push ticked before is not kept)");
    // Discard on the pause list: nothing queued
    var D = NavKit.flow("kraft"); D.handle(E_ITEM, now, D.homeItems().indexOf("kraft")); D.handle(E_ITEM, now, 0); var dq = D.queue.size();
    D.handle(E_START, now + 30, null); D.msNow = 9000; D.handle(E_ITEM, now + 30, [2, 9000]); D.handle(E_ITEM, now + 30, [1, 9900]);
    Test.assertMessage(D.scr == S_HOME && D.queue.size() == dq && !D.free, "Discard: nothing queued");
    return true;
}
// 1.14.3: the group table, own exercises' groups (the server's "g", else Other), the groups in their fixed order, lateral raise's start
(:test)
function pickGroups(logger as Logger) as Boolean {
    var now = 1700000000;
    Test.assertMessage(EXG_ID.size() == EXG_G.size() && GROUPS.size() == G_OTHER + 1, "one group per table entry");
    Test.assertMessage(exGroup({ "id" => "lateral", "n" => "Lateral raise", "t" => "w" }) == 1 && exGroup({ "id" => "my1", "g" => "Legs" }) == 0, "exGroup: the table, the server's g");
    Test.assertMessage(exGroup({ "id" => "my2", "g" => "Full body" }) == G_OTHER && exGroup({ "id" => "bench", "g" => "Legs" }) == 3 && exGroup(null) == G_OTHER, "exGroup: else Other; the table wins");
    var st = { "ex" => [{ "id" => "lateral", "n" => "Lateral raise", "t" => "w" }, { "id" => "my1", "n" => "Sled push", "t" => "w", "g" => "Legs" }], "rest" => 90 } as Dictionary;
    var F = new Flow(st, true, [], null, "kraft", null, null, null);
    F.handle(E_ITEM, now, F.homeItems().indexOf("kraft")); F.handle(E_ITEM, now, 1);
    var l = F.listItems();
    Test.assertMessage(F.scr == S_PICK && l.size() == 2 && "Legs".equals(l[0]) && "Shoulders".equals(l[1]), "nothing recent: the groups only, in their order");
    F.handle(E_ITEM, now, 1);
    Test.assertMessage(F.pgrp == 1 && F.listItems().size() == 1 && "Lateral raise".equals(F.listItems()[0]), "Shoulders: Lateral raise");
    F.handle(E_ITEM, now, 0);
    Test.assertMessage(F.scr == S_SET && "lateral".equals(F.curEx()["id"]) && F.kg == 7.5 && F.reps == 12, "lateral raise never done: 7.5 x 12");
    return true;
}
