// RIDEFRAME on a Garmin watch, 1.15.0 (23.12., the owner: "plan a route in the app, send it to the watch, with the original climbing, and
// simulate an e-bike"): the route ride on the indoor trainer, a port of js/watchroute.js and of the functions marked "watch" in js/ebike.js
// (one function per function, tested in Node: tools/watchroute-test.mjs; the same numbers here: garmin/tests/ZzRouteRideTest.mc). Pure model
// and ride state: Flow.mc drives it (S_TPICK's route list, S_TREC's route pages, S_SUPP), Trainer.mc setGrade gives the trainer its gradient.
// The server's data (GET /api/watch/profile?id=): { id, name, dist, climb, e0 (dm), dd: [m], de: [dm], st: [m], ph: [kg x10, crr x10000,
// cda x100], eb? { n, kg, crr, cda, mw, nm, eff, wh, cap, m, md: [[name, %]], pw, nd: [[Wh]] } }: point 0 is (0 m, e0), point k the sums of
// the first k deltas. All numbers may come as Number, Long, Float or Double (fltOf / wkNum).
// Float has 32 bits: at 48 km a metre value is still good to 4 mm, the ride's sums (one step a second) to a few metres over hours.
import Toybox.Lang;
import Toybox.Math;

// the support (js RM_OFF, RM_AUTO): a mode of the bike 0 .. n - 1, else off or automatic
const RM_OFF = -2;
const RM_AUTO = -1;
const AUTO_S = 10;       // Auto looks at the battery this often (s) and moves by at most AUTO_STEP points of support
const AUTO_STEP = 15.0;
// what a second brought (RouteRide.sec, bits): a stage ended, the route ended, the battery ran empty
const RE_STAGE = 1;
const RE_FINISH = 2;
const RE_EMPTY = 4;
const PROF_MAX = 600;    // points of a profile at most (the server sends up to 300)
// js/ebike.js: full support up to CUT_KMH - 1, none from CUT_KMH - 1 + FADE_KMH on; the electronics (W); a cadence when none comes; Auto's reserve
const CUT_KMH = 25.0;
const FADE_KMH = 1.5;
const BASE_W = 3.0;
const CAD_PLAN = 75;
const RESERVE = 0.05;
const RR_G = 9.81;       // js/ebike.js G, RHO, DRIVE
const RR_RHO = 1.2;
const RR_DRIVE = 0.975;

function clampF(v as Float, lo as Float, hi as Float) as Float { return v < lo ? lo : (v > hi ? hi : v); }
// js: nOf(v, d): a number, else d
function numD(v, d as Float) as Float { return wkNum(v) ? fltOf(v) : d; }

