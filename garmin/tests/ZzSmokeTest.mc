// 23.11.8: the on-device smoke walk (monkeyc -t, then the simulator's Run No Evil / Test): Flow driven by random buttons, touches,
// swipes and rows chosen (1.14.0: no wheel, no finger-following lists) on a set-up with worst-case names and numbers, plus scripted trips through the indoor trainer (a pretend FTMS trainer
// answering over E_BLE) and a run saved from the pause list, so every screen is drawn by Draw.screen on this watch's own fonts: TREC, PAUSE,
// TSUM and RSUM included. Fails when a screen it must reach was never drawn; a crash in Draw / Flow fails it too.
// Only in test builds: (:test) code is left out of every other build (monkey.jungle).
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Test;
import Toybox.Math;

// the walk's helpers, in a (:test) module: left out of other builds, and not taken for tests themselves (only module-level
// (:test) functions that take a Logger are)
(:test)
module SmokeKit {
    function smokeSetup() as Dictionary {
        var ex = [
            { "id" => "bench", "n" => "Bench press", "t" => "w", "s" => [[80, 8], [80, 8], [77.5, 7], [75, 10]], "b" => 85 },
            { "id" => "incline", "n" => "Incline bench press with a long name", "t" => "w", "s" => [[102.5, 6]], "b" => 105 },
            { "id" => "pull", "n" => "Pull-ups", "t" => "bw", "s" => [[0, 12], [10, 8]], "b" => 12 },
            { "id" => "plank", "n" => "Plank", "t" => "time", "s" => [[0, 90]], "b" => 90 },
            { "id" => "squat", "n" => "Squat", "t" => "w", "s" => [], "b" => 0 }
        ] as Array;
        return { "ex" => ex, "rest" => 90, "top" => ["bench", "incline", "pull", "plank", "squat"], "recent" => ["bench"],
            "workouts" => [{ "id" => "w1", "n" => "Push day with a very long name", "it" => [["bench", 10, 8, 102.5, 90], ["incline", 3, 6, 102.5, 120], ["plank", 2, 600, 0, 60]] },
                           { "id" => "w2", "n" => "Leg day", "it" => [["squat", 4, 5, 100, 120]] }] } as Dictionary;
    }
    // 1.14.3: on the exercise list, exercise id chosen through the steps (js tools/watchflow-test.mjs pk): out of a group first, then its
    // row in the first step (a workout's item), else its group's row and then its row
    function pickEx(F as Flow, id as String, now as Number) as Void {
        Test.assertMessage(F.scr == S_PICK, "pickEx " + id + ": on the exercise list");
        if (F.pgrp >= 0) { F.handle(E_BACK, now, null); }
        var l = F.exList(), i = exIndex(l, id), rows = F.pickRows(), k = -1;
        Test.assertMessage(i >= 0, "pickEx " + id + ": known");
        for (var a = 0; a < rows.size() && k < 0; a++) { if (rows[a][0] == i) { k = a; } }
        if (k < 0) {
            var g = exGroup(l[i]);
            for (var b = 0; b < rows.size() && k < 0; b++) { if (rows[b][0] == -1 - g) { k = b; } }
            Test.assertMessage(k >= 0, "pickEx " + id + ": its group");
            F.handle(E_ITEM, now, k);
            rows = F.pickRows(); k = -1;
            for (var c = 0; c < rows.size() && k < 0; c++) { if (rows[c][0] == i) { k = c; } }
        }
        Test.assertMessage(k >= 0, "pickEx " + id + ": its row");
        F.handle(E_ITEM, now, k);
    }
    function smokeDc() as Dc {
        var ds = System.getDeviceSettings();
        // VERIFY (Graphics.createBufferedBitmap, API 4.0): returns a reference; .get() is the bitmap
        var bb = Graphics.createBufferedBitmap({ :width => ds.screenWidth, :height => ds.screenHeight }).get() as BufferedBitmap;
        return bb.getDc();
    }
    // one event, then the screen drawn as the watch would; the screen is noted, the drawn rows checked (0 < y < 1)
    function smokeEv(F as Flow, dc as Dc, P as Palette, seen as Dictionary, ev as Number, now as Number, arg) as Void {
        F.handle(ev, now, arg);
        Draw.screen(dc, F, P, now, { "pts" => 1245, "delta" => -120 });
        seen[F.scr] = true;
        for (var i = 0; i < gRows.size(); i++) { var y = (gRows[i] as Array)[1] as Float; Test.assertMessage(y > 0.0 && y < 1.0, "row y " + y + " on screen " + F.scr); }
    }
    // 27.11.4: the trainer summary's pages: DOWN through all of them (wrapping), swipe up / down, UP, a tap (the next page); it stays there
    function smokeWalkSum(F as Flow, dc as Dc, P as Palette, seen as Dictionary, now as Number) as Void {
        var n = F.tsPages().size();
        for (var k = 0; k < n; k++) { SmokeKit.smokeEv(F, dc, P, seen, E_DOWN, now, null); }
        Test.assertMessage(F.scr == S_TSUM && F.sel % n == 0, "DOWN wraps to the first page");
        SmokeKit.smokeEv(F, dc, P, seen, E_SWIPE_UP, now, null);
        SmokeKit.smokeEv(F, dc, P, seen, E_SWIPE_DOWN, now, null);
        SmokeKit.smokeEv(F, dc, P, seen, E_UP, now, null);                     // wraps to the last page
        Test.assertMessage(F.sel % n == n - 1, "UP wraps to the last page");
        SmokeKit.smokeEv(F, dc, P, seen, E_TAP, now, null);
        Test.assertMessage(F.scr == S_TSUM && F.sel % n == 0, "a tap: the next page");
    }
    // the pretend FTMS trainer's answers until the link is ready (found, connected, every setup step done, control granted)
    function smokeTrainer(F as Flow, dc as Dc, P as Palette, seen as Dictionary, now as Number) as Void {
        var found = { "k" => "found", "list" => [{ "name" => "KICKR CORE 2 5A1F WITH A LONG NAME", "ftms" => true, "rssi" => -50 }, { "name" => "Assioma DUO", "cps" => true, "rssi" => -60 }] };
        SmokeKit.smokeEv(F, dc, P, seen, E_BLE, now, found);
        SmokeKit.smokeEv(F, dc, P, seen, E_START, now, null);                       // connect the first (FTMS first)
        SmokeKit.smokeEv(F, dc, P, seen, E_BLE, now, { "k" => "conn", "ftms" => true });
        for (var i = 0; i < 4; i++) { SmokeKit.smokeEv(F, dc, P, seen, E_BLE, now, { "k" => "done", "ok" => true }); }
        SmokeKit.smokeEv(F, dc, P, seen, E_BLE, now, { "k" => "ind", "ch" => "fcp", "v" => [0x80, 0x00, 0x01] });
        SmokeKit.smokeEv(F, dc, P, seen, E_BLE, now, { "k" => "ind", "ch" => "ibd", "v" => [0x44, 0x00, 0xE8, 0x03, 0xB4, 0x00, 0xC8, 0x04] }); // 90 rpm, 1224 W
    }
    // 1.12.1: every screen in must was drawn in this test
    function mustSee(seen as Dictionary, must as Array<Number>) as Void {
        for (var i = 0; i < must.size(); i++) { Test.assertMessage(seen[must[i]] == true, "screen " + must[i] + " never drawn"); }
    }
}
// 1.12.1 (Mac, 01.12.): smokeWalk split into one test per part. As one function it held ~58 locals; its frame under
// Draw's big pages (bigPage > bigPair > valIn > roomC > dn) overflowed the simulator's stack (Stack Overflow Error), not the app's
// own path. Each part now has its own screens it must draw (SmokeKit.mustSee); together the same list as before.
(:test)
function smokeWalkRandom(logger as Logger) as Boolean { // 1. random walks
    var dc = SmokeKit.smokeDc(), P = new Palette(), setup = SmokeKit.smokeSetup(), seen = {} as Dictionary, steps = 0;
    var evs = [E_UP, E_DOWN, E_START, E_START, E_START, E_BACK, E_TAP, E_ITEM, E_SCROLL, E_DONE, E_FOCUS, E_START_HOLD, E_TICK, E_HR, E_SWIPE_UP,
        E_SWIPE_DOWN, E_SWIPE_LEFT, E_SWIPE_RIGHT, E_UP_HOLD, E_DOWN_HOLD, E_MENU, E_ITEM, E_ITEM] as Array<Number>;
    var wm = 0; // the ms a tapped row carries (1.14.0: E_ITEM [i, ms], the pause screen's guard)
    // 1. random walks (buttons, taps, swipes, rows chosen as a bare index (Nav.select's E_ITEM [i, ms] half the time), E_SCROLL)
    for (var run = 0; run < 6; run++) {
        Math.srand(run * 7919 + 13);
        var F = new Flow(setup, true, [], null, null, null, null, null), now = 1700000000;
        for (var i = 0; i < 700; i++) {
            var ev = evs[Math.rand() % evs.size()], arg = null;
            if (ev == E_ITEM) { wm += 20 + Math.rand() % 800; arg = Math.rand() % 2 == 0 ? Math.rand() % 5 : [Math.rand() % 5, wm]; }
            else if (ev == E_SCROLL) { arg = (Math.rand() % 5) - 2; }
            else if (ev == E_FOCUS) { arg = Math.rand() % 2; }
            else if (ev == E_HR) { arg = 60 + Math.rand() % 140; }
            else if (ev == E_TICK) { arg = System.getTimer(); }
            now += 1 + Math.rand() % 20;
            SmokeKit.smokeEv(F, dc, P, seen, ev, now, arg);
            steps++;
        }
    }
    logger.debug("smokeWalkRandom steps " + steps + " screens seen " + seen.keys().toString());
    SmokeKit.mustSee(seen, [S_REST, S_MENU] as Array<Number>);
    return true;
}
(:test)
function smokeWalkTrainer(logger as Logger) as Boolean { // 2. indoor trainer, free ride
    var dc = SmokeKit.smokeDc(), P = new Palette(), setup = SmokeKit.smokeSetup(), seen = {} as Dictionary;
    // 2. the indoor trainer: ride, 1.14.0: the watt page's four buttons (E_ITEM WQ_ITEM + q; on another page nothing), every page (28.11.: DOWN pages, held UP = + one step), the pause list, Save
    var T = new Flow(setup, true, [], null, null, null, null, null), tn = 1700000000;
    T.setHrZones([100, 120, 140, 155, 170, 190]); // 27.11.4: the summary's zones (on the watch: the profile's, Health.mc bikeZones)
    SmokeKit.smokeEv(T, dc, P, seen, E_ITEM, tn, T.homeItems().indexOf("trainer"));
    // 1.14.1 (the owner: choose first, connect second): the choice first, no radio yet; Free ride (START): the trainer step, scanning
    Test.assertMessage(T.scr == S_TPICK && T.tlev == 0 && T.sel == 0 && T.link.st == TL_OFF, "1.14.1: the choice first, the radio off");
    SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null);
    Test.assertMessage(T.scr == S_TSCAN && T.tw == 0 && T.link.st == TL_SCAN, "Free ride chosen: the trainer step, the scan starts here");
    SmokeKit.smokeTrainer(T, dc, P, seen, tn);
    Test.assertMessage(T.scr == S_THR, "the trainer ready: on to the heart rate step by itself"); // VERIFY in the simulator: ready right after the control point answer (js: the same)
    // START until the ride runs: the heart rate step skipped (27.11.2), the ride with the choice
    for (var k = 0; k < 4 && T.scr != S_TREC; k++) { SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null); }
    Test.assertMessage(T.scr == S_TREC && T.wk == null, "the free ride started");
    for (var i = 0; i < 40; i++) {
        tn++;
        SmokeKit.smokeEv(T, dc, P, seen, E_TICK, tn, System.getTimer());
        if (i % 5 == 0 && T.scr == S_TREC) { SmokeKit.smokeEv(T, dc, P, seen, E_ITEM, tn, WQ_ITEM + (i / 5) % 4); } // the quarters exist on the ride only (on the pause list the row index would be clamped to Discard)
        if (i == 10 || i == 11) { SmokeKit.smokeEv(T, dc, P, seen, E_DOWN, tn, null); } // the watt page, the body page
        if (i == 12) { SmokeKit.smokeEv(T, dc, P, seen, E_SWIPE_UP, tn, null); }   // the stats page
        if (i == 13) { SmokeKit.smokeEv(T, dc, P, seen, E_UP, tn, null); SmokeKit.smokeEv(T, dc, P, seen, E_UP_HOLD, tn, null); SmokeKit.smokeEv(T, dc, P, seen, E_DOWN_HOLD, tn, null); }
        if (i == 14) { SmokeKit.smokeEv(T, dc, P, seen, E_TAP, tn, null); }        // 1.13.6: a tap on another page does nothing
        if (i == 20) { SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null); }      // pause: the pause list
        if (i == 24) { SmokeKit.smokeEv(T, dc, P, seen, E_BLE, tn, { "k" => "drop" }); }
        if (i == 28) { SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null); }      // Resume (selected)
    }
    SmokeKit.smokeEv(T, dc, P, seen, E_BACK, tn, null);                         // 1.13.2: BACK does nothing on the ride
    Test.assertMessage(T.scr == S_TREC && T.tr != null, "BACK on the ride: nothing");
    SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null);
    SmokeKit.smokeEv(T, dc, P, seen, E_ITEM, tn, 1);                            // Save
    // 27.11.4: the summary's pages (a free ride: overview, heart rate, power): DOWN, wrapping, swipes, UP, a tap; START done
    Test.assertMessage(T.scr == S_TSUM && T.tsPages().size() == 3, "a free ride's summary: three pages");
    SmokeKit.smokeWalkSum(T, dc, P, seen, tn);
    SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null);
    Test.assertMessage(T.scr == S_HOME, "START on the summary: done");
    logger.debug("smokeWalkTrainer screens seen " + seen.keys().toString());
    SmokeKit.mustSee(seen, [S_TPICK, S_TSCAN, S_THR, S_TREC, S_PAUSE, S_TSUM, S_HOME] as Array<Number>);
    return true;
}
(:test)
function smokeWalkWorkout(logger as Logger) as Boolean { // 2b. trainer workout 30 / 15
    var dc = SmokeKit.smokeDc(), P = new Palette(), setup = SmokeKit.smokeSetup(), seen = {} as Dictionary;
    // 2b. 28.11.: the built-in 30 / 15: every page of a workout ride (target, workout, body, stats), the warm-up ramp and a step of the sets
    var U = new Flow(setup, true, [], null, null, null, null, null), un = 1700000000;
    SmokeKit.smokeEv(U, dc, P, seen, E_ITEM, un, U.homeItems().indexOf("trainer"));
    // 1.14.1: the chooser first: Training (under Free ride), its only category (VO2max), the 30 / 15; BACK one step up; then the trainer
    var backed = false;
    for (var k = 0; k < 9 && U.scr == S_TPICK; k++) {
        if (U.tlev == 0 && U.sel == 0) { SmokeKit.smokeEv(U, dc, P, seen, E_DOWN, un, null); SmokeKit.smokeEv(U, dc, P, seen, E_DOWN, un, null); } // 1.15.0: Route is between them
        if (U.tlev == 2 && !backed) {
            backed = true;
            Test.assertMessage(U.tcat.equals("v") && U.listItems().size() == 1, "the built-in 30 / 15 under VO2max");
            SmokeKit.smokeEv(U, dc, P, seen, E_BACK, un, null);
            Test.assertMessage(U.scr == S_TPICK && U.tlev == 1 && U.sel == 0, "BACK: the categories, VO2max selected");
        }
        SmokeKit.smokeEv(U, dc, P, seen, E_START, un, null);
    }
    Test.assertMessage(backed && U.scr == S_TSCAN && U.tw > 0, "the workout chosen: the trainer step");
    // 1.14.1: BACK on the trainer's list: the choice again with the workout focused; START: the trainer step again (the choice kept)
    var tw0 = U.tw;
    SmokeKit.smokeEv(U, dc, P, seen, E_BACK, un, null);
    Test.assertMessage(U.scr == S_TPICK && U.tlev == 2 && U.tcat.equals("v") && U.sel == 0 && U.link.st == TL_OFF, "BACK: the choice, the 30 / 15 focused, the radio off");
    SmokeKit.smokeEv(U, dc, P, seen, E_START, un, null);
    Test.assertMessage(U.scr == S_TSCAN && U.tw == tw0, "the same workout, the trainer step again");
    SmokeKit.smokeTrainer(U, dc, P, seen, un);
    Test.assertMessage(U.scr == S_THR && U.tw == tw0, "the trainer ready: the heart rate step, the choice kept through the scan");
    SmokeKit.smokeEv(U, dc, P, seen, E_START, un, null);                        // no heart rate: SKIP, the ride
    Test.assertMessage(U.scr == S_TREC && U.wk != null && U.tPages().size() == 7, "a workout ride with seven pages (1.13.1: SKIP after the workout page; 1.14.0: the watt page second; 1.15.2: distance last)");
    // 1.14.0: the counters of the built-in 3 x 13 x 30/15 (js tools/watchtrainer-test.mjs "1.14.0 counters")
    var CW = U.wk as TWork;
    Test.assertMessage(CW.count().equals("STEP 1/11") && CW.topN == 11, "the warm-up: STEP 1/11 (" + CW.count() + ")");
    var nLast = 0, sawSet = false;
    for (var q = 0; q < CW.dur.size(); q++) {
        var p = CW.posOf(q);
        if (p[0] == 12 && p[1] == 13 && p[2] == 2 && p[3] == 3 && CW.hard[q]) { nLast++; }
        if (p[0] < 0 && p[2] == 0 && p[3] == 3) { sawSet = true; }
    }
    Test.assertMessage(nLast == 1 && sawSet, "rep 13/13 of set 3/3 once, the rest between the sets in set 1/3");
    for (var i = 0; i < 1300; i++) {
        un++;
        SmokeKit.smokeEv(U, dc, P, seen, E_TICK, un, System.getTimer());
        if (i % 97 == 0) { SmokeKit.smokeEv(U, dc, P, seen, E_DOWN, un, null); }   // through the pages, wrapping
        if (i % 50 == 0) { SmokeKit.smokeEv(U, dc, P, seen, E_HR, un, 120 + i % 60); }
    }
    // 1.13.1: the SKIP page: buttons never skip, the pill (E_ITEM 3) does, the page stays
    var UR = U.tr as TRide, UW = U.wk as TWork, i0 = UW.i;
    UR.pg = U.tPages().indexOf("skip");
    SmokeKit.smokeEv(U, dc, P, seen, E_UP_HOLD, un, null);
    SmokeKit.smokeEv(U, dc, P, seen, E_START, un, null); SmokeKit.smokeEv(U, dc, P, seen, E_START, un, null); // the pause list, Resume
    Test.assertMessage(UW.i == i0 && U.tPage().equals("skip"), "SKIP: buttons do not skip");
    SmokeKit.smokeEv(U, dc, P, seen, E_ITEM, un, 3);
    Test.assertMessage(UW.i == i0 + 1 && UW.s0 == UR.t && U.tPage().equals("skip"), "SKIP: the pill skips at once, the page stays");
    for (var j = 0; j < 400 && UW.i + 1 < UW.dur.size(); j++) { SmokeKit.smokeEv(U, dc, P, seen, E_ITEM, un, 3); }
    Test.assertMessage(UW.i == UW.dur.size() - 1, "SKIP: up to the last step");
    SmokeKit.smokeEv(U, dc, P, seen, E_ITEM, un, 3);
    Test.assertMessage(UW.i == UW.dur.size() - 1 && U.wk != null, "SKIP: the last step stays (Last step)");
    // 27.11.4: Save (in the middle of the workout): the summary with the intervals page, every page, the last page's DONE
    un++; SmokeKit.smokeEv(U, dc, P, seen, E_TICK, un, System.getTimer());      // a second on the last step: its row (a step never ridden has none, at -1)
    SmokeKit.smokeEv(U, dc, P, seen, E_START, un, null);
    SmokeKit.smokeEv(U, dc, P, seen, E_DOWN, un, null);
    SmokeKit.smokeEv(U, dc, P, seen, E_START, un, null);                        // 1.13.2: the pause list's Save
    Test.assertMessage(U.scr == S_TSUM && U.tsPages().size() == 4 && U.tsPages()[1].equals("iv"), "a workout's summary: four pages with the intervals");
    // 1.14.0: the upload carries the workout as ridden: its title, id, a row per planned step (all skipped through: every one ridden or
    // skipped, the last one ridden in part); a lap per step boundary
    var TB = U.tbody as Dictionary, ST = TB["st"] as Array;
    Test.assertMessage("30/15, 3 x 13".equals(TB["wk"]) && WK_FB_ID.equals(TB["wid"]) && ST != null && ST.size() == UW.dur.size(), "the body: wk, wid, st (" + (ST != null ? ST.size() : -1) + ")");
    var tsum = 0;
    for (var q = 0; q < ST.size(); q++) { var row = ST[q] as Array; Test.assertMessage(row.size() >= 8 && (row[0] as Number) >= 0, "row " + q + " ridden or skipped"); tsum += row[1] as Number; }
    Test.assertMessage(tsum == (TB["moving"] as Number), "the rows' seconds = the moving time (" + tsum + ")");
    Test.assertMessage(UR.lapN == UW.dur.size() - 1, "a lap per step boundary (" + UR.lapN + ")");
    Test.assertMessage(stLen(ST) <= ST_JSON, "st under ST_JSON");
    SmokeKit.smokeWalkSum(U, dc, P, seen, un);
    for (var k = 0; k < 4 && U.sel % 4 != 3; k++) { SmokeKit.smokeEv(U, dc, P, seen, E_DOWN, un, null); }
    SmokeKit.smokeEv(U, dc, P, seen, E_DONE, un, null);
    Test.assertMessage(U.scr == S_HOME, "the last page's DONE: done");
    logger.debug("smokeWalkWorkout screens seen " + seen.keys().toString());
    SmokeKit.mustSee(seen, [S_TPICK, S_TSCAN, S_THR, S_TREC, S_PAUSE, S_TSUM, S_HOME] as Array<Number>);
    return true;
}
(:test)
function smokeWalkList(logger as Logger) as Boolean { // 2c. the exercise list (FlowView's own list: Nav leaves it to FlowView only when it is not native)
    var dc = SmokeKit.smokeDc(), P = new Palette(), setup = SmokeKit.smokeSetup(), seen = {} as Dictionary;
    // 2c. 1.14.0: the list moves by whole rows (UP / DOWN one, wrapping; E_SCROLL rows, clamped; a swipe SWIPE_ROWS); a tapped row is chosen
    //     at once (no flash, no waiting)
    var L = new Flow(setup, true, [], null, null, null, null, null), ln = 1700000000;
    SmokeKit.smokeEv(L, dc, P, seen, E_ITEM, ln, L.homeItems().indexOf("kraft"));
    SmokeKit.smokeEv(L, dc, P, seen, E_START, ln, null);                        // Free: the exercise list
    var nl = L.listItems().size();
    Test.assertMessage(L.scr == S_PICK && L.sel == 0 && nl > 2, "the exercise list");
    SmokeKit.smokeEv(L, dc, P, seen, E_DOWN, ln, null);
    Test.assertMessage(L.sel == 1, "DOWN: one row");
    SmokeKit.smokeEv(L, dc, P, seen, E_UP, ln, null); SmokeKit.smokeEv(L, dc, P, seen, E_UP, ln, null);
    Test.assertMessage(L.sel == nl - 1, "UP wraps");
    SmokeKit.smokeEv(L, dc, P, seen, E_SCROLL, ln, 9);
    Test.assertMessage(L.sel == nl - 1, "a scroll never wraps");
    SmokeKit.smokeEv(L, dc, P, seen, E_ITEM, ln, [0, 1000]);
    Test.assertMessage(L.scr == S_PICK && L.pgrp == PG_RECENT && L.sel == 0, "1.14.3: a tapped group row (Recent): its exercises at once");
    SmokeKit.smokeEv(L, dc, P, seen, E_ITEM, ln, [0, 1100]);
    Test.assertMessage(L.scr == S_SET, "a tapped row: chosen at once");
    logger.debug("smokeWalkList screens seen " + seen.keys().toString());
    SmokeKit.mustSee(seen, [S_PICK, S_SET] as Array<Number>);
    return true;
}
(:test)
function smokeWalkRun(logger as Logger) as Boolean { // 3. a run
    var dc = SmokeKit.smokeDc(), P = new Palette(), setup = SmokeKit.smokeSetup(), seen = {} as Dictionary;
    // 3. a run: ready, recording, the pause list, Save: the summary
    var R = new Flow(setup, true, [], null, null, null, null, null), rn = 1700000000;
    SmokeKit.smokeEv(R, dc, P, seen, E_ITEM, rn, R.homeItems().indexOf("run"));
    SmokeKit.smokeEv(R, dc, P, seen, E_START, rn, null);
    for (var i = 0; i < 30; i++) { rn++; SmokeKit.smokeEv(R, dc, P, seen, E_TICK, rn, System.getTimer()); if (i % 7 == 0) { SmokeKit.smokeEv(R, dc, P, seen, E_DOWN, rn, null); } }
    SmokeKit.smokeEv(R, dc, P, seen, E_START, rn, null);                        // paused: the pause list
    SmokeKit.smokeEv(R, dc, P, seen, E_DOWN, rn, null);
    SmokeKit.smokeEv(R, dc, P, seen, E_START, rn, null);                        // Save
    logger.debug("smokeWalkRun screens seen " + seen.keys().toString());
    SmokeKit.mustSee(seen, [S_READY, S_REC, S_PAUSE, S_RSUM] as Array<Number>);
    return true;
}
(:test)
function smokeWalkToday(logger as Logger) as Boolean { // 4. training of today
    var dc = SmokeKit.smokeDc(), P = new Palette(), setup = SmokeKit.smokeSetup(), seen = {} as Dictionary;
    // 4. 1.14.0 (the owner 08.12.): the training of today has no row of its own: its sport (the trainer) is on top with "Today · <name>" as
    //    its sub line; 1.14.1: choosing it: the choice with Today's workout first and selected, then the trainer, the heart rate step, the ride
    var D = new Flow(setup, true, [], null, null, null, null, null), qn = 1700000000;
    D.setToday({ "id" => "plan_thr", "n" => "Threshold 2 x 20 with a long name for the card", "sp" => "trainer", "min" => 70,
        "s" => [[600, 120, 200, 0, "Warm-up"], [2, [[1200, 260, null, 1, "Threshold"], [300, 140, null, 0, "Recovery"]]], [600, 120, null, 0, "Cool-down"]], "c" => "t" },
        [{ "id" => "z2_60", "n" => "Endurance 60 min", "sp" => "trainer", "min" => 60, "why" => "Aerobic base" }, { "id" => "rec30", "n" => "Recovery 30 min", "sp" => "run", "min" => 30, "why" => "Easy option" }]);
    var hk = D.homeItems();
    Test.assertMessage(hk[0].equals("trainer") && hk.indexOf("today") < 0 && hk[hk.size() - 1].equals(SET_ROW) && D.todayList().size() == 1, "the plan's sport on top, no Today row, History & settings last; 1.14.1: the suggestions are not kept");
    var hs = D.homeSub("trainer");
    Test.assertMessage(hs != null && (hs as String).find("Today · ") == 0, "the trainer row carries today's workout");
    Test.assertMessage(D.homeSub("run") == null && D.homeSub("ride") == null, "1.14.1: a suggestion's sport says nothing (no Suggested line)");
    SmokeKit.smokeEv(D, dc, P, seen, E_TICK, qn, System.getTimer());             // the start list
    SmokeKit.smokeEv(D, dc, P, seen, E_ITEM, qn, 0);
    Test.assertMessage(D.scr == S_TPICK && D.tlev == 0 && D.sel == 0 && "Today's workout".equals(D.listItems()[0]) && D.listItems().size() == 4, "1.14.1: Indoor trainer: the choice first, Today's workout first, selected");
    Test.assertMessage(Draw.hotOf(D, 0) && !Draw.hotOf(D, 1), "today's row is the highlighted one");
    SmokeKit.smokeEv(D, dc, P, seen, E_START, qn, null);
    Test.assertMessage(D.scr == S_TSCAN && D.tw > 0, "today's workout chosen: the trainer step");
    SmokeKit.smokeTrainer(D, dc, P, seen, qn);
    for (var k = 0; k < 4 && D.scr != S_TREC; k++) { SmokeKit.smokeEv(D, dc, P, seen, E_START, qn, null); }
    Test.assertMessage(D.scr == S_TREC && D.wk != null, "today's workout rides");
    for (var i = 0; i < 20; i++) { qn++; SmokeKit.smokeEv(D, dc, P, seen, E_TICK, qn, System.getTimer()); if (i % 5 == 0) { SmokeKit.smokeEv(D, dc, P, seen, E_DOWN, qn, null); } }
    // 1.14.1 (the owner 09.12.: suggestions off the watch): the suggestions only (no plan): nothing on the start list, Run starts as always
    var D2 = new Flow(setup, true, [], null, null, null, null, null);
    D2.setToday(null, [{ "id" => "z2_45", "n" => "Endurance 45 min", "sp" => "trainer", "min" => 45, "why" => "Easy aerobic", "s" => [[2700, 160, null, 0, ""]], "c" => "e" },
        { "id" => "rec30", "n" => "Easy run", "sp" => "run", "min" => 30, "why" => "Easy option" }]);
    Test.assertMessage(D2.todayList().size() == 0 && D2.homeSub("run") == null && D2.homeSub("trainer") == null, "suggestions: ignored, no sub line");
    SmokeKit.smokeEv(D2, dc, P, seen, E_ITEM, qn, D2.homeItems().indexOf("run"));
    Test.assertMessage(D2.scr == S_READY && D2.sp.equals("run"), "Run: its READY at once (no Suggested workout choice)");
    // a planned run: Run opens its choice (S_TODAY), its first row starts the run; BACK: the start list on Run
    var D3 = new Flow(setup, true, [], null, null, null, null, null);
    D3.setToday({ "id" => "r1", "n" => "Easy run", "sp" => "run", "min" => 30 }, null);
    SmokeKit.smokeEv(D3, dc, P, seen, E_ITEM, qn, D3.homeItems().indexOf("run"));
    Test.assertMessage(D3.scr == S_TODAY && D3.listItems().size() == 2 && "Today's workout".equals(D3.listItems()[0]), "Run: Today's workout / Start");
    SmokeKit.smokeEv(D3, dc, P, seen, E_BACK, qn, null);
    Test.assertMessage(D3.scr == S_HOME && D3.homeItems()[D3.sel].equals("run"), "BACK: the start list on Run");
    SmokeKit.smokeEv(D3, dc, P, seen, E_ITEM, qn, D3.homeItems().indexOf("run"));
    SmokeKit.smokeEv(D3, dc, P, seen, E_ITEM, qn, 0);
    Test.assertMessage(D3.scr == S_READY && D3.sp.equals("run"), "today's run: the run's READY");
    logger.debug("smokeWalkToday screens seen " + seen.keys().toString());
    SmokeKit.mustSee(seen, [S_TODAY, S_TSCAN, S_THR, S_TPICK, S_TREC, S_READY] as Array<Number>);
    return true;
}
(:test)
function smokeWalkOutdoor(logger as Logger) as Boolean { // 5. outdoor ride: power meter, heart rate, lap page, fuel
    var dc = SmokeKit.smokeDc(), P = new Palette(), setup = SmokeKit.smokeSetup(), seen = {} as Dictionary;
    // 5. 1.12.: the outdoor ride: the power meter step (the watch's own meter, then the app's own: found, connected, battery, power), the
    //    heart rate step, the ride with its big pages, a lap (the lap page), the fuel banner after 15 min, pause, saved
    var O = new Flow(setup, true, [], null, null, null, null, null), on = 1700000000;
    SmokeKit.smokeEv(O, dc, P, seen, E_ITEM, on, O.homeItems().indexOf("ride"));
    Test.assertMessage(O.scr == S_PSCAN && O.pm.st == TL_SCAN, "a ride: the power meter step, scanning");
    SmokeKit.smokeEv(O, dc, P, seen, E_SPW, on, 245);
    Test.assertMessage(O.spwOn(on) && O.pm.st == TL_OFF, "the watch's own meter: Connected, the own link off");
    SmokeKit.smokeEv(O, dc, P, seen, E_SPW, on, null);
    Test.assertMessage(!O.spwOn(on) && O.pm.st == TL_SCAN, "no watch power: the own scan");
    SmokeKit.smokeEv(O, dc, P, seen, E_PBLE, on, { "k" => "found", "list" => [{ "name" => "KICKR CORE", "ftms" => true, "rssi" => -40 }, { "name" => "Assioma DUO with a long name", "cps" => true, "rssi" => -55 }] });
    Test.assertMessage(O.pm.list.size() == 1 && O.listItems().size() == 2, "only the power meter, then Skip");
    SmokeKit.smokeEv(O, dc, P, seen, E_DOWN, on, null);                         // the Skip row
    SmokeKit.smokeEv(O, dc, P, seen, E_UP, on, null);
    SmokeKit.smokeEv(O, dc, P, seen, E_START, on, null);                        // connect
    SmokeKit.smokeEv(O, dc, P, seen, E_PBLE, on, { "k" => "conn", "cps" => true });
    for (var i = 0; i < 2; i++) { SmokeKit.smokeEv(O, dc, P, seen, E_PBLE, on, { "k" => "done", "ok" => i == 1 }); } // no Battery service, then the power
    SmokeKit.smokeEv(O, dc, P, seen, E_PBLE, on, { "k" => "ind", "ch" => "bat", "v" => [87] });
    SmokeKit.smokeEv(O, dc, P, seen, E_PBLE, on, { "k" => "ind", "ch" => "cpm", "v" => [0x00, 0x00, 0xF5, 0x00] }); // 245 W
    Test.assertMessage(O.pm.shown() == TL_READY && O.pm.batt == 87, "the power meter: Connected, its battery");
    SmokeKit.smokeEv(O, dc, P, seen, E_START, on, null);                        // NEXT: the heart rate step
    Test.assertMessage(O.scr == S_THR, "then the heart rate step");
    SmokeKit.smokeEv(O, dc, P, seen, E_START, on, null);                        // SKIP: READY
    Test.assertMessage(O.scr == S_READY, "then READY");
    for (var k = 0; k < 3 && O.scr != S_REC; k++) { SmokeKit.smokeEv(O, dc, P, seen, E_START, on, null); }
    Test.assertMessage(O.scr == S_REC, "the ride records");
    var fuelSeen = false, lapSeen = false;
    for (var i = 0; i < 960; i++) {
        on++;
        SmokeKit.smokeEv(O, dc, P, seen, E_PBLE, on, { "k" => "ind", "ch" => "cpm", "v" => [0x00, 0x00, 0xC8 + i % 40, 0x00] });
        SmokeKit.smokeEv(O, dc, P, seen, E_SAMPLE, on, { "dt" => 1, "v" => 8.0, "hr" => 110 + i % 70, "pw" => 0, "cad" => 88, "up" => i % 3 == 0 ? 0.4 : 0.0,
            "batt" => 80 - i / 60, "alt" => 200.0 + (i % 300) / 3.0, "dd" => 8.0 });
        SmokeKit.smokeEv(O, dc, P, seen, E_TICK, on, System.getTimer());
        if (O.fuel != null) { fuelSeen = true; }
        if (O.rec != null && (O.rec as Rec).lpg != null) { lapSeen = true; }
        if (i % 37 == 0) { SmokeKit.smokeEv(O, dc, P, seen, E_DOWN, on, null); }   // through the pages, wrapping
        if (i == 300) { SmokeKit.smokeEv(O, dc, P, seen, E_BACK, on, null); }     // a lap by hand: the lap page
    }
    Test.assertMessage(fuelSeen && lapSeen, "the fuel banner and the lap page came");
    SmokeKit.smokeEv(O, dc, P, seen, E_START, on, null);                        // paused: the pause list
    SmokeKit.smokeEv(O, dc, P, seen, E_ITEM, on, 1);                            // Save
    Test.assertMessage(O.scr == S_RSUM && O.pm.st == TL_OFF, "saved, the power meter let go");
    logger.debug("smokeWalkOutdoor screens seen " + seen.keys().toString());
    SmokeKit.mustSee(seen, [S_PSCAN, S_THR, S_READY, S_REC, S_PAUSE, S_RSUM] as Array<Number>);
    return true;
}
(:test)
function smokeWalkSkip(logger as Logger) as Boolean { // 6. trainer Skip
    var dc = SmokeKit.smokeDc(), P = new Palette(), setup = SmokeKit.smokeSetup(), seen = {} as Dictionary;
    // 6. 1.12.: the trainer's Skip: a ride without a trainer (NO TRAINER), the heart rate step, Free ride (1.14.1: chosen first)
    var V = new Flow(setup, true, [], null, null, null, null, null), vn = 1700000000;
    SmokeKit.smokeEv(V, dc, P, seen, E_ITEM, vn, V.homeItems().indexOf("trainer"));
    Test.assertMessage(V.scr == S_TPICK, "1.14.1: the choice first");
    SmokeKit.smokeEv(V, dc, P, seen, E_START, vn, null);                        // Free ride
    Test.assertMessage(V.scr == S_TSCAN && V.link.list.size() == 0, "the trainer step, nothing found: SKIP");
    SmokeKit.smokeEv(V, dc, P, seen, E_START, vn, null);
    Test.assertMessage(V.scr == S_THR && V.tnone, "SKIP: a ride without a trainer, the heart rate step");
    for (var k = 0; k < 3 && V.scr != S_TREC; k++) { SmokeKit.smokeEv(V, dc, P, seen, E_START, vn, null); }
    Test.assertMessage(V.scr == S_TREC, "the ride without a trainer records");
    for (var i = 0; i < 10; i++) { vn++; SmokeKit.smokeEv(V, dc, P, seen, E_TICK, vn, System.getTimer()); SmokeKit.smokeEv(V, dc, P, seen, E_HR, vn, 130); }
    logger.debug("smokeWalkSkip screens seen " + seen.keys().toString());
    SmokeKit.mustSee(seen, [S_TPICK, S_TSCAN, S_THR, S_TREC] as Array<Number>);
    return true;
}
// 1.13.0 (js 1.12.2): the new watch's config form: a 6-field page, a graphic alone (HR bar, elevation), 3 fields with a graphic and the map
// screen; a ride through all of them with GPS samples ("x" / "y"), the map screen first with the track, then with a route (the route page)
(:test)
module SmokeMap {
    function mapCfg() as Dictionary {
        var c = Fields.defaultCfg();
        c["ride"] = { "p" => [["time", "power3s", "speed", "hr", "dist", "cadence"], ["hrBar"], ["elev"], ["power3s", "elev", "speed"], ["map"]],
            "map" => 1, "seg" => 1, "pause" => 0, "vib" => 1, "dr" => 15, "ea" => 45 };
        return c;
    }
    // home -> the power meter step (nothing found: SKIP) -> the heart rate step -> READY -> the ride
    function toRide(F as Flow, dc as Dc, P as Palette, seen as Dictionary, now as Number) as Void {
        SmokeKit.smokeEv(F, dc, P, seen, E_ITEM, now, F.homeItems().indexOf("ride"));
        for (var k = 0; k < 5 && F.scr != S_REC; k++) { SmokeKit.smokeEv(F, dc, P, seen, E_START, now, null); }
        Test.assertMessage(F.scr == S_REC, "the ride records");
    }
    // one second of riding at 8 m/s on a curve (m east / north of the start)
    function ride(F as Flow, dc as Dc, P as Palette, seen as Dictionary, now as Number, i as Number, draw as Boolean) as Void {
        var a = { "dt" => 1, "v" => 8.0, "hr" => 100 + i % 90, "cad" => 88, "pw" => 210, "dd" => 8.0, "alt" => 300.0 + (i % 200) / 2.0,
            "x" => i * 6.0, "y" => 400.0 * Math.sin(i / 60.0) } as Dictionary;
        if (draw) { SmokeKit.smokeEv(F, dc, P, seen, E_SAMPLE, now, a); } else { F.handle(E_SAMPLE, now, a); }
    }
}
(:test)
function smokeWalkMap(logger as Logger) as Boolean { // 7. the new layouts and the map screen
    var dc = SmokeKit.smokeDc(), P = new Palette(), setup = SmokeKit.smokeSetup(), seen = {} as Dictionary;
    var M = new Flow(setup, true, [], SmokeMap.mapCfg(), null, null, null, null), mn = 1700000000;
    SmokeMap.toRide(M, dc, P, seen, mn);
    Test.assertMessage(M.pages.size() == 5 && M.hasMapPage() && !M.hasRoutePage() && M.pageCount() == 5, "five pages, the map screen last");
    for (var k = 0; k < 5; k++) { SmokeKit.smokeEv(M, dc, P, seen, E_DOWN, mn, null); } // every page before a track: NO TRACK YET
    for (var i = 0; i < 240; i++) {
        mn++;
        SmokeMap.ride(M, dc, P, seen, mn, i, true);
        if (i % 30 == 0) { SmokeKit.smokeEv(M, dc, P, seen, E_DOWN, mn, null); }
    }
    var R = M.rec as Rec;
    Test.assertMessage(R.trX.size() >= 2 && R.trX.size() == R.trY.size() && R.trX.size() <= TRK_MAX, "the track has points");
    R.pg = 4; SmokeKit.smokeEv(M, dc, P, seen, E_TICK, mn, System.getTimer());     // the map screen with the track
    M.setRoute({ "name" => "Loop", "len" => 5000.0, "u" => [0.1, 0.5, 0.9, 0.6], "v" => [0.2, 0.8, 0.3, 0.1], "ta" => [800.0, 2600.0], "td" => ["L", "R"] });
    Test.assertMessage(!M.hasRoutePage() && M.pageCount() == 5, "with a route: still five pages, the map screen shows it");
    SmokeKit.smokeEv(M, dc, P, seen, E_TICK, mn, System.getTimer());                   // the map screen as the route page
    for (var k = 0; k < 5; k++) { SmokeKit.smokeEv(M, dc, P, seen, E_DOWN, mn, null); }
    logger.debug("smokeWalkMap track " + R.trX.size() + " points, step " + R.trDm);
    SmokeKit.mustSee(seen, [S_READY, S_REC] as Array<Number>);
    return true;
}
(:test)
function smokeTrack(logger as Logger) as Boolean { // 8. the track buffer stays bounded (js TRK_MAX), the last point kept
    var dc = SmokeKit.smokeDc(), P = new Palette(), seen = {} as Dictionary;
    var M = new Flow(SmokeKit.smokeSetup(), true, [], SmokeMap.mapCfg(), null, null, null, null), mn = 1700000000;
    SmokeMap.toRide(M, dc, P, seen, mn);
    for (var i = 0; i < 4000; i++) { mn++; SmokeMap.ride(M, dc, P, seen, mn, i, false); }
    var R = M.rec as Rec, n = R.trX.size();
    Test.assertMessage(n <= TRK_MAX && n > TRK_MAX / 3 && R.trDm > TRK_M, "thinned: " + n + " points, step " + R.trDm);
    Test.assertMessage(R.trX[n - 1] > R.trX[n - 2] && R.trX[n - 1] >= 3999 * 6 - R.trDm, "the newest point stays the last one");
    SmokeKit.smokeEv(M, dc, P, seen, E_TICK, mn, System.getTimer());
    logger.debug("smokeTrack " + n + " points, step " + R.trDm);
    return true;
}
(:test)
function smokeCfgOld(logger as Logger) as Boolean { // 9. a 1.12.1 config (no map screen, "map" on): the route page last, once a route is loaded
    var dc = SmokeKit.smokeDc(), P = new Palette(), seen = {} as Dictionary;
    var c = Fields.defaultCfg();
    c["run"] = { "p" => [["pace", "dist", "time", "hr"], ["grade", "lapPace"]], "map" => 1, "seg" => 1, "pause" => 0, "vib" => 1 }; // grade: not a run field
    var M = new Flow(SmokeKit.smokeSetup(), true, [], c, null, null, null, null), mn = 1700000000;
    SmokeKit.smokeEv(M, dc, P, seen, E_ITEM, mn, M.homeItems().indexOf("run"));
    M.setRoute({ "name" => "Loop", "len" => 5000.0, "u" => [0.1, 0.5, 0.9], "v" => [0.2, 0.8, 0.3], "ta" => [800.0], "td" => ["L"] });
    SmokeKit.smokeEv(M, dc, P, seen, E_START, mn, null);
    Test.assertMessage(M.scr == S_REC && M.pages.size() == 2 && M.pages[1].size() == 1 && M.hasRoutePage() && M.pageCount() == 3, "two data pages (grade dropped) and the route page");
    for (var k = 0; k < 3; k++) { SmokeKit.smokeEv(M, dc, P, seen, E_DOWN, mn, null); }
    return true;
}
(:test)
function swimFields(logger as Logger) as Boolean { // 10. the pool swim's texts (js tools/watchoutdoor-test.mjs: the same numbers)
    var R = new Rec(0);
    R.t = 1960; R.d = 1500.0; R.lens = 60; R.strk = 28; R.restS = 25;
    var ids = ["lengths", "swDist", "pace100", "strokeRate", "restT"] as Array<String>, want = ["60", "1,500", "2:11", "28", "0:25"] as Array<String>;
    for (var i = 0; i < ids.size(); i++) { Test.assertEqualMessage(Fields.text(ids[i], R), want[i], ids[i]); }
    R.restS = -1;
    Test.assertEqualMessage(Fields.text("restT", R), "--", "swimming: no rest");
    return true;
}

