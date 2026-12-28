// RIDEFRAME on a Garmin watch: the data fields of run / ride / other (js/watchfields.js FIELDS), the built-in config
// (= compact(defaults(), null, NEXT_VER) in js/watchfields.js, used until GET /api/watch/config answered once) and the text of a field
// during a recording (js/watchfields.js fieldText). Keep in step with the JS.
// 1.13.0 (js 1.12.2, the configurator): run and the other sports got the graphics and more fields, "map" (the map screen, a page of its
// own: ["map"]), the pool swim's fields (the twin has no swim recording yet: only their texts and labels are here)
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;

// 1.12. (js FUEL_DEF): the fuel reminder's default minutes (drink, eat; 0 = off), the ride config's "dr" / "ea"
const FUEL_DR = 15;
const FUEL_EA = 45;
const POOL_DEF = 25;   // 1.13.0 (js POOL_DEF): the pool's length, the swim config's "pool"

module Fields {
    // js: FIELDS[sp]: the field ids each sport can show
    function ids(sp as String) as Array<String> {
        if (sp.equals("run")) { return ["pace", "lapPace", "avgPace", "dist", "lapDist", "time", "lapTime", "hr", "hrZone", "cadence", "kcal", "clock", "climb", "hrBar", "elev", "map"] as Array<String>; }
        if (sp.equals("ride")) {
            return ["power3s", "power", "avgPower", "speed", "avgSpeed", "dist", "time", "hr", "hrZone", "cadence", "climb", "kcal", "clock", "np",
                    "lapPower", "lapTime", "lapDist", "lapHrMax", "lapHr", "lapNo", "grade", "batt", "pmBatt", "fuel", "hrBar", "elev", "map"] as Array<String>;
        }
        if (sp.equals("swim")) { return ["lengths", "swDist", "time", "pace100", "strokeRate", "hr", "restT", "clock", "lapTime", "kcal"] as Array<String>; } // 1.13.0
        return ["hr", "hrZone", "time", "clock", "kcal", "dist", "speed", "avgSpeed", "pace", "climb", "lapTime", "lapDist", "cadence", "hrBar", "elev", "map"] as Array<String>;
    }
    function known(sp as String, id as String) as Boolean { return ids(sp).indexOf(id) >= 0; }
    // js: isWidget(id) (1.12.): hrBar (the heart rate zones as a bar) and elev (the elevation profile) draw no number; 1.13.0 map (a page of its own)
    function isWidget(id as String) as Boolean { return id.equals("hrBar") || id.equals("elev") || id.equals("map"); }
    // js: FIELDS[sp][id].l
    function label(id as String) as String {
        if (id.equals("pace")) { return "Pace"; }
        if (id.equals("lapPace")) { return "Lap pace"; }
        if (id.equals("avgPace")) { return "Avg pace"; }
        if (id.equals("dist")) { return "Distance"; }
        if (id.equals("lapDist")) { return "Lap dist"; }
        if (id.equals("time")) { return "Time"; }
        if (id.equals("lapTime")) { return "Lap time"; }
        if (id.equals("hr")) { return "Heart rate"; }
        if (id.equals("hrZone")) { return "HR zone"; }
        if (id.equals("cadence")) { return "Cadence"; }
        if (id.equals("kcal")) { return "Calories"; }
        if (id.equals("clock")) { return "Clock"; }
        if (id.equals("climb")) { return "Climb"; }
        if (id.equals("power3s")) { return "Power 3s"; }
        if (id.equals("power")) { return "Power"; }
        if (id.equals("avgPower")) { return "Avg power"; }
        if (id.equals("speed")) { return "Speed"; }
        if (id.equals("avgSpeed")) { return "Avg speed"; }
        if (id.equals("np")) { return "NP"; }
        if (id.equals("lapPower")) { return "Lap power"; } // 1.12.
        if (id.equals("lapHrMax")) { return "Lap max HR"; }
        if (id.equals("lapHr")) { return "Lap HR"; }
        if (id.equals("lapNo")) { return "Lap"; }
        if (id.equals("grade")) { return "Grade"; }
        if (id.equals("batt")) { return "Battery"; }
        if (id.equals("pmBatt")) { return "PM battery"; }
        if (id.equals("fuel")) { return "Fuel"; }
        if (id.equals("hrBar")) { return "HR zones"; }
        if (id.equals("elev")) { return "Elevation"; }
        if (id.equals("map")) { return "Map"; } // 1.13.0: the map screen, the pool swim
        if (id.equals("lengths")) { return "Lengths"; }
        if (id.equals("swDist")) { return "Distance"; }
        if (id.equals("pace100")) { return "Pace"; }
        if (id.equals("strokeRate")) { return "Stroke rate"; }
        if (id.equals("restT")) { return "Rest"; }
        return id;
    }
    // js: FIELDS[sp][id].u
    function unit(sp as String, id as String) as String {
        if (id.equals("pace") || id.equals("lapPace") || id.equals("avgPace")) { return "/km"; }
        if (id.equals("dist") || id.equals("lapDist")) { return "km"; }
        if (id.equals("hr") || id.equals("lapHr") || id.equals("lapHrMax")) { return "bpm"; }
        if (id.equals("cadence")) { return sp.equals("ride") ? "rpm" : "spm"; }
        if (id.equals("kcal")) { return "kcal"; }
        if (id.equals("climb") || id.equals("elev")) { return "m"; }
        if (id.equals("power3s") || id.equals("power") || id.equals("avgPower") || id.equals("np") || id.equals("lapPower")) { return "W"; }
        if (id.equals("grade") || id.equals("batt") || id.equals("pmBatt")) { return "%"; }
        if (id.equals("speed") || id.equals("avgSpeed")) { return "km/h"; }
        if (id.equals("swDist")) { return "m"; } // 1.13.0: the pool swim
        if (id.equals("pace100")) { return "/100m"; }
        if (id.equals("strokeRate")) { return "spm"; }
        return "";
    }

