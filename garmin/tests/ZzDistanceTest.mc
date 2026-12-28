// 1.15.2: the kilometres of a trainer ride without a route (Trainer.mc flatStep, TRide.roll): the speed on the flat from the watts. Its
// twin: tools/watchtrainer-test.mjs ("1.15.2 distance"), the same numbers; here with a Float's precision. Then the ride: the distance
// page, a pause adds nothing, the summary and the upload. Only in test builds ((:test), monkey.jungle).
import Toybox.Lang;
import Toybox.Test;

(:test)
function distanceModel(logger as Logger) as Boolean {
    var w = [100, 150, 200, 250] as Array<Number>, kmh = [26.15, 30.63, 34.14, 37.08] as Array<Float>, m = [26058.0, 30535.0, 34048.0, 36990.0] as Array<Float>;
    for (var k = 0; k < 4; k++) {
        var R = new TRide(1700000000, 100);
        for (var i = 0; i < 3600; i++) { R.roll(w[k]); }
        RouteKit.near(logger, R.spd * 3.6, kmh[k], 0.05, w[k].toString() + " W, km/h");
        RouteKit.near(logger, R.dst, m[k], 30.0, w[k].toString() + " W, m in an hour");
    }
    var Z = new TRide(1700000000, 100);
    for (var j = 0; j < 600; j++) { Z.roll(0); }
    Test.assertMessage(Z.dst == 0.0 && Z.spd == 0.0, "0 W: no metre");
    for (var j1 = 0; j1 < 600; j1++) { Z.roll(200); }
    var v0 = Z.spd, d0 = Z.dst;
    for (var j2 = 0; j2 < 3; j2++) { Z.roll(0); }
    Test.assertMessage(Z.spd > v0 * 0.9, "three seconds without data: a little slower");
    for (var j3 = 0; j3 < 177; j3++) { Z.roll(0); }
    Test.assertMessage(Z.spd == 0.0 && Z.dst - d0 > 300.0 && Z.dst - d0 < 500.0, "0 W for a while: it stands");
    return true;
}

(:test)
function distanceRide(logger as Logger) as Boolean {
    var dc = SmokeKit.smokeDc(), P = new Palette(), seen = {} as Dictionary, tn = 1700000000;
    var T = new Flow(SmokeKit.smokeSetup(), true, [], null, null, null, null, null);
    SmokeKit.smokeEv(T, dc, P, seen, E_ITEM, tn, T.homeItems().indexOf("trainer"));
    SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null);
    SmokeKit.smokeTrainer(T, dc, P, seen, tn);
    for (var k = 0; k < 4 && T.scr != S_TREC; k++) { SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null); }
    Test.assertMessage(T.scr == S_TREC && T.tPages().indexOf("dist") == T.tPages().size() - 1, "a free ride, the distance page last");
    SmokeKit.smokeEv(T, dc, P, seen, E_UP, tn, null);
    Test.assertMessage(T.tPage().equals("dist"), "UP from the target page: the distance");
    for (var i = 0; i < 120; i++) {
        tn++;
        T.handle(E_BLE, tn, { "k" => "ind", "ch" => "ibd", "v" => [0x44, 0x00, 0xE8, 0x03, 0xB4, 0x00, 0xC8, 0x00] }); // 90 rpm, 200 W
        SmokeKit.smokeEv(T, dc, P, seen, E_TICK, tn, null);
    }
    var R = T.tr as TRide, d = R.dst;
    Test.assertMessage(d > 800.0 && d < 1150.0, "two minutes at 200 W from a standstill: " + d.toString() + " m");
    SmokeKit.smokeEv(T, dc, P, seen, E_START, tn, null);
    for (var j = 0; j < 20; j++) { tn++; SmokeKit.smokeEv(T, dc, P, seen, E_TICK, tn, null); }
    Test.assertMessage(T.scr == S_PAUSE && R.dst == d && R.spd == 0.0, "paused: no metre");
    SmokeKit.smokeEv(T, dc, P, seen, E_ITEM, tn, 1); // Save
    var s = T.tsum, b = T.tbody;
    Test.assertMessage(T.scr == S_TSUM && s != null && b != null, "saved");
    if (s != null && b != null) { Test.assertMessage(numOf((s as Dictionary)["d"]) == rnd(d) && numOf((b as Dictionary)["dist"]) == rnd(d), "the summary and the upload carry it"); }
    return true;
}