// 1.13.1 (the owner on the fenix 8: a trainer free ride ended by itself after some minutes, the ride lost): a 30 minute free ride second by
// second as the watch gets it: the timer's ticks, the trainer's Indoor Bike Data and Cycling Power (crank revolutions) several times a second,
// the heart rate every second, no GPS, the pages cycled, a pause, a lost and found link, every frame drawn; the series stay bounded, the
// ride counts every second, and the memory does not run away
(:test)
function smokeTrainerLong(logger as Logger) as Boolean {
    var dc = SmokeKit.smokeDc(), P = new Palette(), setup = SmokeKit.smokeSetup(), seen = {} as Dictionary;
    var T = new Flow(setup, true, [], null, null, null, null, null), tn = 1700000000;
    SmokeKit.smokeEv(T, dc, P, seen, E_ITEM, tn, T.homeItems().indexOf("trainer"));
    SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null);                        // 1.14.1: Free ride first, then the trainer
    SmokeKit.smokeTrainer(T, dc, P, seen, tn);
    for (var k = 0; k < 4 && T.scr != S_TREC; k++) { SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null); }
    Test.assertMessage(T.scr == S_TREC && T.wk == null, "a free ride");
    var m0 = System.getSystemStats().usedMemory, mMid = 0, revs = 0, ct = 0, paused = 0;
    for (var s = 0; s < 1800; s++) {
        tn++;
        var pw = 150 + (s * 37) % 250, cad = 80 + s % 20;
        revs = (revs + 1) % 65536; ct = (ct + 700) % 65536;
        T.handle(E_BLE, tn, { "k" => "ind", "ch" => "ibd", "v" => [0x44, 0x00, 0xE8, 0x03, (cad * 2) % 256, (cad * 2) / 256, pw % 256, pw / 256] });
        T.handle(E_BLE, tn, { "k" => "ind", "ch" => "cpm", "v" => [0x20, 0x00, pw % 256, pw / 256, revs % 256, revs / 256, ct % 256, ct / 256] });
        T.handle(E_HR, tn, 120 + s % 50);
        for (var q = 0; q < 5; q++) { T.handle(E_TICK, tn, System.getTimer()); } // the 200 ms timer, five ticks a second
        if (s % 120 == 60) { SmokeKit.smokeEv(T, dc, P, seen, E_DOWN, tn, null); }           // the next page
        if (s == 599) { mMid = System.getSystemStats().usedMemory; }                        // 1.13.5: after 10 minutes every page was drawn once: from here the memory must stay
        if (s == 600) { SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null); }               // pause
        if (s >= 600 && s < 630) { paused++; }
        if (s == 630) { SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null); }               // resume
        if (s == 900) { T.handle(E_BLE, tn, { "k" => "drop" }); }                           // the link lost ...
        if (s == 905) { T.handle(E_BLE, tn, { "k" => "conn", "ftms" => true }); for (var d = 0; d < 4; d++) { T.handle(E_BLE, tn, { "k" => "done", "ok" => true }); } } // ... and back
        T.out = [] as Array<Dictionary>; T.cues = [] as Array<Number>; T.link.act = [] as Array<Dictionary>; // 1.13.5: drained each second like RideframeApp (outs / vibe, TrainerBle.flush); undrained they grew ~2.4 KB/min
        Draw.screen(dc, T, P, tn, null); seen[T.scr] = true;
    }
    var R = T.tr as TRide, m1 = System.getSystemStats().usedMemory;
    logger.debug("smokeTrainerLong t " + R.t + " series " + R.sPw.size() + " memory " + m0 + " -> " + mMid + " (10 min) -> " + m1);
    Test.assertMessage(T.scr == S_TREC && T.tr != null, "still riding after 30 minutes");
    Test.assertMessage(R.t >= 1800 - paused - 6 && R.t <= 1800 - paused + 1, "every second counted (" + R.t + ")");
    Test.assertMessage(R.sPw.size() <= T_SER_MAX && R.sPw.size() == R.sHr.size(), "the upload's series stay bounded");
    Test.assertMessage(m1 - m0 < 98304 && m1 - mMid < 32768, "the memory does not run away (" + (m1 - m0) + " bytes in all, " + (m1 - mMid) + " after minute 10)");
    SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null);
    SmokeKit.smokeEv(T, dc, P, seen, E_ITEM, tn, T.listItems().indexOf("Save"));
    Test.assertMessage(T.scr == S_TSUM && T.tbody != null, "saved with its upload");
    return true;
}
// 1.13.4 (the owner on the fenix 8: the app closed itself on an outdoor ride about 30 min in, about 30 s after a lap by BACK): a 45 minute
// outdoor ride (1.13.5: the default ride pages with the lap page and the map page) second by second as the watch gets it: five timer ticks and a sample with GPS x / y a second, the heart rate, a lap by BACK
// every 4 minutes, the drink banners at 15:00 and 30:00 of ride time, auto pause stops with arm blips that must not resume it, a segment warned / timed / finished, every second's frame drawn, the page
// changed every 10 s (all of them, the map screen too); 1.13.5: at the second each fuel banner (15:00, 30:00, 45:00), the segment popup and
// the first lap flashes come up, a frame on every page. Fails on a crash, a lost lap, a blip that resumed, or memory that runs away.
// Under the simulator's 10 minute test limit: one frame a second (VERIFY on the Mac: how long it takes)
(:test)
module OutKit {
    // one second: five ticks, the sample, the frame
    function sec(F as Flow, dc as Dc, P as Palette, seen as Dictionary, now as Number, i as Number, v as Float) as Void {
        for (var q = 0; q < 5; q++) { F.handle(E_TICK, now, System.getTimer()); }
        var a = { "dt" => 1, "v" => v, "hr" => 110 + i % 60, "cad" => 85, "pw" => 200 + i % 50, "dd" => v > 0.7 ? v : 0.0, "up" => i % 4 == 0 ? 0.5 : 0.0,
            "alt" => 250.0 + (i % 400) / 4.0, "batt" => 90 - i / 120, "kcal" => i / 4, "x" => i * 6.0, "y" => 300.0 * Math.sin(i / 90.0) } as Dictionary;
        SmokeKit.smokeEv(F, dc, P, seen, E_SAMPLE, now, a);
    }
    // one frame on every page (the data pages, the lap page, the map page), then back to the page that was on
    function allPages(F as Flow, dc as Dc, P as Palette, now as Number) as Void {
        var R = F.rec as Rec, pg = R.pg, n = F.pageCount();
        for (var p = 0; p < n; p++) { R.pg = p; Draw.screen(dc, F, P, now, null); }
        R.pg = pg;
    }
    // the segment's warn / live / end at second i of the ride (from 650 s on, 40 s long)
    function seg(F as Flow, now as Number, i as Number) as Void {
        var t = i - 650;
        if (t < 0 || t > 40) { return; }
        var a = { "name" => "Col de la Croix climb with a long name", "len" => 2400.0 } as Dictionary;
        if (t < 10) { a["k"] = "warn"; a["eta"] = 50 - t * 5; a["pr"] = 244; }
        else if (t < 40) { a["k"] = "live"; a["done"] = (t - 10) * 80.0; a["delta"] = 3 - t / 4; a["need"] = 10.6; a["time"] = t - 10; a["ref"] = "PR"; }
        else { a["k"] = "end"; a["time"] = 241; a["delta"] = -3; a["pr"] = true; a["ref"] = "PR"; }
        F.handle(E_SEG, now, a);
    }
}
(:test)
function smokeOutdoorLong(logger as Logger) as Boolean {
    var dc = SmokeKit.smokeDc(), P = new Palette(), seen = {} as Dictionary;
    // 1.13.5: the owner's own ride pages (Fields.defaultCfg: five data pages, the lap page, the map page; drink 15, eat 45, auto pause on)
    var cf = Fields.defaultCfg(), rc = cf["ride"] as Dictionary;
    rc["pause"] = 1;
    var F = new Flow(SmokeKit.smokeSetup(), true, [], cf, null, null, null, null), now = 1700000000;
    SmokeMap.toRide(F, dc, P, seen, now);
    Test.assertMessage(F.lapPage() >= 0 && F.hasMapPage(), "the lap page and the map page are there");
    var R = F.rec as Rec, m0 = System.getSystemStats().usedMemory, laps = 0, stopped = 0, blips = 0, want = false;
    var n = 0, banners = 0, kinds = "", had = false, lapAll = 0;
    for (var i = 0; i < 3400 && R.t < 2715; i++) {
        n++;
        now++;
        var v = 8.0, k = i % 300;
        if (k >= 200 && k < 230) {                     // a stop at a light: 30 s, with an arm blip at 210 and 211 (2 s fast)
            v = (k == 210 || k == 211) ? 3.0 : 0.2;
            if (k >= 202) { stopped++; }
        }
        var t0 = R.t;
        OutKit.sec(F, dc, P, seen, now, i, v);
        if (k == 210 || k == 211) { blips++; Test.assertMessage(R.auto && R.t == t0, "an arm blip never resumes (" + i + ")"); }
        if (k == 233) { Test.assertMessage(!R.auto, "riding again resumes within 3 s (" + i + ")"); }
        // the second a fuel banner comes up (15:00, 30:00 drink, 45:00 drink + eat): a frame on every page, the lap page and the map page too
        var fu = F.fuel;
        if (fu != null && !had) {
            banners++; kinds = kinds + (fu as Dictionary)["k"] + " ";
            OutKit.allPages(F, dc, P, now);
        }
        had = fu != null;
        OutKit.seg(F, now, i);
        if (i >= 650 && i <= 690 && i % 10 == 0) { OutKit.allPages(F, dc, P, now); } // the segment popup on every page
        // a lap every 4 minutes; BACK first closes a fuel banner or a segment popup (Flow S_REC), so the lap waits until none shows
        if (i % 240 == 120) { want = true; }
        var g = F.seg, popup = g != null && (g as Dictionary)["hide"] != true;
        if (want && F.fuel == null && !popup) {
            want = false; SmokeKit.smokeEv(F, dc, P, seen, E_BACK, now, null); laps++;
            Test.assertMessage(R.lapN == laps, "BACK = a lap (" + i + ")");
            if (lapAll < 2) { lapAll++; OutKit.allPages(F, dc, P, now); } // the lap flash on every page
        }
        if (i % 10 == 5) { SmokeKit.smokeEv(F, dc, P, seen, E_DOWN, now, null); }
    }
    var m1 = System.getSystemStats().usedMemory;
    logger.debug("smokeOutdoorLong " + n + " s, t " + R.t + " d " + R.d + " laps " + R.lapN + " banners " + kinds + "track " + R.trX.size() + " memory " + m0 + " -> " + m1);
    Test.assertMessage(F.scr == S_REC && F.rec != null && R.st == RS_RUN, "still riding after 45 minutes of moving time");
    Test.assertMessage(R.t >= 2700, "past the eat reminder (" + R.t + ")");
    Test.assertMessage(banners >= 3, "the drink banners at 15:00 and 30:00 and the eat banner at 45:00 (" + kinds + ")");
    Test.assertMessage(R.lapN == laps && laps >= 9, "every lap kept, none automatic (" + R.lapN + ")");
    Test.assertMessage(R.t <= n - stopped + 8 && R.t >= n - stopped - 50, "auto pause: the stops not counted (" + R.t + ")");
    Test.assertMessage(R.trX.size() <= TRK_MAX, "the track stays bounded");
    Test.assertMessage(m1 - m0 < 65536, "the memory does not run away (" + (m1 - m0) + " bytes)");
    SmokeKit.smokeEv(F, dc, P, seen, E_START, now, null);
    SmokeKit.smokeEv(F, dc, P, seen, E_ITEM, now, F.listItems().indexOf("Save"));
    Test.assertMessage(F.scr == S_RSUM && F.rsum != null, "saved");
    return true;
}
// 1.13.1 / 1.14.0: the trainer's chooser by whole rows: DOWN, DOWN held (a row per repeat), a scroll, a row chosen at once
(:test)
function smokeWalkStep(logger as Logger) as Boolean {
    var dc = SmokeKit.smokeDc(), P = new Palette(), seen = {} as Dictionary, now = 1700000000;
    var F = PerfKit.tpick(2);
    SmokeKit.smokeEv(F, dc, P, seen, E_DOWN, now, null);
    var s0 = F.sel;
    SmokeKit.smokeEv(F, dc, P, seen, E_DOWN_HOLD, now, null);
    Test.assertMessage(F.sel == (s0 + 1) % F.listItems().size(), "DOWN held: a row per repeat");
    SmokeKit.smokeEv(F, dc, P, seen, E_SCROLL, now, -2);
    SmokeKit.smokeEv(F, dc, P, seen, E_ITEM, now, [F.sel, 1000]);
    Test.assertMessage(F.scr != S_TPICK || F.tlev != 2, "the workout is chosen at once");
    return true;
}