    // js: compact(defaults(), null, NEXT_VER) - must stay identical (1.13.4: no "lap": no auto lap; a cached config's "lap" is ignored) (tools/watchoutdoor-test.mjs compares it). 1.13.0: the map screen
    // (["map"]) last for run and ride, other with map / vib, the pool swim (kept; the watch has no swim recording yet)
    function defaultCfg() as Dictionary {
        return {
            "v" => 1,
            "run" => { "p" => [["pace", "dist", "time", "hr"], ["lapPace", "lapDist", "avgPace", "hrZone"], ["map"]], "map" => 1, "seg" => 1, "pause" => 0, "vib" => 1 },
            // 1.12. (js RIDE_PAGES): main, training, terrain, overview, the lap page; the fuel reminder's minutes
            "ride" => { "p" => [["time", "power3s", "speed", "hr", "dist"], ["lapPower", "hrBar", "lapTime", "cadence"], ["grade", "elev", "climb", "dist"],
                                ["clock", "fuel", "kcal", "batt", "pmBatt"], ["lapNo", "lapPower", "lapTime", "lapHrMax", "lapHr"], ["map"]],
                        "map" => 1, "seg" => 1, "pause" => 1, "vib" => 1, "dr" => FUEL_DR, "ea" => FUEL_EA },
            "other" => { "p" => [["hr", "time", "clock", "kcal"]], "map" => 0, "vib" => 1 },
            "swim" => { "p" => [["time", "swDist", "pace100", "lengths"], ["restT", "hr", "strokeRate", "clock"]], "vib" => 1, "pool" => POOL_DEF },
            "more" => [["Walk", "Walk"], ["Hike", "Hike"], ["Yoga", "Yoga"], ["Workout", "Workout"]],
            "w" => [],
            "tp" => ["wk", "body", "stats", "dist"]  // 28.11.: the trainer's pages after the target page (js TRAINER_DEF); 1.15.2: "dist"
        } as Dictionary;
    }

    function two(n as Number) as String { return n.format("%02d"); }
    // js: hms(s)
    function hms(s as Number) as String {
        if (s < 0) { s = 0; }
        var h = s / 3600, m = (s % 3600) / 60;
        return (h > 0 ? h.toString() + ":" + two(m) : m.toString()) + ":" + two(s % 60);
    }
    // js: pace(sec, m): min:s per km over m metres in sec seconds
    function pace(sec as Float, m as Float) as String {
        if (!(m > 5.0) || !(sec > 0.0) || sec / m * 1000.0 > 3600.0) { return "--:--"; }
        var x = rnd(sec / m * 1000.0);
        return (x / 60).toString() + ":" + two(x % 60);
    }
    // js: km(m)
    function km(m as Float) as String { return (m / 1000.0).format(m < 100000.0 ? "%.2f" : "%.1f"); }
    // js: zoneOf(hr, max): below 60 % of max zone 1 ... above 90 % zone 5
    function zoneOf(hr as Number, max as Number) as Number {
        if (hr <= 0) { return 0; }
        var z = 1, f = [0.6, 0.7, 0.8, 0.9] as Array<Float>;
        for (var i = 0; i < f.size(); i++) { if (hr >= f[i] * max) { z++; } }
        return z;
    }
    // 1234 -> "1,234" (js: the kcal field)
    function thousands(n as Number) as String {
        var s = n.toString();
        if (n < 1000) { return s; }
        var r = "", k = s.length();
        for (var i = 0; i < k; i++) {
            if (i > 0 && (k - i) % 3 == 0) { r += ","; }
            r += s.substring(i, i + 1) as String;
        }
        return r;
    }

