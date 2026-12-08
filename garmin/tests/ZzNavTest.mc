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
    var NS = NavKit.show(S, "smode"); NavKit.pick(NS, 0);
    var NP = NavKit.show(S, "pick");
    Test.assertMessage(S.scr == S_PICK && !NP.keyOf().equals(NS.keyOf()), "another screen, another menu");
    NavKit.pick(NP, 0);
    Test.assertMessage(S.scr == S_SET, "pick: an exercise");
    S.handle(E_DONE, now, null); S.handle(E_BACK, now + 5, null);
    if (S.scr != S_PICK) { S.handle(E_BACK, now + 6, null); }
    var NP2 = NavKit.show(S, "pick with a set");
    (NP2.mdel as MenuDel).onBack();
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
    Test.assertMessage(M.menu.size() == 4 && M_HIST.equals(M.menu[0]) && M_SYNC.equals(M.menu[1]) && M_CONN.equals(M.menu[2]) && M_REPAIR.equals(M.menu[3]), "paired: History, Sync now, Connected, Pair again");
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
    // the trainer: the trainers found (a row added while shown: patch), the chooser's three steps
    var U = NavKit.flow("run"); U.handle(E_ITEM, now, U.homeItems().indexOf("trainer"));
    U.handle(E_BLE, now, { "k" => "found", "list" => [{ "name" => "KICKR CORE 2", "ftms" => true, "rssi" => -50 }] });
    var NU = NavKit.show(U, "tscan"), c0 = NU.count;
    U.handle(E_BLE, now, { "k" => "found", "list" => [{ "name" => "KICKR CORE 2", "ftms" => true, "rssi" => -50 }, { "name" => "Assioma DUO", "cps" => true, "rssi" => -60 }] });
    NU.patch();
    Test.assertMessage(NU.count == NU.rows() && NU.count >= c0, "tscan: the rows follow the trainers found (" + c0 + " -> " + NU.count + ")");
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