// ---- the e-bike model (js/ebike.js, the functions marked "watch") ----
// js: fade(v): how much of the support is left at v (m/s)
function fade(v as Float) as Float {
    var k = v * 3.6, a = CUT_KMH - 1.0;
    return k <= a ? 1.0 : (k >= a + FADE_KMH ? 0.0 : 1.0 - (k - a) / FADE_KMH);
}
// js: motorW(sys, factorPct, riderW, v, cad): the motor's watts: a share of the rider's, at most its peak and its torque at this cadence
function motorW(E as RouteEb, f as Float, pw as Number, v as Float, cad as Number) as Float {
    if (pw < 5 || f <= 0.0) { return 0.0; }
    var tq = E.nm * 2.0 * Math.PI * (cad > 0 ? cad : 0) / 60.0, m = pw * f / 100.0;
    if (m > E.maxW) { m = E.maxW; }
    if (m > tq) { m = tq; }
    return m.toFloat() * fade(v);
}
// js: drainWh(sys, mW): what the battery pays for one second (Wh)
function drainWh(E as RouteEb, m as Float) as Float { return (m / E.eff + BASE_W) / 3600.0; }
// js: rideStep(v, riderW, mW, gradePct, 1, M) = js/physics.js step with the bike's numbers: the speed (m/s) one second later.
// sin and cos of atan(g / 100) without the trigonometry
function rideStep(v as Float, w as Float, g as Float, P as RouteProf) as Float {
    var s = g / 100.0, h = Math.sqrt(1.0 + s * s).toFloat();
    var fg = P.kg * RR_G * s / h, fr = P.kg * RR_G / h * P.crr, fa = 0.5 * RR_RHO * P.cda * v * v, fp = w * RR_DRIVE / (v > 1.0 ? v : 1.0);
    var nv = v + (fp - fg - fr - fa) / (P.kg * 1.04);
    if (nv < 0.0) { nv = 0.0; }
    if (w < 1.0 && nv < 0.4 && g >= 0.0) { nv = 0.0; }
    return nv > 30.0 ? 30.0 : nv;
}
// js: feelGrade(gradePct, mW, v, kg): the gradient for the trainer, so the legs feel the motor: the road's minus the motor's push, -15 .. 20 %
function feelGrade(g as Float, m as Float, v as Float, kg as Float) as Float {
    return clampF(g - 100.0 * (m * RR_DRIVE) / (kg * RR_G * (v > 2.5 ? v : 2.5)), -15.0, 20.0);
}
// js: needFrom(nd, r, x, len): Wh still needed from metre x with mode r (row r of the table)
function needFrom(row as Array<Float>, x as Float, len as Number) as Float {
    var n = row.size() - 1, u = (len > 0 ? clampF(x / len, 0.0, 1.0) : 1.0) * n, k = u.toNumber();
    if (k > n - 1) { k = n - 1; }
    return row[k] + (row[k + 1] - row[k]) * (u - k);
}
// js: autoFactor(plan, x, len, left): Auto's support (%) at metre x with left Wh: the strongest whose need for the rest fits the battery
// minus the reserve; between two modes in proportion
function autoFactor(E as RouteEb, x as Float, len as Number, left as Float) as Float {
    var b = left - E.cap * RESERVE, pf = 0.0, pn = 0.0;
    if (b <= 0.0) { return 0.0; }
    for (var r = 0; r < E.nd.size(); r++) {
        var need = needFrom(E.nd[r], x, len), f = E.pct[r];
        if (need > b) { return need > pn ? pf + (f - pf) * (b - pn) / (need - pn) : pf; }
        pf = f; pn = need;
    }
    return pf;
}

// js: newEb(p): the e-bike of a profile: its motor (maxW, nm, eff), its battery (wh usable, cap printed), its modes (md the names, pct their
// support), the table nd (Wh), m the mode it starts with; ok false: none / not usable (js null)
class RouteEb {
    var ok as Boolean = false;
    var n as String = "E-bike";
    var maxW as Float = 250.0;
    var nm as Float = 50.0;
    var eff as Float = 0.78;
    var wh as Float = 0.0;
    var cap as Float = 0.0;
    var m as Number = RM_AUTO;
    var md as Array<String> = [] as Array<String>;
    var pct as Array<Float> = [] as Array<Float>;
    var nd as Array<Array<Float>> = [] as Array<Array<Float>>;
    function initialize(p) {
        if (!(p instanceof Dictionary)) { return; }
        var d = p as Dictionary, a = arrOf(d["md"]), q = arrOf(d["nd"]);
        if (a.size() < 1 || a.size() > 5 || q.size() != a.size()) { return; }
        for (var r = 0; r < a.size(); r++) {
            var x = arrOf(a[r]), y = arrOf(q[r]);
            if (x.size() < 2 || y.size() < 2 || numD(x[1], 0.0) <= 0.0) { return; }
            var z = [] as Array<Float>;
            for (var i = 0; i < y.size(); i++) { z.add(numD(y[i], 0.0)); }
            md.add(x[0] instanceof String ? x[0] as String : "Mode"); pct.add(fltOf(x[1])); nd.add(z);
        }
        wh = numD(d["wh"], 0.0); eff = numD(d["eff"], 78.0) / 100.0;
        if (wh <= 0.0 || eff <= 0.0) { return; }
        cap = numD(d["cap"], wh); maxW = numD(d["mw"], 250.0); nm = numD(d["nm"], 50.0);
        var k = rnd(numD(d["m"], -1.0));
        m = k >= 0 && k < md.size() ? k : RM_AUTO;
        if (d["n"] instanceof String) { n = d["n"] as String; }
        ok = true;
    }
}

