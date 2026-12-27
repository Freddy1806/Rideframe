// 1.15.1: two trainers in one room (the watch took the one the laptop rode): the one used last connects by itself only when it is the
// only one around for T_SEE_S; the account's names for the trainers (config "tn") in the list, its sub lines and the connected step, and
// the trainer's Bluetooth name in the upload ("tr") only with a server that sent "tn". Same cases as tools/watchtrainer-test.mjs.
// Only in test builds ((:test), monkey.jungle).
import Toybox.Lang;
import Toybox.Test;

(:test)
module NameKit {
    const MINE = "KICKR CORE 2 5A1F";
    const DAD = "KICKR CORE 2 9C3E";
    function dev(n as String, rssi as Number) as Dictionary { return { "name" => n, "ftms" => true, "cps" => true, "rssi" => rssi } as Dictionary; }
    function found(l as Array) as Dictionary { return { "k" => "found", "list" => l } as Dictionary; }
    // the name of the last "pair" the link asked the radio for, "" = none
    function paired(L as TLink) as String {
        var r = "";
        for (var i = 0; i < L.act.size(); i++) { if ("pair".equals(L.act[i]["k"])) { r = L.act[i]["name"] as String; } }
        return r;
    }
    function at(L as TLink, i as Number) as String { return L.list[i]["name"] as String; }
}

(:test)
function trainerAlone(logger as Logger) as Boolean {
    var now = 1700000000, mine = NameKit.MINE, dad = NameKit.DAD;
    // alone: after T_SEE_S
    var A = new TLink(mine, false);
    A.scan(now); A.bleEv(now + 1, NameKit.found([NameKit.dev(mine, -50)]));
    A.tick(now + T_SEE_S);
    Test.assertMessage(A.st == TL_SCAN && NameKit.paired(A).length() == 0, "alone: it looks around first");
    A.tick(now + 1 + T_SEE_S);
    Test.assertMessage(A.st == TL_CONN && mine.equals(NameKit.paired(A)), "alone: then it connects by itself");
    // two: the list, the one used last on top though weaker, nothing by itself; other signals do not move the rows
    var B = new TLink(mine, false);
    B.scan(now); B.bleEv(now, NameKit.found([NameKit.dev(dad, -40)]));
    var g = B.gen;
    B.bleEv(now + 1, NameKit.found([NameKit.dev(dad, -40), NameKit.dev(mine, -80)]));
    Test.assertMessage(B.list.size() == 2 && mine.equals(NameKit.at(B, 0)) && B.gen == g + 1, "two: the one used last on top, a new menu");
    B.bleEv(now + 10, NameKit.found([NameKit.dev(dad, -20), NameKit.dev(mine, -95)]));
    B.tick(now + 60);
    Test.assertMessage(B.st == TL_SCAN && mine.equals(NameKit.at(B, 0)) && B.gen == g + 1 && NameKit.paired(B).length() == 0, "two: a minute later still the list");
    // the rider's choice does not connect: the one used last is not taken instead
    B.choose(dad, now + 60); B.tick(now + 61 + T_CONN_S);
    Test.assertMessage(B.st == TL_SCAN && B.byHand, "no connection: the list again");
    B.bleEv(now + 80, NameKit.found([NameKit.dev(mine, -50)])); B.tick(now + 120);
    Test.assertMessage(B.st == TL_SCAN && dad.equals(NameKit.paired(B)), "the other one is not taken instead");
    // lost in the ride: only this ride's trainer, at once
    var C = new TLink(mine, false);
    C.st = TL_LOST; C.ever = true; C.name = dad;
    C.bleEv(now, NameKit.found([NameKit.dev(mine, -30)]));
    Test.assertMessage(C.st == TL_LOST, "lost: not the other one");
    C.bleEv(now, NameKit.found([NameKit.dev(mine, -30), NameKit.dev(dad, -80)]));
    Test.assertMessage(C.st == TL_CONN && dad.equals(NameKit.paired(C)), "lost: this ride's, at once");
    return true;
}

(:test)
function trainerNames(logger as Logger) as Boolean {
    var now = 1700000000, mine = NameKit.MINE, dad = NameKit.DAD, dc = SmokeKit.smokeDc();
    var cfg = Fields.defaultCfg();
    cfg["tn"] = { mine => "Mine", dad => "WWWWWWWWWWWWWWWW" } as Dictionary;
    var F = new Flow(SmokeKit.smokeSetup(), true, [], cfg, "trainer", mine, null, null);
    F.handle(E_ITEM, now, F.homeItems().indexOf("trainer"));
    F.handle(E_START, now, null);
    Test.assertMessage(F.scr == S_TSCAN, "Free ride: the trainer step");
    F.handle(E_BLE, now, NameKit.found([NameKit.dev(dad, -40), NameKit.dev(mine, -80), NameKit.dev("Tacx Neo 2T", -90)]));
    var r = F.listItems();
    Test.assertMessage(r.size() == 4 && "Mine".equals(r[0]) && "WWWWWWWWWWWWWWWW".equals(r[1]) && "Tacx Neo 2T".equals(r[2]), "the rows: the names");
    Test.assertMessage(("Last used, " + mine + "|" + mine).equals(Draw.tscanSub(F, 0)) && dad.equals(Draw.tscanSub(F, 1)) && "Smart trainer, ERG|Smart trainer".equals(Draw.tscanSub(F, 2)), "the sub lines: the Bluetooth names");
    Test.assertMessage("Wahoo KICKR CORE 2 5A1F|CORE 2 5A1F".equals(Draw.btSub("Wahoo KICKR CORE 2 5A1F")) && mine.equals(Draw.btSub(mine)), "a long one: also its last words");
    NavKit.show(F, "tscan with names");
    F.handle(E_ITEM, now, 1);
    Test.assertMessage(F.link.st == TL_CONN && dad.equals(F.link.name), "chosen: connects by its Bluetooth name");
    Draw.screen(dc, F, new Palette(), now, null);
    Test.assertMessage("Unknown".equals(F.nickOf("Unknown")), "no name: the Bluetooth name");
    return true;
}