    // js: fuelTxt(R) (1.12.): the next fuel reminder, "Drink in 6 min" / "Eat in 21 min" (the sooner one; both at once: eat), "--" both off
    function fuelTxt(R as Rec) as String {
        var a = R.drI > 0 ? R.drk - R.t : -1, b = R.eaI > 0 ? R.eak - R.t : -1;
        if (a < 0 && b < 0) { return "--"; }
        var eat = b >= 0 && (a < 0 || b <= a), s = eat ? b : a, m = (s + 59) / 60;
        return (eat ? "Eat" : "Drink") + " in " + (m < 1 ? 1 : m).toString() + " min";
    }
    // js: fieldText(id, R, now): the text of field id (the unit comes from unit())
    function text(id as String, R as Rec) as String {
        var lapT = R.t - R.lapT0, lapD = R.d - R.lapD0;
        if (id.equals("pace")) { return R.v > 0.5 ? pace(1000.0 / R.v, 1000.0) : "--:--"; }
        if (id.equals("lapPace")) { return pace(lapT.toFloat(), lapD); }
        if (id.equals("avgPace")) { return pace(R.t.toFloat(), R.d); }
        if (id.equals("dist")) { return km(R.d); }
        if (id.equals("lapDist")) { return km(lapD); }
        if (id.equals("time")) { return hms(R.t); }
        if (id.equals("lapTime")) { return hms(lapT); }
        if (id.equals("hr")) { return R.hr > 0 ? R.hr.toString() : "--"; }
        if (id.equals("hrZone")) { return R.hr > 0 ? "Z" + zoneOf(R.hr, R.hrMax).toString() : "--"; }
        if (id.equals("cadence")) { return R.cad > 0 ? R.cad.toString() : "--"; }
        if (id.equals("kcal")) { return thousands(rnd(R.kcal)); }
        if (id.equals("clock")) { var c = System.getClockTime(); return c.hour.toString() + ":" + two(c.min); }
        if (id.equals("climb")) { return rnd(R.gain).toString(); }
        if (id.equals("power3s")) {
            if (R.p3N == 0) { return "--"; }
            var a = 0;
            for (var i = 0; i < R.p3N; i++) { a += R.p3[i]; }
            return rnd(a.toFloat() / R.p3N).toString();
        }
        if (id.equals("power")) { return R.pw.toString(); }
        if (id.equals("avgPower")) { return R.t > 0 ? rnd(R.pwSum / R.t).toString() : "--"; }
        if (id.equals("speed")) { return (R.v * 3.6).format("%.1f"); }
        if (id.equals("avgSpeed")) { return R.t > 0 ? (R.d / R.t * 3.6).format("%.1f") : "0.0"; }
        if (id.equals("np")) {
            if (R.npN == 0) { return "--"; }
            var np = Math.pow(R.np4 / R.npN, 0.25) as Float; // VERIFY: Math.pow returns a Float here (Toybox.Math.pow: Numeric)
            return rnd(np.toFloat()).toString();
        }
        // 1.12.: the lap's power and heart rate (lapP0 / lapH0 / lapN0 = the sums at its start), the gradient, the batteries, the fuel reminder
        if (id.equals("lapPower")) { return lapT > 0 ? rnd((R.pwSum - R.lapP0) / lapT).toString() : "--"; }
        if (id.equals("lapHrMax")) { return R.lhMax > 0 ? R.lhMax.toString() : "--"; }
        if (id.equals("lapHr")) { return R.hrN - R.lapN0 > 0 ? rnd((R.hrS - R.lapH0).toFloat() / (R.hrN - R.lapN0)).toString() : "--"; }
        if (id.equals("lapNo")) { return (R.lapN + 1).toString(); }
        if (id.equals("grade")) { var g = R.gr; return g == null ? "--" : (rnd((g as Float) * 10.0) / 10.0).format("%.1f"); }
        if (id.equals("batt")) { return R.batt >= 0 ? R.batt.toString() : "--"; }
        if (id.equals("pmBatt")) { return R.pmBatt >= 0 ? R.pmBatt.toString() : "--"; }
        if (id.equals("fuel")) { return fuelTxt(R); }
        if (id.equals("elev")) { var al = R.alt; return al == null ? "--" : rnd(al as Float).toString(); }
        // 1.13.0 (js 1.12.2), the pool swim: R.lens = lengths, R.d = metres, R.strk = strokes a minute, R.restS = seconds at the wall (-1 = swimming)
        if (id.equals("lengths")) { return R.lens.toString(); }
        if (id.equals("swDist")) { return thousands(rnd(R.d)); }
        if (id.equals("pace100")) { return pace(R.t.toFloat(), R.d * 10.0); } // pace() is per km: 100 m at a tenth of the speed
        if (id.equals("strokeRate")) { return R.strk > 0 ? R.strk.toString() : "--"; }
        if (id.equals("restT")) { return R.restS >= 0 ? hms(R.restS) : "--"; }
        return "--";
    }
}