// js: newProf(j) and the functions on it: the profile as two flat lists (d: metres along, e: decimetres), the stage ends; ok false: the answer
// is no profile (js null). up = the sum of its rises (m), hi / lo in dm, eb = the e-bike (null: a plain bike)
class RouteProf {
    var ok as Boolean = false;
    var id as String = "";
    var name as String = "Route";
    var n as Number = 0;                  // segments (points - 1)
    var d as Array<Number> = [0] as Array<Number>;
    var e as Array<Number> = [0] as Array<Number>;
    var len as Number = 0;
    var up as Float = 0.0;
    var hi as Number = 0;
    var lo as Number = 0;
    var st as Array<Number> = [] as Array<Number>;
    var kg as Float = 85.0;
    var crr as Float = 0.004;
    var cda as Float = 0.34;
    var eb as RouteEb or Null = null;
    var cl as Array<Number> = [] as Array<Number>;   // the columns drawn last (cols)

    function initialize(j) {
        if (!(j instanceof Dictionary)) { return; }
        var o = j as Dictionary;
        if (!(o["id"] instanceof String) || !(o["dd"] instanceof Array) || !(o["de"] instanceof Array)) { return; }
        var dd = o["dd"] as Array, de = o["de"] as Array, k = dd.size();
        if (k < 1 || k > PROF_MAX || de.size() != k) { return; }
        id = o["id"] as String;
        if (o["name"] instanceof String) { name = o["name"] as String; }
        n = k; d = new [k + 1] as Array<Number>; e = new [k + 1] as Array<Number>;
        var x = 0, h = rnd(numD(o["e0"], 0.0)), s = 0;
        d[0] = 0; e[0] = h; hi = h; lo = h;
        for (var i = 0; i < k; i++) {
            var a = rnd(numD(dd[i], 0.0)), b = rnd(numD(de[i], 0.0));
            if (a < 1) { return; }
            x += a; h += b; d[i + 1] = x; e[i + 1] = h;
            if (b > 0) { s += b; }
            if (h > hi) { hi = h; }
            if (h < lo) { lo = h; }
        }
        len = x; up = s / 10.0;
        var l = arrOf(o["st"]), last = 0;
        for (var i1 = 0; i1 < l.size(); i1++) { var m = rnd(numD(l[i1], 0.0)); if (m > last && m < len) { st.add(m); last = m; } }
        st.add(len);
        var E = new RouteEb(o["eb"]), p0 = null, p1 = null, p2 = null;
        if (E.ok) { eb = E; var q = o["eb"] as Dictionary; p0 = q["kg"]; p1 = q["crr"]; p2 = q["cda"]; }
        else { var ph = arrOf(o["ph"]); if (ph.size() >= 3) { p0 = ph[0]; p1 = ph[1]; p2 = ph[2]; } }
        kg = clampF(numD(p0, 850.0) / 10.0, 30.0, 300.0); crr = clampF(numD(p1, 40.0) / 10000.0, 0.001, 0.04); cda = clampF(numD(p2, 34.0) / 100.0, 0.1, 1.5);
        ok = true;
    }
    // js: profSeg(P, x, i): the segment that holds metre x, from i on (the ride only moves forward)
    function seg(x as Float, i as Number) as Number { while (i < n - 1 && d[i + 1] <= x) { i++; } return i; }
    // js: profEle(P, x, i): the height (dm) at metre x of segment i
    function ele(x as Float, i as Number) as Float {
        var a = d[i], b = d[i + 1], u = x >= b ? 1.0 : (x <= a ? 0.0 : (x - a) / (b - a));
        return e[i] + (e[i + 1] - e[i]) * u;
    }
    // js: profGrade(P, i): the gradient of segment i, percent
    function grade(i as Number) as Float { return (e[i + 1] - e[i]) * 10.0 / (d[i + 1] - d[i]); }
    // js: profCols(P, n): the profile as c columns for the screen: the height (dm) in the middle of each, made once per width
    function cols(c as Number) as Array<Number> {
        if (cl.size() == c) { return cl; }
        var r = new [c] as Array<Number>, i = 0;
        for (var k = 0; k < c; k++) { var x = len * (k + 0.5) / c; i = seg(x, i); r[k] = rnd(ele(x, i)); }
        cl = r;
        return r;
    }
    // js: rrAt(P, k), rrName(P, md): the mode at place k of the order Off, the bike's modes, Auto; its name
    function modeAt(k as Number) as Number { var E = eb; return k <= 0 || E == null ? RM_OFF : (k > E.md.size() ? RM_AUTO : k - 1); }
    function modeName(m as Number) as String { var E = eb; return m == RM_OFF || E == null ? "Off" : (m == RM_AUTO ? "Auto" : E.md[m]); }
}

// js: newRr(P) and the functions on it (R): the ride: x (m), v (m/s), up (m climbed), bat (Wh left), md (RM_OFF, RM_AUTO or the mode), f
// (support, %), i (the segment), s (the stage under way), done; g (the road's gradient, %), m (motor W), fg (the trainer's gradient in 0.1 %),
// t (seconds ridden); of the stage that ended last sd (m) / su (m climbed), sx / sup where the one under way began
class RouteRide {
    var P as RouteProf;
    var x as Float = 0.0;
    var v as Float = 0.0;
    var up as Float = 0.0;
    var bat as Float = 0.0;
    var md as Number = RM_OFF;
    var f as Float = 0.0;
    var i as Number = 0;
    var s as Number = 0;
    var done as Boolean = false;
    var g as Float = 0.0;
    var m as Float = 0.0;
    var fg as Number = 0;
    var t as Number = 0;
    var sd as Number = 0;
    var su as Float = 0.0;
    var sx as Number = 0;
    var sup as Float = 0.0;

    function initialize(p as RouteProf) {
        P = p; g = p.grade(0);
        var E = p.eb;
        if (E != null) { bat = E.wh; mode(E.m); }
        fg = rnd(feelGrade(g, 0.0, 0.0, p.kg) * 10.0);
    }
    // js: rrMode(R, md): the rider's choice: it counts at once (Auto starts at the support that just lasts from here, then moves in small steps)
    function mode(k as Number) as Void {
        var E = P.eb;
        if (E == null) { return; }
        md = k; f = k == RM_OFF ? 0.0 : (k == RM_AUTO ? autoFactor(E, x, P.len, bat) : E.pct[k]);
    }
    // js: rrIx(R): the mode's place in the order Off, the bike's modes, Auto; rrNext(R, d): the one up (d > 0) or down, it stops at both ends
    function ix() as Number { var E = P.eb; return md == RM_OFF || E == null ? 0 : (md == RM_AUTO ? E.md.size() + 1 : md + 1); }
    function next(d as Number) as Number { var E = P.eb, k = ix() + (d > 0 ? 1 : -1), h = E != null ? E.md.size() + 1 : 0; return P.modeAt(k < 0 ? 0 : (k > h ? h : k)); }

    // js: rrSec(R, pw, cad): one second with the trainer's power and cadence (none: CAD_PLAN) -> the bits RE_*. After the finish the road is
    // flat, the motor off and the battery left alone. Nothing is allocated here
    function sec(pw as Number, cad as Number) as Number {
        var E = P.eb, r = 0;
        g = done ? 0.0 : P.grade(i); m = 0.0;
        if (E != null && !done) {
            if (md == RM_AUTO && t % AUTO_S == 0) { f += clampF(autoFactor(E, x, P.len, bat) - f, -AUTO_STEP, AUTO_STEP); }
            if (bat > 0.0) {
                m = motorW(E, f, pw, v, cad > 0 ? cad : CAD_PLAN); bat -= drainWh(E, m);
                if (bat <= 0.0) { bat = 0.0; r |= RE_EMPTY; }
            }
        }
        t++;
        v = rideStep(v, pw + m, g, P);
        go(x + v);
        if (!done && x >= P.st[s]) {
            var z = P.st[s];
            sd = z - sx; su = up - sup; sx = z; sup = up; s++;
            if (s >= P.st.size()) { done = true; g = 0.0; m = 0.0; r |= RE_FINISH; } else { r |= RE_STAGE; }
        }
        fg = done ? 0 : rnd(feelGrade(g, m, v, P.kg) * 10.0);
        return r;
    }
    // js: rrGo(R, x): on to metre x1: the rises on the way are the climb
    function go(x1 as Float) as Void {
        if (!done) {
            var h = P.ele(x, i), j = P.seg(x1, i), q = 0.0;
            while (i < j) { q = P.e[i + 1].toFloat(); if (q > h) { up += (q - h) / 10.0; } h = q; i++; }
            q = P.ele(x1, i);
            if (q > h) { up += (q - h) / 10.0; }
        }
        x = x1;
    }
    // js: rrLeft(R), rrUpLeft(R): metres and climb left on the route
    function left() as Float { return done || x >= P.len ? 0.0 : P.len - x; }
    function upLeft() as Float { return done || up >= P.up ? 0.0 : P.up - up; }
    // js: rrPct(R): the battery in percent of a full one (100 at the start; 0 only when it is empty)
    function pct() as Number {
        var E = P.eb;
        if (E == null || bat <= 0.0) { return 0; }
        var p = rnd(clampF(bat / E.wh, 0.0, 1.0) * 100.0);
        return p < 1 ? 1 : p;
    }
    // js: rrNeed(P, f, x): Wh needed from metre a to the finish with k % support: the table between two modes in proportion
    function need(k as Float, a as Float) as Float {
        var E = P.eb, pf = 0.0, pn = 0.0;
        if (E == null) { return 0.0; }
        for (var r = 0; r < E.nd.size(); r++) {
            var w = needFrom(E.nd[r], a, P.len), q = E.pct[r];
            if (k <= q) { return pn + (w - pn) * (k - pf) / (q - pf); }
            pf = q; pn = w;
        }
        return pn;
    }
    // js: rrEmpty(R): metres until the battery is empty with the support now (0: it is), -1 = it lasts to the finish
    function empty() as Float {
        if (done) { return -1.0; }
        if (bat <= 0.0) { return 0.0; }
        if (f <= 0.0) { return -1.0; }
        var n0 = need(f, x);
        if (n0 <= bat) { return -1.0; }
        var a = x, b = P.len.toFloat(); // the need falls along the route: where has it fallen by what the battery holds?
        for (var k = 0; k < 12; k++) { var c = (a + b) / 2.0; if (n0 - need(f, c) > bat) { b = c; } else { a = c; } }
        return a - x;
    }
    // js: rrSum(R, t): the summary's numbers: metres, climb (m), average speed (m/s) over secs seconds, stages done / in the route; with the
    // e-bike its name (null none), Wh used, % left
    function sum(secs as Number) as Dictionary {
        var E = P.eb;
        return { "rt" => P.id, "rn" => P.name, "d" => rnd(x), "up" => rnd(up), "v" => secs > 0 ? x / secs : 0.0, "sn" => s, "sN" => P.st.size(),
                 "ebn" => E != null ? E.n : null, "used" => E != null ? rnd(E.wh - bat) : 0, "left" => pct() };
    }
}
// js: rrBody(b, o): the route's numbers into the upload body b (POST /api/watch/activity: tools/watch-feed.mjs validateAct)
function rrBody(b as Dictionary, o as Dictionary) as Void {
    b["rt"] = o["rt"]; b["dist"] = o["d"]; b["climb"] = o["up"];
    if (o["ebn"] != null) { b["eb"] = { "n" => o["ebn"], "used" => o["used"], "left" => o["left"] }; }
}
