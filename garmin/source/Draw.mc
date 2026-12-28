// RIDEFRAME on a Garmin watch: drawing of every screen with the plain dc calls, scaled by the screen size (S = dc.getWidth()).
// 23.11.8: js/watchscreens.js is this file in JavaScript, function by function, with the same numbers (tools/watch-layout-test.mjs
// compares the fractional numbers of both files per function). The layout comes from the watch's own fonts: every text gets its rows
// from the font's box (dc.getFontHeight, Graphics.getFontAscent), a font falls back to the next smaller one where it does not fit its
// room (width, rows, the round screen), and a line without room is left out (in the order given per screen), so the fenix 8's font
// size setting (up to 1.45) never makes texts overlap. tools/watch-layout.mjs checks every screen on the five watches with the real fonts.
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.StringUtil;
import Toybox.System;
import Toybox.Time;
import Toybox.Time.Gregorian;

// AMOLED (fr265: the touch face) or MIP (fenix: 64 colours)
function isAmoled() as Boolean {
    var ds = System.getDeviceSettings();
    // VERIFY: DeviceSettings.requiresBurnInProtection (API 3.0) is true on AMOLED watches (doc page Toybox.System.DeviceSettings)
    return (ds has :requiresBurnInProtection) && ds.requiresBurnInProtection;
}
// 23.11.: a touchscreen (fr265, fenix 7 Pro / 7X Pro, fenix 8: all of them), not AMOLED, decides the touch-only parts (the "Hold to
// finish" pill)
function hasTouch() as Boolean {
    var ds = System.getDeviceSettings();
    // VERIFY (Toybox.System.DeviceSettings.isTouchScreen, API 1.0): true on the fenix 8 Solar 47 mm (and stays true with touch locked)
    return (ds has :isTouchScreen) && ds.isTouchScreen;
}
class Palette {
    var fg as Number; var dim as Number; var faint as Number; var acc as Number; var ink as Number; var hr as Number;
    var lbl as Number; var line as Number; var good as Number; var bad as Number; var far as Number; var path as Number;
    var cRun as Number; var cRide as Number; var cKraft as Number; var cOther as Number;
    var wWarm as Number; var wRec as Number; var wCool as Number;   // 28.11.: the workout builder's step colours (work = acc)
    var mip as Boolean;
    var wq as Array<Number> = [] as Array<Number>; var wqt as Array<Number> = [] as Array<Number>;
    function initialize() {
        var amoled = isAmoled();
        mip = !amoled;
        if (amoled) {
            fg = 0xF4F4EF; dim = 0x8B8B85; faint = 0x2C2C2A; ink = 0x0B0B0B; hr = 0xFF5A5A; lbl = 0xA3A39C; line = 0x3A3A37; good = 0x3DDC84; bad = 0xFF5A5A;
            far = faint; path = 0x6A6A66; cRun = 0xFF5A1F; cRide = 0xFF5A1F; cKraft = 0xFF5A1F; cOther = 0xFF5A1F; // orange is the one accent everywhere
        } else {
            fg = 0xFFFFFF; dim = 0xAAAAAA; faint = 0x555555; ink = 0x000000; hr = 0xFF5555; lbl = 0xFFFFFF; line = 0x555555; good = 0x55FF55; bad = 0xFF5555;
            far = dim; path = dim; cRun = 0xFF5500; cRide = 0xFF5500; cKraft = 0xFF5500; cOther = 0xFF5500;
        }
        acc = cKraft;
        // 28.11.: js/myworkouts.js STEP_TYPES (warm-up #f2b630, recover #2fb36b, cool-down #2f8fe0); MIP: the nearest of the 64 colours
        wWarm = amoled ? 0xF2B630 : 0xFFAA00; wRec = amoled ? 0x2FB36B : 0x00AA55; wCool = amoled ? 0x2F8FE0 : 0x00AAFF;
        // 1.14.0 (js P.wq, P.wqt): the watt dial's quarters (-5, +5, -1, +1) and their labels; MIP: the 64 colours' two greys
        wq = amoled ? [0x2E2E2B, 0x63635E, 0x232321, 0x52524E] as Array<Number> : [0x555555, 0xAAAAAA, 0x555555, 0xAAAAAA] as Array<Number>;
        wqt = amoled ? [fg, fg, fg, fg] as Array<Number> : [0xFFFFFF, 0x000000, 0xFFFFFF, 0x000000] as Array<Number>;
    }
}

// 23.11.8: where the screen drawn last put its rows (js/watchscreens.js LAY): the list rows [offset, y / S] (the start menu: [row, y / S]),
// the ready screen's route line (y / S, 0 = none) and the trainer's target zone (gT0 .. gT1, y / S). FlowDelegate.onTap / dragModeAt
// take them as drawn, so a tap always lands on the row the finger is on, whatever font the watch chose.
var gRows as Array = [] as Array;
var gRouteY as Float = 0.0;
var gT0 as Float = 0.0;
var gT1 as Float = 0.0;
// 1.13.1: the trainer's SKIP pill as drawn (y / S of its top and bottom, its half width / S; 0 = no pill), FlowDelegate.onTap
var gK0 as Float = 0.0;
var gK1 as Float = 0.0;
var gKw as Float = 0.0;
// 1.14.0 (the owner 08.12.: "no buttons, areas"; js WQ_T, WQ_R, WQ_N, WQ_L): the watt dial's labels (0 top left, 1 top right, 2 bottom
// left, 3 bottom right), its centre disc's radius / S, the points per edge of a quarter, the labels' offset from the centre / S
const WQ_T = ["-5", "+5", "-1", "+1"];
const WQ_R = 0.28;
const WQ_N = 13;
const WQ_L = 0.275;
// 1.13.1 (the owner: "everything is extremely jerky"): what Draw.list measured once and keeps per list (js/watchscreens.js LC): the title
// (listTitle: [key, S, y, text, ink bottom]), the counter (listCount: [key, y, text]), the lines at the bottom (listFoot: [key, S, lines,
// lift, top, texts]) and the rows' cut texts (fitC: text|font|width -> text, emptied with a new title)
var gLt as Array or Null = null;
var gLc as Array or Null = null;
var gLf as Array or Null = null;
// 1.13.3 (the owner on the fenix 8: "much slower than Garmin's own apps"; js FM, PF, MX, LC.ps, cacheFor): what a frame measured is kept for
// the next: the fonts' metrics (gFm: font -> [up, dn without / with descenders, height, ascent]; up / dn asked the watch twice each, hundreds
// of calls a frame), the fitted texts (gPf: fit of pick by text, font, width; it replaces 1.13.1's gFit), valIn's, colDx's, numIn's ...
// choices (gMx, by the values' shape: their digits as 0, the system fonts' digits are one width), the exercise list's sub line (gPs: [the
// list model, the selection, the line]). All of it belongs to one screen width and font size (gFmS, gFmH: the font size setting may change
// while the app runs): another empties them (cacheFor)
var gFm as Dictionary = {} as Dictionary;
var gPf as Dictionary = {} as Dictionary;
var gMx as Dictionary = {} as Dictionary;
var gPs as Array or Null = null;
var gFmS as Number = 0;
// 1.13.5 (js LC.fb, LC.fl): the fuel banner's layout (fuelLay) and the lap / PR flash's (flashLay), measured once per banner
var gFb as Array or Null = null;
var gFl as Array or Null = null;
var gFmH as Number = 0;

// The screen constants (S_START ...) are globals from Flow.mc.
module Draw {
    const VC = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;
    const VL = Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER;
    const XT = Graphics.FONT_XTINY;
    const TI = Graphics.FONT_TINY;
    const SM = Graphics.FONT_SMALL;
    const ME = Graphics.FONT_MEDIUM;
    const LA = Graphics.FONT_LARGE;
    const NMI = Graphics.FONT_NUMBER_MILD;
    const NME = Graphics.FONT_NUMBER_MEDIUM;
    const NHO = Graphics.FONT_NUMBER_HOT;
    const NTH = Graphics.FONT_NUMBER_THAI_HOT;
    const R0 = 0.47;     // texts stay inside this circle (fraction of S: 0.5 - the 0.03 S margin)
    const PF_MAX = 48;   // 1.13.3: the most texts gPf keeps, the most choices gMx keeps (then they start again)
    const MX_MAX = 48;

    function clock(s as Number) as String {
        if (s < 0) { s = 0; }
        var h = s / 3600, m = (s % 3600) / 60, x = s % 60;
        return h > 0 ? h.toString() + ":" + m.format("%02d") + ":" + x.format("%02d") : m.toString() + ":" + x.format("%02d");
    }
    function kgTxt(kg as Float) as String {
        var r = (kg * 10.0 + 0.5).toNumber();
        return r % 10 == 0 ? (r / 10).toString() : (r / 10).toString() + "." + (r % 10).toString();
    }
    function volTxt(v as Float) as String {
        if (v >= 10000.0) { return kgTxt(v / 1000.0) + " t"; }
        return v.toNumber().toString();
    }
    function kmTxt(m as Float) as String { return (m / 1000.0).format(m >= 10000.0 ? "%.1f" : "%.2f"); }
    // text cut to fit max px (with a dot, the system fonts may have no ellipsis); a space or comma before the dot goes too; 1.12.1 (the
    // owner: "Harbour Road." read like a sentence): a cut after a whole word gets no dot
    function fit(dc as Dc, t as String, font, max) as String {
        if (dc.getTextWidthInPixels(t, font) <= max) { return t; }
        var s = t;
        while (s.length() > 1 && dc.getTextWidthInPixels(s + ".", font) > max) { s = s.substring(0, s.length() - 1) as String; }
        while (s.length() > 1 && (s.substring(s.length() - 1, s.length()).equals(" ") || s.substring(s.length() - 1, s.length()).equals(","))) { s = s.substring(0, s.length() - 1) as String; }
        var w = s.length() < t.length() ? t.substring(s.length(), s.length() + 1) as String : "";
        return w.equals(" ") || w.equals(",") ? s : s + ".";
    }
    function txt(dc as Dc, x, y, font, t, col as Number) as Void { dc.setColor(col, Graphics.COLOR_TRANSPARENT); dc.drawText(x, y, font, t.toString(), VC); }
    function txtL(dc as Dc, x, y, font, t, col as Number) as Void { dc.setColor(col, Graphics.COLOR_TRANSPARENT); dc.drawText(x, y, font, t.toString(), VL); }
    function pill(dc as Dc, cx, cy, w, h, col as Number) as Void { dc.setColor(col, Graphics.COLOR_TRANSPARENT); dc.fillRoundedRectangle(cx - w / 2.0, cy - h / 2.0, w, h, h / 2.0); }
    function pw(n) as Number { var p = n.toNumber(); return p < 1 ? 1 : p; }
    // the arc that points at the START button (2 o'clock = 30 degrees, counter-clockwise from 3 o'clock)
    function startHint(dc as Dc, S as Number, P as Palette) as Void {
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.03));
        dc.drawArc(S / 2, S / 2, S / 2 - (S * 0.02).toNumber(), Graphics.ARC_CLOCKWISE, 42, 18);
        dc.setPenWidth(1);
    }
    // 1.13.3 (the owner's fenix 8: the runner on the start menu had no head; js ri, rr): every icon on whole pixels (a Float coordinate or
    // radius is truncated by the watch), a dot's or a ring's radius at least 2 px (s * 0.1 of a 15 px icon was 1.5: drawn as 1 or nothing)
    function ri(v) as Number { return (v + 0.5).toNumber(); }
    function rr(v) as Number { var r = (v + 0.5).toNumber(); return r < 2 ? 2 : r; }
    // a line on whole pixels (an icon's stroke)
    function ln(dc as Dc, x0, y0, x1, y1) as Void { dc.drawLine(ri(x0), ri(y0), ri(x1), ri(y1)); }
    function tri(dc as Dc, x, y, s, up as Boolean, col as Number) as Void {
        dc.setColor(col, Graphics.COLOR_TRANSPARENT);
        var a = up ? y + s * 0.6 : y - s * 0.6, b = up ? y - s * 0.6 : y + s * 0.6;
        dc.fillPolygon([[ri(x - s), ri(a)], [ri(x + s), ri(a)], [ri(x), ri(b)]]);
    }
    function dumbbell(dc as Dc, x, y, s, col as Number) as Void {
        dc.setColor(col, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(s * 0.13 + 1));
        var k = s / 24.0, L = [[3, 9, 3, 15], [6, 7, 6, 17], [18, 7, 18, 17], [21, 9, 21, 15], [6, 12, 18, 12]] as Array<Array<Number>>;
        for (var i = 0; i < L.size(); i++) { var l = L[i]; ln(dc, x + (l[0] - 12) * k, y + (l[1] - 12) * k, x + (l[2] - 12) * k, y + (l[3] - 12) * k); }
        dc.setPenWidth(1);
    }
    function heart(dc as Dc, x, y, s, col as Number) as Void {
        dc.setColor(col, Graphics.COLOR_TRANSPARENT);
        var r = s * 0.32, d = rr(r);
        dc.fillCircle(ri(x - r), ri(y - r * 0.4), d); dc.fillCircle(ri(x + r), ri(y - r * 0.4), d);
        dc.fillPolygon([[ri(x - 2 * r), ri(y - r * 0.2)], [ri(x + 2 * r), ri(y - r * 0.2)], [ri(x), ri(y + s * 0.55)]]);
    }
    // the sport icons of the start menu, drawn with lines
    function icon(dc as Dc, k as String, x, y, s, col as Number) as Void {
        if (k.equals("kraft")) { dumbbell(dc, x, y, s, col); return; }
        dc.setColor(col, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(s * 0.11 + 1));
        if (k.equals("run")) {
            dc.fillCircle(ri(x + s * 0.12), ri(y - s * 0.36), rr(s * 0.1));
            ln(dc, x + s * 0.04, y - s * 0.2, x - s * 0.08, y + s * 0.1);
            ln(dc, x - s * 0.08, y + s * 0.1, x + s * 0.14, y + s * 0.42);
            ln(dc, x - s * 0.08, y + s * 0.1, x - s * 0.3, y + s * 0.38);
            ln(dc, x - s * 0.26, y - s * 0.08, x + s * 0.02, y - s * 0.16);
            ln(dc, x + s * 0.02, y - s * 0.16, x + s * 0.3, y - s * 0.02);
        } else if (k.equals("ride")) {
            var r = rr(s * 0.2);
            dc.drawCircle(ri(x - s * 0.27), ri(y + s * 0.16), r); dc.drawCircle(ri(x + s * 0.27), ri(y + s * 0.16), r);
            ln(dc, x - s * 0.27, y + s * 0.16, x - s * 0.05, y - s * 0.16);
            ln(dc, x - s * 0.05, y - s * 0.16, x + s * 0.27, y + s * 0.16);
            ln(dc, x - s * 0.05, y - s * 0.16, x - s * 0.14, y - s * 0.3);
        } else if (k.equals("trainer")) {
            var q = s / 24.0;
            dc.drawCircle(ri(x), ri(y - q * 2), rr(q * 7));
            ln(dc, x, y - q * 6, x, y - q * 2); ln(dc, x, y - q * 2, x + q * 3, y);
            ln(dc, x - q * 8, y + q * 8, x + q * 8, y + q * 8);
        } else if (k.equals("hist")) { // 1.13.6: History: a clock
            dc.drawCircle(ri(x), ri(y), rr(s * 0.32)); ln(dc, x, y, x, y - s * 0.2); ln(dc, x, y, x + s * 0.15, y);
        } else if (k.equals("menu")) { // 1.13.6: Menu: three bars
            for (var j = -1; j <= 1; j++) { ln(dc, x - s * 0.3, y + j * s * 0.2, x + s * 0.3, y + j * s * 0.2); }
        } else if (k.equals("set")) { // 1.14.0: History & settings: a gear (a ring, eight teeth, the hole)
            dc.drawCircle(ri(x), ri(y), rr(s * 0.24)); dc.drawCircle(ri(x), ri(y), rr(s * 0.07));
            var gu = [1, 0, -1, 0] as Array<Number>, gv = [0, 1, 0, -1] as Array<Number>;
            for (var q = 0; q < 4; q++) {
                var u = gu[q], v = gv[q];
                ln(dc, x + u * s * 0.24, y + v * s * 0.24, x + u * s * 0.4, y + v * s * 0.4);
                ln(dc, x + (u - v) * s * 0.17, y + (u + v) * s * 0.17, x + (u - v) * s * 0.28, y + (u + v) * s * 0.28);
            }
        } else {
            var r = rr(s * 0.09);
            dc.fillCircle(ri(x - s * 0.3), ri(y), r); dc.fillCircle(ri(x), ri(y), r); dc.fillCircle(ri(x + s * 0.3), ri(y), r);
        }
        dc.setPenWidth(1);
    }
    // a number text in a number font when it only has digits and : . - (the fenix 7's number fonts have digits only)
    function isNum(t as String) as Boolean {
        var a = t.toCharArray();
        for (var i = 0; i < a.size(); i++) { if ("0123456789:.-".find(a[i].toString()) == null) { return false; } }
        return a.size() > 0;
    }
    // the fonts for a value of height px (fraction of S) from big to small
    function valFonts(px as Float, num as Boolean) as Array {
        if (num) {
            if (px >= 0.28) { return [NTH, NHO, NME, NMI]; }
            if (px >= 0.18) { return [NHO, NME, NMI]; }
            if (px >= 0.15) { return [NME, NMI, ME]; }
            return [NMI, ME, SM];
        }
        if (px >= 0.18) { return [LA, ME, SM]; }
        return [ME, SM, TI];
    }
    function plural(n as Number, one as String, many as String) as String { return n.toString() + " " + (n == 1 ? one : many); }

    // ---- 23.11.8: the layout from the watch's own fonts (js/watchscreens.js, same names) ----
    function gap(S) as Float { return S * 0.008 > 2 ? S * 0.008 : 2.0; }
    function hasDesc(t as String) as Boolean {
        if (t.length() == 1) { return "gjpqy,;()Q".find(t) != null; } // 1.13.3: one letter (the layout's "g", "0", "G" ...) without a char array
        var a = t.toCharArray();
        for (var i = 0; i < a.size(); i++) { if ("gjpqy,;()Q".find(a[i].toString()) != null) { return true; } }
        return false;
    }
    // VERIFY (Toybox.Graphics.getFontAscent, API 3.? / 1.?): the font's ascent in pixels, at the user's font size setting
    function asc(f) as Float { return Graphics.getFontAscent(f).toFloat(); }
    // 1.13.3 (js fmk): a font's metrics: [up, dn without descenders, dn with them, the box height, the ascent]
    function fmk(dc as Dc, f) as Array<Float> {
        var h = dc.getFontHeight(f).toFloat(), a = Graphics.getFontAscent(f).toFloat();
        return [h / 2.0 - 0.16 * a, a - h / 2.0 + 1, a - h / 2.0 + 1.1 * (h - a), h, a] as Array<Float>;
    }
    // the metrics of font f, kept (gFm; cacheFor fills it for the nine fonts, so up / dn under Draw.screen never call fmk: no deeper stack)
    // VERIFY: a Dictionary keyed by the font (a Graphics.FontDefinition enum value) finds it again
    function fm(dc as Dc, f) as Array<Float> { var m = $.gFm[f]; if (m == null) { m = fmk(dc, f); $.gFm[f] = m; } return m as Array<Float>; }
    // 1.13.3 (js cacheFor): the caches belong to one screen width and font size (the font size setting): another empties them, the nine
    // fonts' metrics are measured once more
    function cacheFor(dc as Dc) as Void {
        var S = dc.getWidth(), h = dc.getFontHeight(XT);
        if (S == $.gFmS && h == $.gFmH) { return; }
        $.gFmS = S; $.gFmH = h; $.gFm = {} as Dictionary; $.gPf = {} as Dictionary; $.gMx = {} as Dictionary; $.gLt = null; $.gLc = null; $.gLf = null; $.gPs = null; $.gFb = null; $.gFl = null;
        var fs = [XT, TI, SM, ME, LA, NMI, NME, NHO, NTH] as Array;
        for (var i = 0; i < fs.size(); i++) { $.gFm[fs[i]] = fmk(dc, fs[i]); }
    }
    // 1.13.3: a choice kept in gMx (full: it starts again)
    function mxPut(k as String, v) as Void { var g = $.gMx; if (g.size() >= MX_MAX) { g = {} as Dictionary; $.gMx = g; } g[k] = v; }
    // 1.13.3 (js shape): a value's shape, its digits as 0 (a clock that ticks keeps its shape)
    // VERIFY (Toybox.StringUtil.charArrayToString, API 1.3.0; Char.toNumber, the Char literal '0'): the digits 1-9 become 0; the keys
    // assume the digits are one width in every font (true for the preview's font data: tools/watchperf-test.mjs)
    function shape(t as String) as String {
        var a = t.toCharArray(), ch = false;
        for (var i = 0; i < a.size(); i++) { var n = a[i].toNumber(); if (n >= 49 && n <= 57) { a[i] = '0'; ch = true; } }
        return ch ? StringUtil.charArrayToString(a) : t;
    }
    // the ink above the y of a VCENTER text (caps) and below it (descenders, else the baseline); 1.13.3: from gFm (no watch call; fm inline:
    // one stack frame less, 1.12.1 overflow)
    function up(dc as Dc, f) as Float { var m = $.gFm[f]; if (m == null) { m = fmk(dc, f); $.gFm[f] = m; } return (m as Array<Float>)[0]; }
    function dn(dc as Dc, f, t as String) as Float {
        var m = $.gFm[f];
        if (m == null) { m = fmk(dc, f); $.gFm[f] = m; }
        return hasDesc(t) ? (m as Array<Float>)[2] : (m as Array<Float>)[1];
    }
    // the ink height of a line with descenders
    function inkH(dc as Dc, f) as Float { return up(dc, f) + dn(dc, f, "g"); }
    // the first font whose ink is at most h px (else the last)
    function byInk(dc as Dc, fonts as Array, h) {
        for (var i = 0; i < fonts.size(); i++) { if (inkH(dc, fonts[i]) <= h) { return fonts[i]; } }
        return fonts[fonts.size() - 1];
    }
    // the first font in which t is at most w wide and whose ink is at most h (else the last)
    function fontIn(dc as Dc, t as String, fonts as Array, w, h) {
        for (var i = 0; i < fonts.size(); i++) { if (up(dc, fonts[i]) + dn(dc, fonts[i], t) <= h && dc.getTextWidthInPixels(t, fonts[i]) <= w) { return fonts[i]; } }
        return fonts[fonts.size() - 1];
    }
    // the first font whose t sits inside a pill of height ph centred on its y (else the last)
    function inPill(dc as Dc, t as String, fonts as Array, w, ph) {
        for (var i = 0; i < fonts.size(); i++) { if (up(dc, fonts[i]) <= ph / 2.0 - 1 && dn(dc, fonts[i], t) <= ph / 2.0 - 1 && dc.getTextWidthInPixels(t, fonts[i]) <= w) { return fonts[i]; } }
        return fonts[fonts.size() - 1];
    }
    // half the width inside the circle of radius r (fraction of S) on the rows y0 .. y1
    function half(S, y0, y1, r) as Float {
        var c = S / 2.0, R = S * r, a = y0 - c < 0 ? c - y0 : y0 - c, b = y1 - c < 0 ? c - y1 : y1 - c, d = a > b ? a : b;
        return d >= R ? 0.0 : Math.sqrt(R * R - d * d).toFloat();
    }
    // the width a text centred on x in font f may take inside that circle
    function roomC(dc as Dc, x, y, f, t as String, r) as Number {
        var S = dc.getWidth(), h = half(S, y - up(dc, f), y + dn(dc, f, t), r) - (x > S / 2.0 ? x - S / 2.0 : S / 2.0 - x);
        return h > 0 ? (2 * h).toNumber() : 0;
    }
    // the first part of "long|shorter|short"
    function first(t as String) as String { var i = t.find("|"); return i == null ? t : t.substring(0, i) as String; }
    // 1.14.5: the last part of "long|shorter|short"
    function lastOf(t as String) as String {
        var r = t, i = r.find("|");
        while (i != null) { r = r.substring(i + 1, r.length()) as String; i = r.find("|"); }
        return r;
    }
    // the first of the variants "long|shorter|short" of t at most w wide in font f (else the last); a name (u) is never split
    function pick(dc as Dc, t as String, f, w, u as Boolean) as String {
        if (u) { return t; }
        var r = t, i = r.find("|");
        while (i != null) {
            var a = r.substring(0, i) as String;
            if (dc.getTextWidthInPixels(a, f) <= w) { return a; }
            r = r.substring(i + 1, r.length()) as String; i = r.find("|");
        }
        return r;
    }
    // t centred on (x, y) in font f, the variant that fits w and the circle r, cut to it (u: a name the user gave, may be cut)
    function put(dc as Dc, x, y, f, t as String, w, col as Number, u as Boolean, r) as Void {
        var m = roomC(dc, x, y, f, first(t), r), mm = w < m ? w : m;
        txt(dc, x, y, f, pf(dc, t, f, mm, u), col);
    }
    // t from x on, the variant that fits w and the circle r, cut to it
    function putL(dc as Dc, x, y, f, t as String, w, col as Number, u as Boolean, r) as Void {
        var S = dc.getWidth(), m = (S / 2.0 + half(S, y - up(dc, f), y + dn(dc, f, t), r) - x).toNumber(), mm = w < m ? w : m;
        txtL(dc, x, y, f, pf(dc, t, f, mm, u), col);
    }
    // 1.13.3 (js pf): fit(pick(t)), kept in gPf by text, font and width: a text that stays (a label, a row, a hint) is measured once, not
    // every frame
    function pf(dc as Dc, t as String, f, w, u as Boolean) as String {
        var k = t + "#" + f.toString() + "#" + w.toString() + (u ? "#1" : ""), g = $.gPf, v = g[k];
        if (v == null) { v = fit(dc, pick(dc, t, f, w, u), f, w); if (g.size() >= PF_MAX) { g = {} as Dictionary; $.gPf = g; } g[k] = v; }
        return v as String;
    }
    // 1.13.3 (js twC): the width of a text, kept by its shape (gMx: the digits are one width)
    function twC(dc as Dc, t as String, f) as Number {
        var k = "w#" + shape(t) + "#" + f.toString(), q = $.gMx[k];
        if (q != null) { return q as Number; }
        var r = dc.getTextWidthInPixels(t, f); mxPut(k, r); return r;
    }
    // 1.13.3 (js pickC): pick of a fixed text (a label's long or short form), kept (gMx)
    function pickC(dc as Dc, t as String, f, w) as String {
        var k = "p#" + t + "#" + f.toString() + "#" + w.toString(), q = $.gMx[k];
        if (q != null) { return q as String; }
        var r = pick(dc, t, f, w, false); mxPut(k, r); return r;
    }
    // the y (at least y0) from which a line t in font f, centred, fits inside the circle r on its upper half
    function downTo(dc as Dc, f, t as String, y0, r) as Float {
        var S = dc.getWidth(), R = S * r, hw = twC(dc, t, f) / 2.0;
        if (hw >= R) { return S / 2.0; }
        var y = S / 2.0 - Math.sqrt(R * R - hw * hw) + up(dc, f);
        return y > y0 ? y.toFloat() : y0.toFloat();
    }
    // the first font in which t, as the line below ink bottom yb (and not above y0), is at most w wide inside the circle and its ink at most h
    function topFont(dc as Dc, t as String, fonts as Array, w, h, yb, y0) {
        for (var i = 0; i < fonts.size(); i++) {
            var f = fonts[i], y = below(dc, yb, f, y0), m = roomC(dc, dc.getWidth() / 2.0, y, f, t, R0);
            if (up(dc, f) + dn(dc, f, t) <= h && dc.getTextWidthInPixels(t, f) <= (w < m ? w : m)) { return f; }
        }
        return fonts[fonts.size() - 1];
    }
    // a pill's height: h, or more where XTINY with descenders would not fit (font size setting)
    function pillH(dc as Dc, h) as Float { var k = inkH(dc, XT) + 4; return k > h ? k : h.toFloat(); }
    // a, or b when a is wider than w in font f
    function alt(dc as Dc, a as String, b as String, f, w) as String { return twC(dc, a, f) <= w ? a : b; }
    // the y of a line in font f below ink bottom yb (and not above y0)
    function below(dc as Dc, yb, f, y0) as Float { var y = yb + gap(dc.getWidth()) + up(dc, f); return y > y0 ? y : y0.toFloat(); }
    // the y of a line t in font f above ink top yt (and not below y0)
    function above(dc as Dc, yt, f, t as String, y0) as Float { var y = yt - gap(dc.getWidth()) - dn(dc, f, t); return y < y0 ? y : y0.toFloat(); }

    // ---- one function per screen ----
    function screen(dc as Dc, F as Flow, P as Palette, now as Number, sum) as Void {
        var S = dc.getWidth();
        dc.setColor(Graphics.COLOR_BLACK, Graphics.COLOR_BLACK); dc.clear(); cacheFor(dc);
        var s = F.scr;
        P.acc = P.cKraft;
        $.gRows = [] as Array; $.gRouteY = 0.0; $.gT0 = 0.0; $.gT1 = 0.0; $.gK0 = 0.0; $.gK1 = 0.0; $.gKw = 0.0;
        var f = F.flash;
        if (f != null) {
            if ("lap".equals(f["k"])) { lapFlash(dc, F, S, P, f); }
            else if ("stage".equals(f["k"]) || "fin".equals(f["k"]) || "batt".equals(f["k"])) { routeFlash(dc, S, P, f); } // 1.15.0
            else { prFlash(dc, S, P, f); }
            return;
        }
        if (s == S_HOME) { drawHome(dc, F, S, P, sum); }
        else if (s == S_PICK) { drawPick(dc, F, S, P); }
        else if (s == S_SMODE) { drawSmode(dc, F, S, P); }
        else if (s == S_MORE) { drawMore(dc, F, S, P); }
        else if (s == S_MENU) { var mt = titleOf(F, now), ms = subOf(dc, F, S, F.sel, now); list(dc, F, S, P, F.menu, mt[0] as String, mt[1], true, null, null, ms != null ? [[ms, P.lbl, true]] : footOf(F, P, now, sum)); } // 1.14.0: the Connected row's account (subOf) // 1.13.1: the frame time (1.14.0: no list mode any more)
        else if (s == S_END) { drawEnd(dc, F, S, P, now); }
        else if (s == S_SAVEQ) { drawSaveq(dc, F, S, P); }
        else if (s == S_SET) { drawSet(dc, F, S, P, now); }
        else if (s == S_REST) { drawRest(dc, F, S, P, now); }
        else if (s == S_SUM) { drawSum(dc, F, S, P); }
        else if (s == S_KREC) { drawKrec(dc, F, S, P, now); } // 1.14.0: the free strength session
        else if (s == S_AREAS) { var at = titleOf(F, now); list(dc, F, S, P, F.listItems(), at[0] as String, at[1], true, null, null, [] as Array); } // native: Nav (Menu2)
        else if (s == S_PAIR) { drawPair(dc, F, S, P); }
        else if (s == S_READY) { drawReady(dc, F, S, P); }
        else if (s == S_REC) { drawRec(dc, F, S, P, now); }
        else if (s == S_PAUSE) { drawPause(dc, F, S, P, now); }
        else if (s == S_RSUM) { drawRsum(dc, F, S, P); }
        else if (s == S_RPICK) { drawRpick(dc, F, S, P); }
        else if (s == S_TSCAN) { drawTScan(dc, F, S, P); }
        else if (s == S_TREC) { drawTRec(dc, F, S, P, now); }
        else if (s == S_TPICK) { drawTPick(dc, F, S, P); }
        else if (s == S_THR) { drawTHr(dc, F, S, P, now); }
        else if (s == S_TSUM) { drawTSum(dc, F, S, P); }
        else if (s == S_TODAY) { var tt = titleOf(F, now); list(dc, F, S, P, F.listItems(), tt[0] as String, tt[1], true, null, null, [] as Array); } // 1.14.0: a list (native: Nav)
        else if (s == S_SUPP) { var ut = titleOf(F, now); list(dc, F, S, P, F.listItems(), ut[0] as String, ut[1], true, null, null, [] as Array); } // 1.15.0: a list (native: Nav)
        else if (s == S_PSCAN) { pscanScr(dc, F, S, P, now); }
        else if (s == S_HIST) { drawHist(dc, F, S, P); } // 1.13.5
        else if (s == S_HDET) { drawHdet(dc, F, S, P); }
        else { drawHome(dc, F, S, P, sum); }
    }
    // RIDE in white, FRAME in the accent, moved down until it fits the circle
    function logo(dc as Dc, S as Number, y, col as Number, P as Palette) as Void {
        var c = S / 2, wR = twC(dc, "RIDE", XT), wF = twC(dc, "FRAME", XT), x0 = c - (wR + wF) / 2.0;
        var yy = downTo(dc, XT, "RIDEFRAME", y, R0);
        txtL(dc, x0, yy, XT, "RIDE", P.fg); txtL(dc, x0 + wR, yy, XT, "FRAME", col);
    }
    // the start menu's label: "Indoor trainer" is "Trainer" where it does not fit
    function homeLab(dc as Dc, F as Flow, k as String, f, w) as String { return k.equals("trainer") ? alt(dc, F.homeLabel(k), "Trainer", f, w) : F.homeLabel(k); }
    // the start menu on the wheel (27.11.6, wheelRows): the row at the centre in the orange pill (MEDIUM, else the next font that fits it),
    // the others smaller and dimmer towards the edge; the week points below; the rows as drawn go to gRows ([offset to the selection,
    // y / S], FlowDelegate.onTap)
    function drawHome(dc as Dc, F as Flow, S as Number, P as Palette, sum) as Void {
        var items = F.homeItems(), n = items.size(), G = gap(S), ph = S * 0.14, w = (S * 0.52).toNumber(), pos = F.sel.toFloat();
        logo(dc, S, S * 0.12, P.cKraft, P);
        var pts = false;
        if (sum instanceof Dictionary) { pts = (sum as Dictionary)["pts"] != null; }
        var tb = downTo(dc, XT, "RIDEFRAME", S * 0.12, R0) + dn(dc, XT, "R"), et = pts ? S * 0.86 - up(dc, SM) : S * (0.5 + R0);
        var rows = wheelRows(S, pos, n, HOME_DY, 0.0);
        for (var r = 0; r < rows.size(); r++) {
            var row = rows[r] as Array, i = row[0] as Number, d = row[1] as Float, y = row[2] as Float;
            var k = items[i] as String, b = wheelBand(d), on = b == 0;
            var f = b > 1 ? XT : (b > 0 ? byInk(dc, [TI, XT], S * HOME_DY - 2 * G - S * 0.01) : inPill(dc, "Ag", [ME, SM, XT], S, ph)), lab = homeLab(dc, F, k, f, w);
            if (y - up(dc, f) < tb + G || y + dn(dc, f, lab) > et) { continue; }
            if (on) { dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(S * 0.17, y - S * 0.04, S * 0.012 + 1, S * 0.08); } // 1.14.1: the marker goes with the centre row (no pill)
            icon(dc, k, S * 0.25, y, S * (b > 1 ? 0.06 : (b > 0 ? 0.075 : 0.085)), on ? P.acc : (b > 1 ? P.far : P.dim));
            putL(dc, S * 0.33, y, f, lab, w, on ? P.fg : (b > 1 ? P.far : P.dim), false, R0);
            $.gRows.add([i - F.sel, y / S]);
        }
        if (pts) { points(dc, S, P, sum as Dictionary, 0); }
        if (n > HOME_FIT) { scrollArc(dc, S, P, pos, n); }
        startHint(dc, S, P);
    }
    // "245 pts" and the change against last week below yb (SMALL, else XTINY; the change goes first when there is no room)
    function points(g as Dc, S as Number, P as Palette, sum as Dictionary, yb) as Void {
        var t = rnd(fltOf(sum["pts"])).toString() + " pts", d = rnd(fltOf(sum["delta"])), ad = d < 0 ? -d : d, fonts = [SM, XT];
        for (var i = 0; i < 2; i++) {
            var f = fonts[i], y = below(g, yb, f, S * 0.86), tw = g.getTextWidthInPixels(t, f), dw = d != 0 ? S * 0.06 + g.getTextWidthInPixels(ad.toString(), XT) : 0;
            var m = roomC(g, S / 2, y, f, t, R0);
            if (y + dn(g, f, t) > S * (0.5 + R0) || (i == 0 && tw + dw > m)) { continue; }
            var show = tw + dw <= m, x = S / 2.0 - (tw + (show ? dw : 0)) / 2.0;
            txtL(g, x, y, f, fit(g, t, f, m), P.fg);
            if (show && d != 0) { tri(g, x + tw + S * 0.025, y, S * 0.018, d > 0, P.good); txtL(g, x + tw + S * 0.05, y, XT, ad.toString(), P.good); }
            return;
        }
    }
    // the scroll position on the left edge (150..210 degrees)
    function scrollArc(dc as Dc, S as Number, P as Palette, sel, n as Number) as Void {
        if (n < 2) { return; }
        var c = S / 2;
        dc.setPenWidth(pw(S * 0.012 + 1)); dc.setColor(P.faint, Graphics.COLOR_TRANSPARENT);
        dc.drawArc(c, c, c - S * 0.03, Graphics.ARC_COUNTER_CLOCKWISE, 150, 210);
        var p = sel < 0 ? 0.0 : (sel > n - 1 ? 1.0 : sel.toFloat() / (n - 1)), a = 150 + (p * 51).toNumber();
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.drawArc(c, c, c - S * 0.03, Graphics.ARC_COUNTER_CLOCKWISE, a, a + 9); dc.setPenWidth(1);
    }
    // setShort without spaces and units ("102.5x10", "+10x8", "12", "1:30")
    function setMini(t as String, kg as Float, r as Number) as String {
        if (t.equals("time")) { return clock(r); }
        if (t.equals("bw")) { return kg > 0.0 ? "+" + kgTxt(kg) + "x" + r.toString() : r.toString(); }
        return kgTxt(kg) + "x" + r.toString();
    }
    // one set, short: 80 kg x 8, +5 x 10, 10 reps, 1:00
    function setShort(t as String, kg as Float, r as Number) as String {
        if (t.equals("time")) { return clock(r); }
        if (t.equals("bw")) { return kg > 0.0 ? "+" + kgTxt(kg) + " x " + r.toString() : r.toString() + " reps"; }
        return kgTxt(kg) + " kg x " + r.toString();
    }
    // the exercise list's sub line of row k ("long|short" variants): a workout item's progress, else this session's sets, else all of
    // last time's (at most 4, then fewer: the list takes the first variant that fits)
    function pickSub(dc as Dc, F as Flow, S as Number, k as Number) as String {
        var rows = F.pickRows();
        if (k < 0 || k >= rows.size()) { return ""; }
        if (rows[k][0] < 0) { return grpSub(F, -1 - rows[k][0]); } // 1.14.3: a group's row
        var l = F.exList(), x0 = rows[k][0];
        if (x0 >= l.size()) { return ""; }
        var e = l[x0], j = rows[k][1];
        if (!(e instanceof Dictionary)) { return ""; }
        var ed = e as Dictionary, t = F.exT(ed), mine = F.setsOf(strOf(ed["id"])), n = mine.size();
        if (j >= 0) {
            var it = F.itAt(j), d = F.doneOf(j);
            if (it == null) { return ""; }
            var m = numOf(it[1]), pr = d.toString() + "/" + m.toString() + " sets";
            if (d >= m) { return "Done, " + plural(d, "set", "sets") + "|Done"; }
            if (F.planSkip.indexOf(j) >= 0) { return "Skipped"; }
            return pr + ", " + (t.equals("time") ? clock(numOf(it[2])) : numOf(it[2]).toString() + " reps") + "|" + pr;
        }
        if (n > 0) {
            var kg = fltOf(mine[n - 1]["kg"]), rp = numOf(mine[n - 1]["reps"]), nd = n.toString() + " done";
            return nd + ", " + setShort(t, kg, rp) + "|" + nd + ", " + setMini(t, kg, rp) + "|" + nd;
        }
        var s = arrOf(ed["s"]);
        if (s.size() == 0) { return "New"; }
        var lt = "";
        for (var k2 = s.size() < 4 ? s.size() : 4; k2 >= 1; k2--) { lt = lt + lastTxt(t, s, k2) + "|"; }
        var p0 = arrOf(s[0]);
        return lt + (p0.size() >= 2 ? setMini(t, fltOf(p0[0]), numOf(p0[1])) : "");
    }
    // js grpSub (1.14.3): a group row's sub line: its exercises' count; Recent: the names, newest first ("A, B, C|A, B, ...|A, ...")
    function grpSub(F as Flow, g as Number) as String {
        var r = F.rowsOf(g), l = F.exList();
        if (g != PG_RECENT) { return plural(r.size(), "exercise", "exercises"); }
        var t = "", v = "";
        for (var i = 0; i < r.size() && i < 3; i++) {
            var e = r[i][0] < l.size() ? l[r[i][0]] : null;
            t = t + (i > 0 ? ", " : "") + (e instanceof Dictionary ? strOf((e as Dictionary)["n"]) : "");
            v = t + (i < r.size() - 1 ? ", ..." : "") + (v.length() > 0 ? "|" + v : "");
        }
        return v;
    }
    // js pickTitle (1.14.3): the exercise list's title: a group's (Recent's) name in its step, else the workout's, else EXERCISES
    function pickTitle(F as Flow) as Array {
        var g = F.pgrp;
        if (g >= 0) { var t = (g == PG_RECENT ? RECENT_LAB : (g < GROUPS.size() ? GROUPS[g] : "")).toUpper(); return [t, t]; }
        var p = F.plan, ws = F.workouts();
        if (p != null) { if (p[0] >= 0 && p[0] < ws.size()) { return [strOf(ws[p[0]]["n"]).toUpper(), null]; } }
        return ["EXERCISES", "EXERCISES"];
    }
    // js/watchflow.js lastParts / lastTxt: last session's first k sets, short: a weight only when it changes (80x8, 8, 75x10),
    // bodyweight only reps (+kg when added), timed the clock; fewer than all end with " ..."
    function lastTxt(t as String, s as Array, k as Number) as String {
        var n = k < s.size() ? k : s.size(), r = "Last ", pk = -1.0, bwOnly = true;
        if (n < 1) { n = 1; }
        for (var i = 0; i < n; i++) {
            var p = arrOf(s[i]);
            if (p.size() < 2) { continue; }
            var kg = fltOf(p[0]), x = numOf(p[1]), one = "";
            if (t.equals("time")) { one = clock(x); }
            else if (t.equals("bw")) { if (kg > 0.0) { one = "+" + kgTxt(kg) + "x" + x.toString(); bwOnly = false; } else { one = x.toString(); } }
            else { one = i > 0 && kg == pk ? x.toString() : kgTxt(kg) + "x" + x.toString(); }
            pk = kg;
            r = r + (i > 0 ? ", " : "") + one;
        }
        if (n < s.size()) { return r + " ..."; }
        return t.equals("bw") && bwOnly ? r + " reps" : r;
    }
    function drawPick(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var items = F.listItems(), n = items.size(), k = F.sets.size();
        if (n == 0 && F.exCount() == 0) { // the setup is on its way
            var c = S / 2, f = byInk(dc, [SM, XT], S * 0.13), t = "Loading exercises|Loading";
            put(dc, c, downTo(dc, XT, "EXERCISES", S * 0.12, R0), XT, "EXERCISES", S, P.dim, false, R0); put(dc, c, c, f, t, (S * 0.8).toNumber(), P.fg, false, R0);
            put(dc, c, below(dc, c + dn(dc, f, t), XT, 0), XT, "from the phone", (S * 0.8).toNumber(), P.lbl, false, R0);
            return;
        }
        var pt = pickTitle(F), title = pt[0] as String, tshort = pt[1]; // 1.14.3: a group's name in its step
        var nn = (F.sel + 1).toString() + "/" + n.toString(), cnt = nn + (k > 0 ? ", " + plural(k, "set", "sets") + " done" : "");
        // 1.13.3 (js LC.ps): the sub line kept with the list model (Flow.listItems: made again after a set, a skip, new data) and the selection
        var ps = $.gPs;
        if (ps == null || ps[0] != items || ps[1] != F.sel) { ps = [items, F.sel, pickSub(dc, F, S, F.sel)] as Array; $.gPs = ps; }
        list(dc, F, S, P, items, title, tshort, false, ps[2] as String, cnt + "|" + nn, []);
    }
    // Free or a workout (the phone's, those saved on the watch, then the standard ones)
    function drawSmode(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        list(dc, F, S, P, F.listItems(), "STRENGTH", "STRENGTH", false, subOf(dc, F, S, F.sel, 0), null, []); // 1.14.0: the sub line from subOf (Nav.mc too)
    }
    // BACK on the exercise list with sets logged
    function drawEnd(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var t = titleOf(F, now);
        list(dc, F, S, P, F.listItems(), t[0] as String, t[1], true, null, null, footOf(F, P, now, null));
    }
    // after the summary: save the session as a workout (its name and size under the rows)
    function drawSaveq(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var q = F.saveq;
        if (q == null) { return; }
        var rows = q["rows"] as Array, it = q["it"] as Array, ex = [] as Array;
        if (F.sel < rows.size() - 1) {
            var nm = q["wid"] != null && F.sel == 0 ? strOf(q["wn"]) : strOf(q["n"]), n = 0;
            for (var i = 0; i < it.size(); i++) { n += numOf((it[i] as Array)[1]); }
            var ne = plural(it.size(), "exercise", "exercises");
            ex.add([nm, P.fg, true]); ex.add([ne + ", " + n.toString() + " sets|" + ne + "|" + n.toString() + " sets", P.lbl, false]);
        }
        list(dc, F, S, P, rows, "SAVE AS WORKOUT?", "SAVE?", true, null, null, ex);
    }
    function drawMore(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var m = F.moreList(), sub = subOf(dc, F, S, F.sel, 0);
        var ex = m.size() > 0 ? [] as Array : [["Choose sports in the app:|Choose in the app:|In the app:", P.fg, false], ["Settings > Watch > More|Watch > More|Watch", P.fg, false]] as Array;
        list(dc, F, S, P, F.listItems(), "MORE SPORTS", "MORE", false, sub, null, ex);
    }
    // 27.11.6, the wheel (the owner: "a bit iPhone-like, 3D"; js/watchscreens.js wheelRows has the whole story): row i at d = i - pos
    // rows from the centre sits at y = S (0.5 + 0.42 sin(a d)), a = asin(pitch / 0.42), so the next row is pitch away (the finger's row
    // distance, Flow.dragRow) and the rows close up towards the round edge; rows below the centre leave gb more (the centre row's sub
    // line). Returns [[i, d, y]] for |d| < 2.5
    function wheelRows(S as Number, pos as Float, n as Number, pitch as Float, gb as Float) as Array {
        var a = Math.asin(pitch / 0.42).toFloat(), out = [] as Array, p = pos.toNumber(), i0 = p - 3 > 0 ? p - 3 : 0, i1 = p + 3 < n - 1 ? p + 3 : n - 1; // 1.13.3: only the rows near pos (no walk over a long list)
        for (var i = i0; i <= i1; i++) {
            var d = i.toFloat() - pos;
            if (d <= -2.5 || d >= 2.5) { continue; }
            var x = a * d > 1.5 ? 1.5 : (a * d < -1.5 ? -1.5 : a * d);
            out.add([i, d, S * 0.5 + S * 0.42 * Math.sin(x).toFloat() + (d > 0 ? gb * (d < 1 ? d : 1.0) : 0.0)]);
        }
        return out;
    }
    // the wheel's bands by |d| (js wheelBand): 0 (< 0.5) the centre: MEDIUM (else SMALL; a menu: the pill's font), white, the marker or
    // the pill; 1 (< 1.5) TINY (else XTINY), grey (dim); 2 (< 2.5) XTINY, dark grey (far). No font scaling on the watch: the size and the
    // grey step change where a row crosses a band, its place moves smoothly
    function wheelBand(d as Float) as Number { var m = d < 0 ? -d : d; return m < 0.5 ? 0 : (m < 1.5 ? 1 : 2); }
    // the last (shortest) variant of "long|short"
    function lastV(t as String) as String {
        var i = t.find("|");
        while (i != null) { t = t.substring(i + 1, t.length()) as String; i = t.find("|"); }
        return t;
    }
    // the y of the line k of ne lines at the bottom of a list (the last at 0.845 S), lifted by lf, lh apart
    function footY(S as Number, k as Number, ne as Number, lf as Float, lh as Float) as Float { return S * 0.845 - lf - (ne - 1 - k) * lh; }
    // every list on the wheel (wheelRows, wheelBand): the centre row big and white in the pill (a menu) or beside the orange marker, its
    // sub line under it while it is centred, the counter under the title where there is room; title: a fixed one with its short form
    // tshort, or a name (tshort null); count: the counter ("long|short", null: n/N); extra = lines at the bottom ([text ("long|short"),
    // colour, a name]), as many as fit from the first. The rows drawn go to gRows ([offset to the selection, y / S], FlowDelegate.onTap)
    function list(dc as Dc, F as Flow, S as Number, P as Palette, items as Array, title as String, tshort, isMenu as Boolean, sub, count, extra as Array) as Void {
        var n = items.size(), c = S / 2, sel = F.sel, G = gap(S), pos = F.sel.toFloat();
        // the title: a fixed one moves down until its short form fits the circle, a name is cut (1.13.1: measured once per title, gLt)
        var tv = tshort != null ? title + "|" + tshort : title, lt = $.gLt;
        if (lt == null || !(lt[0] as String).equals(tv) || lt[1] != S) { lt = listTitle(dc, S, tv, tshort); $.gLt = lt; }
        txt(dc, c, lt[2], XT, lt[3], P.dim);
        var tb = lt[4] as Float;
        // the lines at the bottom (listFoot, kept in gLf while they stay)
        var ft = listFoot(dc, S, extra), ne = ft[2] as Number, et = ft[4] as Float, lines = ft[5] as Array;
        for (var k2 = 0; k2 < ne; k2++) { txt(dc, c, footY(S, k2, ne, ft[3] as Float, inkH(dc, XT) + G), XT, lines[k2], (extra[k2] as Array)[1] as Number); }
        if (n == 0) { var f0 = byInk(dc, [SM, XT], S * 0.12); put(dc, c, c, f0, "Nothing yet", (S * 0.74).toNumber(), P.dim, false, R0); startHint(dc, S, P); return; }
        var ph = S * 0.14, side = byInk(dc, [TI, XT], S * 0.11), gb = !isMenu && sub instanceof String ? inkH(dc, XT) + G : 0.0;
        var st = et, k0 = -1, ky = 0.0, kf = XT, nt = et;
        var rows = wheelRows(S, pos, n, F.dragRow(), gb);
        for (var r = 0; r < rows.size(); r++) {
            var row = rows[r] as Array, i = row[0] as Number, d = row[1] as Float, y = row[2] as Float;
            var b = wheelBand(d), t = items[i] as String, on = isMenu && b == 0;
            var f = b > 1 ? XT : (b > 0 ? side : (isMenu ? inPill(dc, "Ag", [ME, SM, XT], S, ph) : fontIn(dc, t, [ME, SM], (S * 0.74).toNumber(), S * 0.15)));
            if (y - up(dc, f) < tb + G || y + dn(dc, f, t) > et || (b > 0 && roomC(dc, c, y, f, t, R0) < S * 0.3)) { continue; }
            if (b == 0) { dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(S * 0.1, y - S * 0.055, S * 0.012 + 1, S * 0.11); } // 1.14.1: the marker goes with the centre row (no pill, also on a menu)
            putC(dc, c, y, f, t, (S * (b > 1 ? 0.55 : (on ? 0.7 : (b > 0 ? 0.66 : 0.74)))).toNumber(), b > 1 ? P.far : (b > 0 ? P.dim : P.fg));
            $.gRows.add([i - sel, y / S]);
            if (on && y - ph / 2 < st) { st = y - ph / 2; } else if (y - up(dc, f) < st) { st = y - up(dc, f); }
            if (b == 0) { k0 = i; ky = y; kf = f; } else if (k0 >= 0 && i == k0 + 1) { nt = y - up(dc, f); }
        }
        // the centre row's sub line (while it is the selection and centred)
        if (gb > 0 && k0 == sel && absF(k0 - pos) < 0.3) {
            var su = sub as String, yu = below(dc, ky + dn(dc, kf, items[k0] as String), XT, 0);
            if (yu + dn(dc, XT, su) + G <= nt) { put(dc, c, yu, XT, su, (S * 0.7).toNumber(), P.acc, false, R0); }
        }
        if (!isMenu) {
            var lc = listCount(dc, S, count != null ? count as String : (sel + 1).toString() + "/" + n.toString(), tb);
            if ((lc[1] as Float) + dn(dc, XT, lc[2] as String) <= st - G) { txt(dc, c, lc[1], XT, lc[3], P.dim); }
        }
        scrollArc(dc, S, P, pos, n);
        startHint(dc, S, P);
    }
    // 1.13.1 (js listTitle): the list's title as put() draws it, measured once per title: [key, S, y, text, its ink bottom]
    function listTitle(dc as Dc, S as Number, tv as String, tshort) as Array {
        var c = S / 2, fixed = tshort != null, ty = fixed ? downTo(dc, XT, tshort as String, S * 0.12, R0) : S * 0.12;
        var trm = roomC(dc, c, ty, XT, "A", R0), tt = pick(dc, tv, XT, trm < (S * 0.62).toNumber() ? trm : (S * 0.62).toNumber(), !fixed);
        var m = roomC(dc, c, ty, XT, first(tt), R0), w = (S * 0.62).toNumber(), mm = w < m ? w : m;
        return [tv, S, ty, fit(dc, pick(dc, tt, XT, mm, !fixed), XT, mm), ty + dn(dc, XT, tt)];
    }
    // 1.13.1 (js listCount): the counter under the title ("long|short") as put() draws it, kept while it and the title stay: [key, y,
    // the variant, the text]
    function listCount(dc as Dc, S as Number, cs as String, tb as Float) as Array {
        var k = cs + "|" + tb.toString(), l = $.gLc;
        if (l != null) { if ((l[0] as String).equals(k)) { return l; } }
        var c = S / 2, ct = pick(dc, cs, XT, (S * 0.62).toNumber(), false), yc = below(dc, tb, XT, S * 0.19);
        var m = roomC(dc, c, yc, XT, first(ct), R0), w = (S * 0.62).toNumber(), mm = w < m ? w : m;
        l = [k, yc, ct, fit(dc, pick(dc, ct, XT, mm, false), XT, mm)];
        $.gLc = l;
        return l;
    }
    // 1.13.1 (js listFoot): the lines at the bottom: the last one at 0.845 S, the others above it, lifted until their shortest variants
    // fit the circle (the block stays below 0.6 S); one without room goes (from the last). Kept while the lines stay: [key, S, lines,
    // lift, the rows' bottom (et), the texts as put() draws them]
    function listFoot(dc as Dc, S as Number, extra as Array) as Array {
        var key = "";
        for (var q = 0; q < extra.size(); q++) { var x = extra[q] as Array; key = key + (x[0] as String) + (x[2] == true ? "#1" : "#0"); }
        var l = $.gLf;
        if (l != null) { if ((l[0] as String).equals(key) && l[1] == S) { return l; } }
        var c = S / 2, G = gap(S), ne = extra.size(), lf = 0.0, et = S * (0.5 + R0), lh = inkH(dc, XT) + G;
        while (ne > 0) {
            var ok = true;
            for (var k = 0; k < ne && ok; k++) {
                var m = roomC(dc, c, footY(S, k, ne, lf, lh), XT, "g", R0), e = extra[k] as Array;
                if (m < S * 0.3 || (e[2] != true && dc.getTextWidthInPixels(lastV(e[0] as String), XT) > m)) { ok = false; }
            }
            if (ok) { break; }
            if (footY(S, 0, ne, lf, lh) - up(dc, XT) - G >= S * 0.6) { lf += G; } else { ne--; lf = 0.0; }
        }
        var tx = [] as Array;
        for (var k2 = 0; k2 < ne; k2++) {
            var y2 = footY(S, k2, ne, lf, lh), m2 = roomC(dc, c, y2, XT, "g", R0), e2 = extra[k2] as Array, u = e2[2] == true, w = (S * 0.7).toNumber();
            var t2 = pick(dc, e2[0] as String, XT, m2 < w ? m2 : w, u), m3 = roomC(dc, c, y2, XT, first(t2), R0), mm = w < m3 ? w : m3;
            tx.add(fit(dc, pick(dc, t2, XT, mm, u), XT, mm));
            if (k2 == 0) { et = y2 - up(dc, XT) - G; }
        }
        l = [key, S, ne, lf, et, tx];
        $.gLf = l;
        return l;
    }
    // 1.13.1 (js putC): put() for a list row (a name: never split into variants), its cut text kept (1.13.3: in gPf, pf; a cut name measured
    // letter by letter every frame was the most expensive part of a list's frame)
    function putC(dc as Dc, x, y, f, t as String, w, col as Number) as Void {
        var m = roomC(dc, x, y, f, first(t), R0), mm = w < m ? w : m;
        txt(dc, x, y, f, pf(dc, t, f, mm, true), col);
    }
    // the heart rate (and the session clock) on one line, centred at y; the clock goes where there is no room for both
    function hrClock(dc as Dc, F as Flow, S as Number, P as Palette, y, now as Number, f, withClock as Boolean) as Void {
        var c = S / 2, h = F.hr > 0 ? F.hr.toString() : "--", ck = clock(now - F.start - F.pauseT), hs = S * 0.045, G = gap(S);
        var wh = dc.getTextWidthInPixels(h, f), wc = withClock ? dc.getTextWidthInPixels(ck, XT) + S * 0.06 : 0, m = roomC(dc, c, y, f, h, R0);
        var both = withClock && hs + G + wh + wc <= m, x0 = c - (hs + G + wh + (both ? wc : 0)) / 2.0;
        heart(dc, x0 + hs / 2.0, y, hs, P.hr); txtL(dc, x0 + hs + G, y, f, h, P.fg);
        if (both) { txtL(dc, x0 + hs + G + wh + S * 0.06, y, XT, ck, P.dim); }
    }
    // the set screen: heart rate and clock, the exercise, SET n OF m with last time's numbers left and right (pushed out, never touching it),
    // kg x reps big (one font for both, the largest that fits the room between), the bar under the focused one and the units, DONE
    function drawSet(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var e = F.curEx(), c = S / 2, t = F.exT(e), it = F.planItem(), G = gap(S), timed = t.equals("time"), bw = t.equals("bw");
        startHint(dc, S, P);
        var hf = byInk(dc, [XT], S), hy = S * 0.12;
        hrClock(dc, F, S, P, hy, now, hf, true);
        var yb = hy + dn(dc, XT, "0");
        var nm = strOf(e["n"]), nf = byInk(dc, [SM, XT], S * 0.11), ny = below(dc, yb, nf, S * 0.22);
        var mk = F.markOn(now); // 1.14.5: after the rest the changed lines on an orange band for CARD_S s (the set, the exercise when it is another one)
        if (mk && F.sfN) { markTxt(dc, c, ny, nf, nm, (S * 0.74).toNumber(), P, true); } else { put(dc, c, ny, nf, nm, (S * 0.74).toNumber(), P.fg, true, R0); }
        yb = ny + dn(dc, nf, nm);
        // SET n OF m (short: SET n/m) with last time's numbers beside it; the numbers go where there is no room
        var sy = below(dc, yb, XT, S * 0.315), lp = lastSet(F, e), xs = [S * 0.285, S * 0.735] as Array<Float>;
        var ls = ["", ""] as Array<String>;
        if (lp != null) {
            if (timed) { ls = ["", clock(numOf(lp[1]))] as Array<String>; }
            else { var lk = fltOf(lp[0]); ls = [bw && lk == 0.0 ? "BW" : kgTxt(lk), numOf(lp[1]).toString()] as Array<String>; }
        }
        var m = roomC(dc, c, sy, XT, "SET", R0), lw = [dc.getTextWidthInPixels(ls[0], XT), dc.getTextWidthInPixels(ls[1], XT)] as Array<Number>;
        var no = "SET " + F.setNo().toString() + (it != null ? " OF " + numOf(it[1]).toString() : ""), side = lw[0] > lw[1] ? lw[0] : lw[1];
        if (dc.getTextWidthInPixels(no, XT) + 2 * (side + S * 0.06) > m) { no = "SET " + F.setNo().toString() + (it != null ? "/" + numOf(it[1]).toString() : ""); }
        var nw = dc.getTextWidthInPixels(no, XT), lastOn = lp != null && nw + 2 * (side + S * 0.06) <= m;
        if (mk) { markTxt(dc, c, sy, XT, no, S, P, false); } else { txt(dc, c, sy, XT, no, P.acc); }
        if (lastOn) {
            for (var i = 0; i < 2; i++) {
                if (ls[i].length() == 0) { continue; }
                var x = xs[i], w = lw[i] / 2.0, hw = nw / 2.0 + S * 0.04;
                if (i == 0 && x + w > c - hw) { x = c - hw - w; }
                if (i == 1 && x - w < c + hw) { x = c + hw + w; }
                if (i == 0 && x - w < c - m / 2.0) { x = c - m / 2.0 + w; }
                if (i == 1 && x + w > c + m / 2.0) { x = c + m / 2.0 - w; }
                txt(dc, x, sy, XT, ls[i], P.lbl);
            }
        }
        yb = sy + dn(dc, XT, no);
        // DONE at the bottom, the units (timed: hold / of 10:00) and the focus bar above it
        var py = S * 0.815, ph = S * 0.12, lab = timed && !(F.holdAt > 0) ? "GO" : "DONE", pf = inPill(dc, lab, [SM, XT], S * 0.36, ph);
        pill(dc, c, py, S * 0.4, ph, P.acc); put(dc, c, py, pf, lab, (S * 0.36).toNumber(), P.ink, false, R0);
        var uy = above(dc, py - ph / 2.0, XT, "reps", S * 0.665), bh = S * 0.016 + 1, by = uy - up(dc, XT) - G - bh;
        var top = yb + G, bot = by - G; // 1.14.0: no wheel (its neighbours took room here)
        if (timed) {
            var held = F.holdAt > 0, v = held ? clock(now - F.holdAt) : clock(F.reps);
            var bf = numIn(dc, [v], [NHO, NME, NMI, ME], [(S * 0.6).toNumber()], [c], top, bot, R0);
            var y = numY(dc, bf, top, bot);
            txt(dc, c, y, bf, v, P.acc);
            dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(S * 0.36, by, S * 0.28, bh); put(dc, c, uy, XT, held ? "of " + clock(F.reps) : "hold", (S * 0.5).toNumber(), P.fg, false, R0);
        } else {
            var val = [bw && F.kg == 0.0 ? "BW" : kgTxt(F.kg), F.reps.toString()] as Array<String>, unit = [bw ? "+kg" : "kg", "reps"] as Array<String>;
            var mx = [(S * 0.34).toNumber(), (S * 0.28).toNumber()] as Array<Number>, isBW = val[0].equals("BW");
            // one number font for both (BW: a text font, the number fonts have digits only)
            var nfn = numIn(dc, isBW ? [val[1]] : val, [NHO, NME, NMI, LA, ME, SM], isBW ? [mx[1]] : mx, isBW ? [xs[1]] : xs, top, bot, R0);
            var bwf = fontIn(dc, "BW", [LA, ME, SM], mx[0], bot - top), y = numY(dc, nfn, top, bot);
            txt(dc, S * 0.515, y, XT, "x", P.dim);
            for (var i = 0; i < 2; i++) {
                var on = F.focus == i, f = val[i].equals("BW") ? bwf : nfn;
                txt(dc, xs[i], y, f, val[i], on ? P.acc : P.fg);
                if (on) { dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(xs[i] - S * 0.12, by, S * 0.24, bh); }
                put(dc, xs[i], uy, XT, unit[i], (S * 0.3).toNumber(), on ? P.fg : P.lbl, false, R0);
            }
        }
    }
    // the first number font in which every v[i] (centred on x[i]) is at most w[i] wide (and inside the circle r) and whose digits fit the rows top..bot
    // (1.13.3: kept in gMx by the numbers' shape)
    function numIn(dc as Dc, v as Array, fonts as Array, w as Array, x as Array, top, bot, r) {
        var key = "n#" + fonts[0].toString() + "#" + fonts.size().toString() + "#" + top.toString() + "#" + bot.toString() + "#" + r.toString();
        for (var k = 0; k < v.size(); k++) { key = key + "#" + shape(v[k] as String) + "#" + w[k].toString() + "#" + x[k].toString(); }
        var q = $.gMx[key];
        if (q != null) { return q; }
        var f = numPick(dc, v, fonts, w, x, top, bot, r);
        mxPut(key, f);
        return f;
    }
    function numPick(dc as Dc, v as Array, fonts as Array, w as Array, x as Array, top, bot, r) {
        for (var i = 0; i < fonts.size(); i++) {
            var f = fonts[i], y = numY(dc, f, top, bot), ok = up(dc, f) + dn(dc, f, "0") <= bot - top;
            for (var k = 0; k < v.size() && ok; k++) { var m = roomC(dc, x[k], y, f, "0", r), ww = w[k] < m ? w[k] : m; if (dc.getTextWidthInPixels(v[k] as String, f) > ww) { ok = false; } }
            if (ok) { return f; }
        }
        return fonts[fonts.size() - 1];
    }
    // the y that centres the digits of font f in the rows top..bot
    function numY(dc as Dc, f, top, bot) as Float { return (top + bot) / 2.0 + (up(dc, f) - dn(dc, f, "0")) / 2.0; }
    // js/watchflow.js lastSet(F, e): last session's set with the number of the set now (its last one when today goes further): [kg, reps] or null
    function lastSet(F as Flow, e as Dictionary) as Array? {
        var s = arrOf(e["s"]);
        if (s.size() == 0) { return null; }
        var n = F.setNo() - 1;
        var p = arrOf(n >= 0 && n < s.size() ? s[n] : s[s.size() - 1]);
        return p.size() >= 2 ? p : null;
    }
    // the rest: the ring, heart rate, the clock, the exercise, its last sets (as many as fit, at most 3), what comes next, SKIP; all inside the ring
    function drawRest(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var left = F.restLeft(now), c = S / 2, r = c - (S * 0.04).toNumber(), e = F.curEx(), t = F.exT(e), G = gap(S), ri = 0.5 - 0.04 - 0.025 - 0.015;
        var part = F.restLen > 0 ? left.toFloat() / F.restLen : 0.0;
        dc.setPenWidth(pw(S * 0.05)); dc.setColor(P.faint, Graphics.COLOR_TRANSPARENT); dc.drawCircle(c, c, r);
        if (part > 0.0) {
            dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT);
            if (part >= 0.999) { dc.drawCircle(c, c, r); }
            else { dc.drawArc(c, c, r, Graphics.ARC_CLOCKWISE, 90, 90 - (part * 360).toNumber()); } // from 12 o'clock, clockwise
        }
        dc.setPenWidth(1);
        // from the bottom: SKIP, the next set, NEXT
        var it = F.planItem(), nx = e;
        if (it != null) { var l = F.exList(), j = exIndex(l, it[0]); nx = j >= 0 ? l[j] as Dictionary : { "id" => strOf(it[0]), "n" => strOf(it[0]), "t" => "w" } as Dictionary; }
        var v = F.prefillOf(nx), nt = F.exT(nx), vt = setShort(nt, fltOf(v[0]), numOf(v[1])), vm = setMini(nt, fltOf(v[0]), numOf(v[1])), no = F.setNo().toString(), lab = "", val = vt;
        var same = strOf(nx["id"]).equals(strOf(e["id"]));
        if (same) { lab = "NEXT: SET " + no + (it != null ? " OF " + numOf(it[1]).toString() : "") + "|NEXT: SET " + no + (it != null ? "/" + numOf(it[1]).toString() : ""); val = vt + "|" + vm; }
        else { lab = "NEXT: " + strOf(nx["n"]).toUpper(); val = "Set " + no + (it != null ? "/" + numOf(it[1]).toString() : "") + ", " + vt + "|" + vt + "|" + vm; }
        var ky = S * 0.85; put(dc, c, ky, XT, "SKIP", S, P.acc, false, ri);
        var vy = above(dc, ky - up(dc, XT), XT, val, S * 0.758); put(dc, c, vy, XT, val, (S * 0.7).toNumber(), P.fg, false, ri);
        var ly = above(dc, vy - up(dc, XT), XT, lab, S * 0.7), lr = roomC(dc, c, ly, XT, lab, ri), lm = (S * 0.7).toNumber();
        if (!same && dc.getTextWidthInPixels(lab, XT) > (lr < lm ? lr : lm)) { lab = strOf(nx["n"]).toUpper(); } // 1.14.4: a name too long after "NEXT: " goes alone before it is cut (OA LOCK-OFF LEFT: the other arm)
        put(dc, c, ly, XT, lab, lm, P.lbl, !same, ri);
        // from the top: heart rate, the clock (NUMBER_MEDIUM, smaller where it does not fit), the exercise
        var hf = byInk(dc, [SM, XT], S * 0.1), hy = S * 0.15 > up(dc, hf) + S * 0.1 ? S * 0.15 : up(dc, hf) + S * 0.1;
        hrClock(dc, F, S, P, hy, now, hf, false);
        var lt = ly - up(dc, XT) - G, ct = clock(left), nm = strOf(e["n"]).toUpper();
        var cf = fontIn(dc, ct, [NME, NMI, ME], (S * 0.6).toNumber(), (lt - (hy + dn(dc, hf, "0")) - 2 * G) * 0.62), cy = below(dc, hy + dn(dc, hf, "0"), cf, S * 0.3);
        txt(dc, c, cy, cf, ct, left <= 5 ? P.acc : P.fg);
        var ny = below(dc, cy + dn(dc, cf, ct), XT, S * 0.425); put(dc, c, ny, XT, nm, (S * 0.62).toNumber(), P.acc, true, ri);
        // the sets between: the last k that fit
        var mine = F.setsOf(strOf(e["id"])), dy = up(dc, XT) + dn(dc, XT, "g") + G;
        var k = ((lt - (ny + dn(dc, XT, nm)) - G) / dy).toNumber();
        if (k > 3) { k = 3; }
        if (k > mine.size()) { k = mine.size(); }
        for (var j2 = 0; j2 < k; j2++) {
            var q = mine[mine.size() - k + j2], no2 = (mine.size() - k + j2 + 1).toString(), qk = fltOf(q["kg"]), qr = numOf(q["reps"]);
            var ln = no2 + "   " + setShort(t, qk, qr) + "|" + no2 + "  " + setMini(t, qk, qr);
            put(dc, c, ny + dn(dc, XT, nm) + G + up(dc, XT) + j2 * dy, XT, ln, (S * 0.64).toNumber(), P.fg, false, ri);
        }
    }
    /* ---- 1.13.5 (the owner's fenix 8 closed the app 30 min into a ride: a stack overflow is the suspect): the banners over a recording
     *      are flat. Their texts, fonts and lines are measured once per banner (flashLay, fuelLay: kept in gFl / gFb, js LC.fl / LC.fb) and
     *      every frame draws them with plain calls (fill, txt): no put / pf / numIn per frame, one level under Draw.screen. ---- */
    function prFlash(dc as Dc, S as Number, P as Palette, f as Dictionary) as Void {
        var q = $.gFl, u = numOf(f["until"]);
        if (q == null || (q[0] as Number) != u || (q[1] as Number) != S || (q[2] as Number) != 0) { q = flashLay(dc, null, S, f, 0); $.gFl = q; }
        var c = S / 2;
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillCircle(c, c, c);
        txt(dc, c, q[4], q[3], q[5], P.ink); txt(dc, c, q[7], q[6], q[8], P.ink); txt(dc, c, q[10], q[9], q[11], P.ink);
    }
    // the lap banner for 5 s
    function lapFlash(dc as Dc, F as Flow, S as Number, P as Palette, f as Dictionary) as Void {
        var q = $.gFl, u = numOf(f["until"]);
        if (q == null || (q[0] as Number) != u || (q[1] as Number) != S || (q[2] as Number) != 1) { q = flashLay(dc, F, S, f, 1); $.gFl = q; }
        var c = S / 2;
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillCircle(c, c, c);
        txt(dc, c, q[4], q[3], q[5], P.ink); txt(dc, c, q[7], q[6], q[8], P.ink); txt(dc, c, q[10], q[9], q[11], P.ink);
    }
    // 1.15.0: the route ride's banner: a stage ended (its km and climb), the finish (the route's), the e-bike's battery empty; orange like a lap
    function routeFlash(dc as Dc, S as Number, P as Palette, f as Dictionary) as Void {
        var c = S / 2, k = strOf(f["k"]), st = k.equals("stage"), fin = k.equals("fin"), bt = k.equals("batt"), n = numOf(f["n"]).toString();
        var a = st ? "STAGE " + n + " DONE|STAGE " + n : (fin ? "FINISH" : "BATTERY"), b = bt ? "EMPTY" : rkTxt(fltOf(f["d"])) + " km";
        var u = rnd(fltOf(f["up"])).toString() + " m up", d = bt ? "Motor off" : (fin ? u + ", " + clock(numOf(f["t"])) + "|" + u : u);
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillCircle(c, c, c);
        var af = byInk(dc, [ME, SM, XT], S * 0.13), bf = fontIn(dc, b, [LA, ME, SM], (S * 0.84).toNumber(), S * 0.2), df = fontIn(dc, first(d), [ME, SM, XT], (S * 0.74).toNumber(), S * 0.13);
        put(dc, c, S * 0.27, af, a, S, P.ink, false, R0); put(dc, c, S * 0.5, bf, b, S, P.ink, false, R0); put(dc, c, S * 0.71, df, d, S, P.ink, false, R0);
    }
    // the flash's three lines, measured once (lap 1: "LAP n", the lap's time, its speed / pace / km; lap 0: NEW RECORD, PR, the set):
    // [until, S, lap, then font, y, text three times]
    function flashLay(dc as Dc, F, S as Number, f as Dictionary, lap as Number) as Array {
        var c = S / 2, u = numOf(f["until"]);
        if (lap == 0 || F == null) {
            var t = strOf(f["t"]), kg = fltOf(f["kg"]), r = numOf(f["reps"]);
            var v = t.equals("bw") ? r.toString() + " reps" : (t.equals("time") ? clock(r) : kgTxt(kg) + " x " + r.toString());
            var a = byInk(dc, [SM, XT], S * 0.12), b = fontIn(dc, "PR", [LA, ME, SM], S, S * 0.2), d = fontIn(dc, v, [ME, SM, XT], (S * 0.74).toNumber(), S * 0.14);
            var am = roomC(dc, c, S * 0.27, a, "NEW RECORD", R0), dm = roomC(dc, c, S * 0.72, d, v, R0), dw = (S * 0.74).toNumber() < dm ? (S * 0.74).toNumber() : dm;
            return [u, S, 0, a, S * 0.27, pf(dc, "NEW RECORD", a, am, false), b, S * 0.5, "PR", d, S * 0.72, pf(dc, v, d, dw, false)] as Array;
        }
        var Fl = F as Flow, t1 = numOf(f["t"]), d1 = fltOf(f["d"]), l = "";
        if (Fl.sp.equals("ride")) { l = (t1 > 0 ? d1 / t1 * 3.6 : 0.0).format("%.1f") + " km/h"; }
        else if (Fl.sp.equals("run")) { l = Fields.pace(t1.toFloat(), d1) + " /km"; }
        else { l = kmTxt(d1) + " km"; }
        var a1 = byInk(dc, [ME, SM, XT], S * 0.13), ay = S * 0.26, ct = clock(t1), lt = "LAP " + numOf(f["n"]).toString(), am1 = roomC(dc, c, ay, a1, lt, R0);
        var lf = fontIn(dc, l, [ME, SM, XT], (S * 0.8).toNumber(), S * 0.13), ly = S * 0.69, lm = roomC(dc, c, ly, lf, l, R0);
        var top = ay + dn(dc, a1, "LAP") + gap(S), bot = ly - up(dc, lf) - gap(S), nf = numPick(dc, [ct], [NHO, NME, NMI], [(S * 0.84).toNumber()], [c], top, bot, R0);
        return [u, S, 1, a1, ay, pf(dc, lt, a1, am1, false), nf, numY(dc, nf, top, bot), ct, lf, ly, pf(dc, l, lf, (S * 0.8).toNumber() < lm ? (S * 0.8).toNumber() : lm, false)] as Array;
    }
    // the summary: page 0 the totals, then one page per exercise with every set (as many as fit, then "+ n more")
    // 1.14.0 (js drawKrec): the free strength session (Free session): FREE SESSION on top, the time without the pauses large, the heart
    // rate under it, the recording arc; START (the only key) opens the pause list
    function drawKrec(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var c = S / 2, G = gap(S), el = now - F.start - F.pauseT, t = clock(el > 0 ? el : 0);
        recRing(dc, S, P, true);
        var tf = byInk(dc, [SM, XT], S * 0.1), ty = S * 0.22; put(dc, c, ty, tf, "FREE SESSION|STRENGTH", S, P.acc, false, R0);
        var hf = byInk(dc, [ME, SM, XT], S * 0.12), hy = S * 0.74; hrClock(dc, F, S, P, hy, now, hf, false);
        var top = ty + dn(dc, tf, "S") + G, bot = hy - up(dc, hf) - 2 * G;
        var nf = numIn(dc, [t], [NTH, NHO, NME, NMI], [(S * 0.8).toNumber()], [c], top, bot, R0);
        txt(dc, c, numY(dc, nf, top, bot), nf, t, P.fg);
    }
    // 1.14.0 (js drawFsum): a free session's summary: its state, the time, the areas ticked (or "No areas"), the heart rate, DONE
    function drawFsum(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var s = F.sum;
        if (s == null) { return; }
        var c = S / 2, G = gap(S), st = numOf(s["st"]), a = arrOf(s["areas"]), n = a.size();
        var sf = byInk(dc, [SM, XT], S * 0.1), sy = S * 0.15 > up(dc, sf) + S * 0.1 ? S * 0.15 : up(dc, sf) + S * 0.1;
        var stt = "Sends when the phone is near|Waiting for the phone|Not sent yet", sc = P.fg, f = XT;
        if (st == ST_SAVED) { stt = "SAVED"; sc = P.acc; f = sf; } else if (st == ST_SENDING) { stt = "SENDING"; sc = P.dim; f = sf; } else if (st == ST_FAILED) { stt = "NOT SAVED"; sc = P.acc; f = sf; }
        put(dc, c, sy, f, stt, S, sc, false, R0);
        put(dc, c, S * 0.87, XT, "DONE", S, P.lbl, false, R0);
        var hy = S * 0.73, ay = S * 0.62, at = "No areas";
        if (n > 0) {
            var j = "", j2 = "";
            for (var i = 0; i < n; i++) { j += (i > 0 ? ", " : "") + strOf(a[i]); if (i < 2) { j2 += (i > 0 ? ", " : "") + strOf(a[i]); } }
            at = j + "|" + (n > 2 ? j2 + " +" + (n - 2).toString() + "|" : "") + plural(n, "area", "areas");
        }
        put(dc, c, ay, XT, at, (S * 0.8).toNumber(), n > 0 ? P.acc : P.lbl, false, R0);
        var hd = s["hr"], ht = "no heart rate|no HR";
        if (hd instanceof Dictionary) { var hx = hd as Dictionary, av = numOf(hx["avg"]).toString(); ht = av + " avg, " + numOf(hx["max"]).toString() + " max|" + av + " avg"; }
        var hm = roomC(dc, c, hy, XT, "g", R0) - S * 0.07 - 2, h2 = pick(dc, ht, XT, hm, false), hw = twC(dc, h2, XT), x0 = c - (hw + S * 0.07) / 2;
        heart(dc, x0 + S * 0.02, hy, S * 0.042, P.hr); putL(dc, x0 + S * 0.07, hy, XT, h2, S, P.fg, false, R0);
        var top = sy + dn(dc, f, "S") + G, bot = ay - up(dc, XT) - 2 * G, ct = clock(numOf(s["dur"]));
        var nf = numIn(dc, [ct], [NHO, NME, NMI], [(S * 0.7).toNumber()], [c], top, bot, R0);
        txt(dc, c, numY(dc, nf, top, bot), nf, ct, P.fg);
    }
    function drawSum(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var s = F.sum, c = S / 2, G = gap(S);
        if (s == null) { return; }
        if (s["free"] == true) { drawFsum(dc, F, S, P); return; } // 1.14.0: a free session
        var exs = arrOf(s["ex"]), pg = F.sel;
        pageDots(dc, S, P, exs.size() + 1, pg);
        var dy0 = S * 0.87, bt = dy0 - up(dc, XT) - G;
        if (pg > 0 && pg <= exs.size()) {
            put(dc, c, dy0, XT, "DONE", S, P.lbl, false, R0);
            var ex1 = exs[pg - 1] as Dictionary, t = strOf(ex1["t"]), ss = arrOf(ex1["s"]), vol = 0.0, nm = strOf(ex1["n"]);
            for (var i = 0; i < ss.size(); i++) { var y0 = arrOf(ss[i]); vol += fltOf(y0[0]) * numOf(y0[1]); }
            var nf = byInk(dc, [SM, XT], S * 0.11), ny = S * 0.2 > up(dc, nf) + S * 0.12 ? S * 0.2 : up(dc, nf) + S * 0.12;
            put(dc, c, ny, nf, nm, (S * 0.7).toNumber(), P.acc, true, R0);
            var ns = plural(ss.size(), "set", "sets"), info = ns + (!t.equals("time") && vol > 0.0 ? ", " + volTxt(vol) + " kg|" + ns : ""), iy = below(dc, ny + dn(dc, nf, nm), XT, S * 0.285);
            put(dc, c, iy, XT, info, (S * 0.7).toNumber(), P.lbl, false, R0);
            var dy1 = up(dc, XT) + dn(dc, XT, "g") + G, dy = dy1 > S * 0.08 ? dy1 : S * 0.08, ya = below(dc, iy + dn(dc, XT, info), XT, S * 0.38);
            var k = ((bt - (ya - up(dc, XT))) / dy).toNumber();
            if (k >= ss.size()) { k = ss.size(); } else { k = k - 1; }
            if (k < 0) { k = 0; }
            for (var i = 0; i < k; i++) {
                var y1 = arrOf(ss[i]), pr = numOf(y1[2]) == 1, kk = fltOf(y1[0]), rr = numOf(y1[1]);
                var ln = (i + 1).toString() + "   " + setShort(t, kk, rr) + (pr ? "  PR" : "") + "|" + (i + 1).toString() + "  " + setMini(t, kk, rr) + (pr ? " PR" : "");
                put(dc, c, ya + i * dy, XT, ln, (S * 0.7).toNumber(), pr ? P.acc : P.fg, false, R0);
            }
            if (k < ss.size()) { put(dc, c, ya + k * dy, XT, "+ " + (ss.size() - k).toString() + " more", S, P.lbl, false, R0); }
            return;
        }
        var st = numOf(s["st"]), sf = byInk(dc, [SM, XT], S * 0.1), sy = S * 0.15 > up(dc, sf) + S * 0.1 ? S * 0.15 : up(dc, sf) + S * 0.1;
        var stt = "", sc = P.acc;
        if (st == ST_SAVED) { stt = "SAVED"; } else if (st == ST_SENDING) { stt = "SENDING"; sc = P.dim; } else if (st == ST_FAILED) { stt = "NOT SAVED"; }
        if (stt.length() > 0) { put(dc, c, sy, sf, stt, S, sc, false, R0); }
        else { put(dc, c, sy, XT, "Sends when the phone is near|Waiting for the phone|Not sent yet", S, P.fg, false, R0); }
        var yb = sy + dn(dc, stt.length() > 0 ? sf : XT, "S");
        // the time, TIME, the three numbers with labels, the heart rate, the records, DONE; TIME, the records, DONE and the heart rate go
        // (in this order) when there is no room
        var v = [numOf(s["sets"]).toString(), volTxt(fltOf(s["vol"])), numOf(s["exs"]).toString()] as Array<String>, l = ["SETS", "KG", "LIFTS"] as Array<String>;
        var h = s["hr"], prs = numOf(s["prs"]), ht = "no heart rate|no HR";
        if (h instanceof Dictionary) { var ha = numOf((h as Dictionary)["avg"]).toString(); ht = ha + " avg, " + numOf((h as Dictionary)["max"]).toString() + " max|" + ha + " avg"; }
        var du = clock(numOf(s["dur"])), tf = topFont(dc, du, [NMI, ME, SM], (S * 0.8).toNumber(), S * 0.16, yb, S * 0.3);
        for (var lvl = 0; lvl < 5; lvl++) {
            var ty = below(dc, yb, tf, S * 0.3), tl = lvl < 1, py = lvl < 2 && prs > 0, dOn = lvl < 3, hOn = lvl < 4, b0 = dOn ? bt : S * (0.5 + R0);
            var ly = below(dc, ty + dn(dc, tf, "0"), XT, S * 0.395), cy0 = tl ? ly + dn(dc, XT, "T") : ty + dn(dc, tf, "0"), cb = cols(dc, S, P, v, l, cy0, S * 0.52, b0, [ME, SM, XT], false);
            var hy = below(dc, cb, XT, S * 0.69), pry = below(dc, hOn ? hy + dn(dc, XT, "g") : cb, XT, S * 0.77);
            if ((cb < 0 || (py ? pry + dn(dc, XT, "P") : (hOn ? hy + dn(dc, XT, "g") : cb)) > b0) && lvl < 4) { continue; }
            txt(dc, c, ty, tf, du, P.fg);
            if (tl) { put(dc, c, ly, XT, "TIME", S, P.lbl, false, R0); }
            if (dOn) { put(dc, c, dy0, XT, "DONE", S, P.lbl, false, R0); }
            cols(dc, S, P, v, l, cy0, S * 0.52, b0, [ME, SM, XT], true);
            if (py) { put(dc, c, pry, XT, prs.toString() + " PR", S, P.acc, false, R0); }
            if (!hOn) { return; }
            var hm = roomC(dc, c, hy, XT, "g", R0) - S * 0.07 - 2, h2 = pick(dc, ht, XT, hm, false), hw = dc.getTextWidthInPixels(h2, XT), x0 = c - (hw + S * 0.07) / 2.0;
            heart(dc, x0 + S * 0.02, hy, S * 0.042, P.hr); putL(dc, x0 + S * 0.07, hy, XT, h2, S, P.fg, false, R0);
            return;
        }
    }
    // pairing: the six digits of the code from the phone (UP / DOWN, START or a tap on a digit)
    function drawPair(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var c = S / 2, bw = S * 0.1, bh = S * 0.14, gp = S * 0.018, x0 = c - (6 * bw + 5 * gp) / 2.0 + bw / 2.0;
        var tf = byInk(dc, [SM, XT], S * 0.1), ty = S * 0.19; put(dc, c, ty, tf, "PAIR", S, P.acc, false, R0);
        var hy = below(dc, ty + dn(dc, tf, "P"), XT, S * 0.28), m = roomC(dc, c, hy, XT, "p", R0);
        put(dc, c, hy, XT, alt(dc, "Code from the phone", "Phone code", XT, m), S, P.fg, false, R0);
        var df = inPill(dc, "0", [ME, SM, XT], bw - 2, bh);
        for (var i = 0; i < 6; i++) {
            var x = x0 + i * (bw + gp), on = i == F.pairI;
            if (on) { dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillRoundedRectangle(x - bw / 2.0, S * 0.5 - bh / 2.0, bw, bh, S * 0.015); }
            else { dc.setColor(P.faint, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(2); dc.drawRoundedRectangle(x - bw / 2.0, S * 0.5 - bh / 2.0, bw, bh, S * 0.015); dc.setPenWidth(1); }
            txt(dc, x, S * 0.5, df, F.pairD[i], on ? P.ink : (i < F.pairI ? P.fg : P.dim));
            if (on) { tri(dc, x, S * 0.5 - bh / 2.0 - S * 0.03, S * 0.022, true, P.acc); tri(dc, x, S * 0.5 + bh / 2.0 + S * 0.03, S * 0.022, false, P.acc); }
        }
        var st = F.pairSt == P_SENDING ? "Pairing" : (F.pairSt == P_FAIL ? "Wrong code" : (F.pairI == 5 ? "START: pair" : "START: next"));
        var sy = below(dc, S * 0.5 + bh / 2.0 + S * 0.045, XT, S * 0.72); put(dc, c, sy, XT, st, S, F.pairSt == P_FAIL ? P.acc : P.dim, false, R0);
        var py = below(dc, sy + dn(dc, XT, st), XT, S * 0.82), pm = roomC(dc, c, py, XT, "p", R0), pt = alt(dc, "Phone: Settings > Devices", "Settings > Devices", XT, pm);
        if (py + dn(dc, XT, pt) <= S * (0.5 + R0) && dc.getTextWidthInPixels(pt, XT) <= pm) { put(dc, c, py, XT, pt, S, P.dim, false, R0); }
    }

    /* ---- run, ride, other ---- */
    // 1.13.2 (js drawPause): the pause screen (every mode) is a list in menu style: Resume / Save / Discard under the sport and the time
    // ("RUN 12:34"; where it does not fit the time alone); the confirm step: Keep / Discard under "DISCARD RUN?"
    function drawPause(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var t = titleOf(F, now);
        list(dc, F, S, P, F.listItems(), t[0] as String, t[1], true, null, null, []);
    }
    function sportName(F as Flow) as String { return F.sp.equals("other") ? F.tname : F.homeLabel(F.sp); }
    // run / ride / more: the sport, GPS (or the heart rate), the pages, the route line (UP / DOWN or a tap: RPICK; gRouteY), START
    function drawReady(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var c = S / 2, G = gap(S), other = F.sp.equals("other");
        startHint(dc, S, P);
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillCircle(c, S * 0.25, S * 0.1);
        icon(dc, other ? "more" : F.sp, c, S * 0.25, S * 0.12, P.ink);
        var py = S * 0.81, ph = S * 0.13; pill(dc, c, py, S * 0.42, ph, P.acc); put(dc, c, py, inPill(dc, "START", [SM, XT], S * 0.38, ph), "START", S, P.ink, false, R0);
        var bt = py - ph / 2.0 - G, nm = sportName(F), nf = fontIn(dc, nm, [LA, ME, SM, XT], (S * 0.8).toNumber(), S * 0.13);
        var ny = below(dc, S * 0.35, nf, S * 0.445); put(dc, c, ny, nf, nm, (S * 0.8).toNumber(), P.fg, true, R0);
        var yb = ny + dn(dc, nf, nm);
        var gf = byInk(dc, [SM, XT], S * 0.1), gy = below(dc, yb, gf, S * 0.565);
        if (!Sports.gps(F.sp, F.type)) {
            var t = F.hr > 0 ? F.hr.toString() + " bpm" : "Heart rate", w = S * 0.07 + dc.getTextWidthInPixels(t, gf), x0 = c - w / 2.0;
            heart(dc, x0 + S * 0.025, gy, S * 0.045, P.hr); putL(dc, x0 + S * 0.07, gy, gf, t, S, P.fg, false, R0);
        } else {
            // the real fix quality (Recorder.onPosition): ready (usable / good), weak (poor / last known), search
            var q = F.gps, col = q >= 2 ? P.good : (q == 1 ? P.acc : P.lbl), t = q >= 2 ? "GPS ready" : (q == 1 ? "GPS weak" : "GPS search");
            var w = S * 0.055 + dc.getTextWidthInPixels(t, gf), x0 = c - w / 2.0;
            dc.setColor(col, Graphics.COLOR_TRANSPARENT); dc.fillCircle(x0 + S * 0.02, gy, S * 0.02); putL(dc, x0 + S * 0.055, gy, gf, t, S, col, false, R0);
        }
        yb = gy + dn(dc, gf, "p");
        // 1.13.0: the map screen with a route = "+ route", without = "+ map"; an older config's route page = "+ route"
        var n = 0, mp = false;
        for (var j = 0; j < F.pages.size(); j++) { if (F.pages[j].size() == 1 && F.pages[j][0].equals("map")) { mp = true; } else { n++; } }
        var route = F.hasRoutePage() || mp && F.route != null;
        var np = n.toString() + (n == 1 ? " page" : " pages") + (route ? " + route" : (mp ? " + map" : ""));
        if (!other) {
            var i = F.routeIndex(), l = F.routes, rt = "No route", on = false;
            if (i >= 0 && l != null) { on = true; rt = F.route != null ? "Route: " + strOf(l[i]["name"]) : "Loading route"; }
            // the route line first (it can be tapped), the pages line where there is room
            var ry = below(dc, yb, XT, S * 0.64);
            if (ry + dn(dc, XT, rt) <= bt) {
                var y2 = below(dc, ry + dn(dc, XT, rt), XT, S * 0.705), m = roomC(dc, c, y2, XT, "p", R0);
                var pt = dc.getTextWidthInPixels(np + ", edit on phone", XT) <= m ? np + ", edit on phone" : (dc.getTextWidthInPixels(np + ", on phone", XT) <= m ? np + ", on phone" : np);
                var two = y2 + dn(dc, XT, pt) <= bt;
                var y1 = two ? ry : below(dc, yb, XT, S * 0.67);
                if (two) { put(dc, c, y1, XT, pt, (S * 0.62).toNumber(), P.lbl, false, R0); }
                var yr = two ? y2 : y1; put(dc, c, yr, XT, rt, (S * 0.6).toNumber(), on ? P.acc : P.fg, true, R0); $.gRouteY = yr / S;
            }
        } else {
            var y = below(dc, yb, XT, S * 0.655), t2 = n.toString() + (n == 1 ? " data page" : " data pages");
            if (y + dn(dc, XT, t2) <= bt) { put(dc, c, y, XT, t2, (S * 0.62).toNumber(), P.lbl, false, R0); }
        }
    }
    // None or a route sent from the phone, with its length and climb
    function drawRpick(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        list(dc, F, S, P, F.listItems(), "ROUTE", "ROUTE", false, subOf(dc, F, S, F.sel, 0), null, footOf(F, P, 0, null));
    }
    function drawRec(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var R = F.rec;
        if (R == null) { return; }
        var g = F.seg;
        if (g != null) { if (g["hide"] != true) { segScreen(dc, F, S, P, g); return; } }
        var n = F.pageCount(); if (n < 1) { n = 1; } var i = R.pg % n, fu = F.fuel, fon = false;
        if (fu != null) { fon = now < numOf(fu["until"]); }
        // 1.12.: the fuel banner over the page; a page with 5 fields or a widget = the big-number page (bigPage). 1.13.0: js dataPage, inlined
        // here (one stack frame less under the big pages): the route page (an older config's), the map screen ["map"] (with a route the route
        // page, else the track), 6 fields (gridPage), a graphic alone (widgetPage), bigPage, else 1 to 4 fields (drawPage)
        if (i >= F.pages.size()) { if (fon) { fuelBanner(dc, F, S, P, R); } else { routePage(dc, F, S, P); } }
        else {
            var ids = F.pages[i], k = ids.size();
            if (fon) { fuelBanner(dc, F, S, P, R); }
            else if (k == 1 && ids[0].equals("map")) { if (F.route != null) { routePage(dc, F, S, P); } else { trackPage(dc, S, P, R); } }
            else if (k == 6) { gridPage(dc, F, S, P, ids, R, now); }
            else if (k == 1 && Fields.isWidget(ids[0])) { widgetPage(dc, F, S, P, ids[0], R); }
            else if (bigOn(ids)) { bigPage(dc, F, S, P, ids, R, now); } else { drawPage(dc, S, P, F.sp, ids, R); }
        }
        recRing(dc, S, P, !R.auto);
        pageDots(dc, S, P, n, i);
    }
    // a data page: [x, value y, label y, value size, max width] per field for 1 to 4 fields between the separators (h rows, v the middle
    // line); in each cell the label on top, the value with its unit as big as the cell's room allows (auto pause: the first label says so)
    function drawPage(dc as Dc, S as Number, P as Palette, sp as String, ids as Array<String>, R as Rec) as Void {
        var k = ids.size(), c = S / 2, G = gap(S);
        if (k == 0) { return; }
        if (k > 4) { k = 4; }
        var L = [[0.5, 0.53, 0.32, 0.3, 0.84]] as Array<Array<Float>>, h = [] as Array<Float>, v = [] as Array<Float>, cb = [1.0] as Array<Float>;
        if (k == 2) { L = [[0.5, 0.34, 0.2, 0.2, 0.74], [0.5, 0.72, 0.58, 0.2, 0.7]] as Array<Array<Float>>; h = [0.5] as Array<Float>; cb = [0.5, 1.0] as Array<Float>; }
        else if (k == 3) { L = [[0.5, 0.33, 0.18, 0.2, 0.7], [0.29, 0.7, 0.575, 0.14, 0.37], [0.71, 0.7, 0.575, 0.14, 0.37]] as Array<Array<Float>>; h = [0.48] as Array<Float>; v = [0.48, 0.9] as Array<Float>; cb = [0.48, 1.0, 1.0] as Array<Float>; }
        else if (k == 4) { L = [[0.5, 0.255, 0.13, 0.16, 0.6], [0.29, 0.5, 0.405, 0.13, 0.37], [0.71, 0.5, 0.405, 0.13, 0.37], [0.5, 0.765, 0.67, 0.13, 0.5]] as Array<Array<Float>>; h = [0.355, 0.615] as Array<Float>; v = [0.355, 0.615] as Array<Float>; cb = [0.355, 0.615, 0.615, 1.0] as Array<Float>; }
        dc.setColor(P.line, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.006 > 2 ? S * 0.006 : 2));
        for (var j = 0; j < h.size(); j++) {
            var y = h[j], q = 0.25 - (y - 0.5) * (y - 0.5), hw = Math.sqrt(q > 0 ? q : 0.0) * S - S * 0.05;
            dc.drawLine(c - hw, y * S, c + hw, y * S);
        }
        if (v.size() == 2) { dc.drawLine(c, v[0] * S, c, v[1] * S); }
        dc.setPenWidth(1);
        for (var i = 0; i < k; i++) {
            var row = L[i], id = ids[i], x = row[0] * S, px = row[3], mw = (row[4] * S).toNumber(), small = px < 0.15, hrt = id.equals("hr") && !small;
            var ct = (i == 0 ? 0 : (k == 4 && i == 3 ? 0.615 : (k == 4 ? 0.355 : (k == 1 ? 0 : (k == 2 ? 0.5 : 0.48))))) * S, cbt = cb[i] * S;
            var auto = R.auto && i == 0, lt = auto ? "AUTO PAUSE|PAUSED" : Fields.label(id).toUpper() + "|" + shortLab(id);
            var ly = row[2] * S > ct + G + up(dc, XT) + (ct == 0 ? S * 0.06 : 0) ? row[2] * S : ct + G + up(dc, XT) + (ct == 0 ? S * 0.06 : 0);
            var lm = roomC(dc, x, ly, XT, "A", R0) - (hrt ? (S * 0.05).toNumber() : 0), lw = mw - (hrt ? (S * 0.05).toNumber() : 0) < lm ? mw - (hrt ? (S * 0.05).toNumber() : 0) : lm;
            var lab = pf(dc, lt, XT, lw, false), lx = x + (hrt ? S * 0.022 : 0);
            if (auto) { pill(dc, lx, ly, twC(dc, lab, XT) + S * 0.06, inkH(dc, XT) + 4, P.acc); txt(dc, lx, ly, XT, lab, P.ink); }
            else { txt(dc, lx, ly, XT, lab, P.lbl); }
            if (hrt) { heart(dc, lx - twC(dc, lab, XT) / 2.0 - S * 0.035, ly, S * 0.034, P.hr); }
            var top = ly + dn(dc, XT, lab) + G, bot = cbt - G - (cb[i] == 1.0 ? S * 0.06 : 0);
            valUnit(dc, x, row[1] * S, Fields.text(id, R), small && k > 1 ? "" : Fields.unit(sp, id), px, mw, top, bot, P);
        }
    }
    // a data field's short label (where the long one does not fit)
    function shortLab(id as String) as String {
        var k = ["lapPace", "avgPace", "dist", "lapDist", "lapTime", "hr", "hrZone", "cadence", "power3s", "power", "avgPower", "speed", "avgSpeed",
            "lapPower", "lapHrMax", "lapHr", "lapNo", "grade", "batt", "pmBatt", "fuel", "kcal", "climb",
            "lengths", "swDist", "pace100", "strokeRate", "restT"] as Array<String>;
        var v = ["LAP", "AVG", "DIST", "LAP", "LAP", "HR", "ZONE", "CAD", "3S", "PWR", "AVG", "SPD", "AVG",
            "LAP W", "MAX HR", "AVG HR", "LAP", "GRADE", "BATT", "PM", "FUEL", "KCAL", "UP",
            "LEN", "DIST", "PACE", "SPM", "REST"] as Array<String>;
        var i = k.indexOf(id);
        return i >= 0 ? v[i] : Fields.label(id).toUpper();
    }
    // a value with its unit after it, centred on x, its digits in the rows top..bot (near y), kept inside max and the circle: the value
    // shrinks, the unit goes first; the unit on the value's baseline
    function valUnit(dc as Dc, x, y, v as String, u as String, px as Float, max as Number, top, bot, P as Palette) as Void {
        var fonts = valFonts(px, isNum(v));
        fonts.addAll([LA, ME, SM, XT]);
        valIn(dc, x, y, v, u, fonts, max, top, bot, P, true);
    }
    // 1.12.1: valUnit with the fonts given (big to small); draw false = only the font it would take (bigPair: two numbers in one size)
    // 1.13.3 (js valIn): the choice (font, line, the unit's room, the value's width) kept in gMx by the value's shape, the unit, the fonts and
    // the room: a value whose digits change costs one measurement (its width in the font kept; another width: chosen again)
    function valIn(dc as Dc, x, y, v as String, u as String, fonts as Array, max as Number, top, bot, P as Palette, draw as Boolean) {
        var uf = XT, key = "v#" + shape(v) + "#" + u + "#" + fonts[0].toString() + "#" + fonts.size().toString() + "#" + x.toString() + "#" + y.toString() + "#" + max.toString() + "#" + top.toString() + "#" + bot.toString();
        var q = $.gMx[key];
        if (q != null) { if (dc.getTextWidthInPixels(v, (q as Array)[0]) != (q as Array)[3]) { q = null; } }
        if (q != null) { if (draw) { valDraw(dc, x, v, u, q as Array, P); } return (q as Array)[0]; }
        var uw = u.length() > 0 ? dc.getTextWidthInPixels(u, uf) + 4 : 0, f = fonts[fonts.size() - 1], vw = 0, found = false, yy = y;
        for (var pass = 0; pass < 2 && !found; pass++) {
            if (pass == 1) { uw = 0; }
            for (var i = 0; i < fonts.size() && !found; i++) {
                var g = fonts[i], vu = uw > 0 ? v + u : v, hi = up(dc, g) + dn(dc, g, vu);
                if (hi > bot - top) { continue; }
                var yi = y;
                if (yi - up(dc, g) < top) { yi = top + up(dc, g); }
                if (yi + dn(dc, g, vu) > bot) { yi = bot - dn(dc, g, vu); }
                var m = roomC(dc, x, yi, g, vu, R0); vw = dc.getTextWidthInPixels(v, g);
                if (vw + uw <= (max < m ? max : m)) { f = g; found = true; yy = yi; }
            }
        }
        if (!found) { uw = 0; f = fonts[fonts.size() - 1]; vw = dc.getTextWidthInPixels(v, f); yy = (top + bot) / 2.0; }
        q = [f, yy, uw, vw] as Array; mxPut(key, q);
        if (draw) { valDraw(dc, x, v, u, q as Array, P); }
        return f;
    }
    // valIn's drawing: the value in q's font on its line ([font, y, the unit's room, the value's width]), the unit small on its baseline
    function valDraw(dc as Dc, x, v as String, u as String, q as Array, P as Palette) as Void {
        var f = q[0], yy = q[1], uw = q[2], vw = q[3], x0 = x - (vw + uw) / 2.0;
        txtL(dc, x0, yy, f, v, P.fg);
        if (uw > 0) { var m = fm(dc, f), n = fm(dc, XT), base = yy - m[3] / 2.0 + m[4]; txtL(dc, x0 + vw + 4, base - n[4] + n[3] / 2.0, XT, u, P.lbl); }
    }
    // page dots on the left edge, where the UP / DOWN buttons are, the first page on top
    function pageDots(dc as Dc, S as Number, P as Palette, n as Number, i as Number) as Void {
        if (n < 2) { return; }
        var r = S / 2 - S * 0.035, a0 = 180 + (n - 1) * 5;
        for (var k = 0; k < n; k++) {
            var a = (a0 - k * 10) * Math.PI / 180.0, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
            dc.setColor(k == i ? P.acc : P.dim, Graphics.COLOR_TRANSPARENT); dc.fillCircle(x, y, S * (k == i ? 0.016 : 0.011));
        }
    }
    // the recording ring at the top (dim while paused)
    function recRing(dc as Dc, S as Number, P as Palette, on as Boolean) as Void {
        dc.setColor(on ? P.acc : P.dim, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.024));
        dc.drawArc(S / 2, S / 2, S / 2 - (S * 0.012).toNumber(), Graphics.ARC_CLOCKWISE, 120, 60);
        dc.setPenWidth(1);
    }
    // three numbers with labels in a row below yb (not above y0): one font for the three (the largest whose row fits the circle and the
    // room to bot), the labels under them; where no font fits, one line per number; returns the ink bottom, or -1 when it does not fit
    function cols(dc as Dc, S as Number, P as Palette, v as Array<String>, l as Array<String>, yb, y0, bot, fonts as Array, draw as Boolean) as Float {
        var c = S / 2;
        for (var i = 0; i < fonts.size(); i++) {
            var f = fonts[i], y = below(dc, yb, f, y0), ly = below(dc, y + dn(dc, f, "0"), XT, 0), b = ly + dn(dc, XT, "G");
            if (b > bot) { continue; }
            var dx = colDx(dc, S, v, l, f, y, ly, S * 0.03);
            if (dx < 0) { continue; }
            if (draw) { for (var j = 0; j < 3; j++) { var x = c + (j - 1) * dx; txt(dc, x, y, f, v[j], P.fg); txt(dc, x, ly, XT, l[j], P.lbl); } }
            return b;
        }
        // the last resort (font size setting): one line per number, "1250 AVG W"
        var y1 = below(dc, yb, XT, y0), b1 = -1.0;
        for (var j = 0; j < 3; j++) {
            if (v[j].length() == 0 && l[j].length() == 0) { continue; } // 27.11.4: an empty column (two numbers) is no line
            var wv = dc.getTextWidthInPixels(v[j], XT), sp = S * 0.025, wl = dc.getTextWidthInPixels(l[j], XT), bb = y1 + dn(dc, XT, "G");
            if (bb > bot || wv + sp + wl > roomC(dc, c, y1, XT, "G", R0)) { return -1.0; }
            if (draw) { var x0 = c - (wv + sp + wl) / 2.0; txtL(dc, x0, y1, XT, v[j], P.fg); txtL(dc, x0 + wv + sp, y1, XT, l[j], P.lbl); }
            b1 = bb; y1 = below(dc, bb, XT, 0);
        }
        return b1;
    }
    // the distance of three columns (0.23 S, more where wide texts need it) with the values v in font f at y and the labels l at ly: the
    // outer ones inside the circle, none touching the next; -1 when they do not fit
    function colDx(dc as Dc, S as Number, v as Array<String>, l as Array<String>, f, y, ly, pad) as Float {
        var key = "c#" + shape(v[0]) + "#" + shape(v[1]) + "#" + shape(v[2]) + "#" + l[0] + "#" + l[1] + "#" + l[2] + "#" + f.toString() + "#" + y.toString() + "#" + ly.toString() + "#" + pad.toString(), q = $.gMx[key]; // 1.13.3: kept (gMx)
        if (q != null) { return q as Float; }
        var w = 0;
        for (var j = 0; j < 3; j++) { var a = dc.getTextWidthInPixels(v[j], f), b = dc.getTextWidthInPixels(l[j], XT); if (a > w) { w = a; } if (b > w) { w = b; } }
        var h1 = half(S, y - up(dc, f), y + dn(dc, f, "0"), R0), h2 = half(S, ly - up(dc, XT), ly + dn(dc, XT, "G"), R0), hw = h1 < h2 ? h1 : h2;
        var need = w + gap(S) + pad, want = S * 0.23 > need ? S * 0.23 : need, dx = hw - w / 2.0;
        if (dx > want) { dx = want; }
        var r = dx < need ? -1.0 : dx.toFloat();
        mxPut(key, r);
        return r;
    }
    function drawRsum(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var s = F.rsum;
        if (s == null) { return; }
        var sp = strOf(s["sp"]), t = numOf(s["t"]), d = fltOf(s["d"]), kc = rnd(fltOf(s["kcal"]));
        var v = [kmTxt(d), "", ""] as Array<String>, l = ["KM", "", ""] as Array<String>;
        if (sp.equals("ride")) { v[1] = (t > 0 ? d / t * 3.6 : 0.0).format("%.1f"); l[1] = "KM/H"; v[2] = rnd(fltOf(s["avgPw"])).toString(); l[2] = "AVG W"; }
        else if (sp.equals("run")) { v[1] = Fields.pace(t.toFloat(), d); l[1] = "/KM"; v[2] = kc.toString(); l[2] = "KCAL"; }
        else { v[1] = kc.toString(); l[1] = "KCAL"; v[2] = numOf(s["laps"]).toString(); l[2] = "LAPS"; }
        sumBody(dc, S, P, "SAVED", t, v, l, sp.equals("other") ? strOf(s["name"]) : F.homeLabel(sp), "DONE");
    }
    // 1.13.5 (js sumBody): the run / ride summary's layout, also the history's entry: the head (orange), the time, three numbers with labels,
    // the name (orange), the foot. TIME goes first, then the foot, then the time gets smaller, then the name goes
    function sumBody(dc as Dc, S as Number, P as Palette, head as String, t as Number, v as Array<String>, l as Array<String>, nm as String, foot as String) as Void {
        var c = S / 2;
        var sf = byInk(dc, [SM, XT], S * 0.1), sy = S * 0.16 > up(dc, sf) + S * 0.1 ? S * 0.16 : up(dc, sf) + S * 0.1; put(dc, c, sy, sf, head, S, P.acc, false, R0);
        var dy = S * 0.87, bt = dy - up(dc, XT) - gap(S), ct = clock(t);
        for (var lvl = 0; lvl < 4; lvl++) {
            var tl = lvl < 1, dn0 = lvl < 2, nmOn = lvl < 3, tf = topFont(dc, ct, lvl < 2 ? [NME, NMI, ME] : [NMI, ME, SM], (S * 0.8).toNumber(), lvl < 2 ? S * 0.2 : S * 0.12, sy + dn(dc, sf, "S"), S * 0.33);
            var ty = below(dc, sy + dn(dc, sf, "S"), tf, S * 0.33), ly = below(dc, ty + dn(dc, tf, "0"), XT, S * 0.435), lim = dn0 ? bt : S * (0.5 + R0);
            var cy0 = tl ? ly + dn(dc, XT, "T") : ty + dn(dc, tf, "0"), cb = cols(dc, S, P, v, l, cy0, S * 0.52, lim, [ME, SM, XT], false);
            var nf = byInk(dc, [SM, XT], S * 0.1), ny = below(dc, cb, nf, S * 0.76);
            if ((cb < 0 || (nmOn && ny + dn(dc, nf, nm) > lim)) && lvl < 3) { continue; }
            txt(dc, c, ty, tf, ct, P.fg);
            if (tl) { put(dc, c, ly, XT, "TIME", S, P.lbl, false, R0); }
            cols(dc, S, P, v, l, cy0, S * 0.52, lim, [ME, SM, XT], true);
            if (!nmOn) { return; }
            put(dc, c, ny, nf, nm, (S * 0.6).toNumber(), P.acc, true, R0);
            if (dn0) { put(dc, c, dy, XT, foot, S, P.lbl, false, R0); }
            return;
        }
    }
    /* ---- 1.13.5 (js drawHist, drawHdet): the history (Flow.histAdd): the list (the sport, the day, time and distance / key number of
     *      the row in the centre) and one entry in the summary's layout (its day and time on top, SENT / SAVED at the foot) ---- */
    function drawHist(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var n = F.hist.size();
        list(dc, F, S, P, F.listItems(), "HISTORY", "HISTORY", false, n > 0 ? subOf(dc, F, S, F.sel < n ? F.sel : n - 1, 0) : null, null, []);
    }
    function drawHdet(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var h = F.hist, n = h.size();
        if (n == 0) { return; }
        var e = h[F.hi < n ? F.hi : n - 1] as Array, k = strOf(e[H_K]), hv = numOf(e[H_HR]), hr = hv > 0 ? hv.toString() : "--";
        var v = [hr, "", ""] as Array<String>, l = ["AVG HR", "", ""] as Array<String>;
        var t = numOf(e[H_T]), d = numOf(e[H_D]).toFloat(), pw = numOf(e[H_PW]), np = numOf(e[H_NP]), hx = numOf(e[H_HX]);
        if (k.equals("run")) { v[0] = kmTxt(d); l[0] = "KM"; v[1] = Fields.pace(t.toFloat(), d); l[1] = "/KM"; v[2] = hr; l[2] = "AVG HR"; }
        else if (k.equals("ride")) { v[0] = kmTxt(d); l[0] = "KM"; v[1] = pw.toString(); l[1] = "AVG W"; v[2] = hr; l[2] = "AVG HR"; }
        else if (k.equals("trainer") && d > 0.0) { v[0] = kmTxt(d); l[0] = "KM"; v[1] = pw.toString(); l[1] = "AVG W"; v[2] = hr; l[2] = "AVG HR"; } // 1.15.0: a route ride
        else if (k.equals("trainer")) { v[0] = pw.toString(); l[0] = "AVG W"; v[1] = np > 0 ? np.toString() : "--"; l[1] = "NP"; v[2] = hr; l[2] = "AVG HR"; }
        else if (k.equals("kraft")) { v[0] = numOf(e[H_SETS]).toString(); l[0] = "SETS"; v[1] = numOf(e[H_LAPS]).toString(); l[1] = "EXERCISES"; v[2] = hr; l[2] = "AVG HR"; }
        else { v[1] = hx > 0 ? hx.toString() : "--"; l[1] = "MAX HR"; v[2] = numOf(e[H_KC]).toString(); l[2] = "KCAL"; }
        var wn = strOf(e[H_N]), nm = k.equals("trainer") && wn.length() > 0 ? wn : F.histLab(e);
        sumBody(dc, S, P, F.histWhen(numOf(e[H_LT])), t, v, l, nm, numOf(e[H_UP]) == 1 ? "SENT" : "SAVED");
    }
    /* ---- 23.11.: the indoor trainer ---- */
    // the trainers nearby (FTMS first) while searching, else the state of the one chosen with START to ride
    function drawTScan(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var L = F.link, v = L.shown(), c = S / 2, G = gap(S);
        if (v == TL_SCAN || v == TL_OFF) {
            var n = L.list.size();
            if (n > 0) {
                list(dc, F, S, P, F.listItems(), "INDOOR TRAINER", "TRAINER", false, subOf(dc, F, S, F.sel, 0), SEARCHING, []);
                return;
            }
            var tt = alt(dc, "INDOOR TRAINER", "TRAINER", XT, roomC(dc, c, S * 0.12, XT, "I", R0)); put(dc, c, S * 0.12, XT, tt, S, P.dim, false, R0);
            dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillCircle(c, S * 0.3, S * 0.07); icon(dc, "trainer", c, S * 0.3, S * 0.085, P.ink);
            var f = byInk(dc, [ME, SM, XT], S * 0.12), y = below(dc, S * 0.37, f, S * 0.45); put(dc, c, y, f, "Searching", S, P.fg, false, R0);
            var y1 = below(dc, y + dn(dc, f, "g"), XT, S * 0.56); put(dc, c, y1, XT, "Pedal a few turns", S, P.lbl, false, R0);
            var y2 = below(dc, y1 + dn(dc, XT, "P"), XT, S * 0.62), m = roomC(dc, c, y2, XT, "k", R0);
            put(dc, c, y2, XT, alt(dc, "to wake the trainer", "to wake it up", XT, m), S, P.lbl, false, R0);
            if (F.tSkipOn()) { skipPill(dc, S, P, "SKIP"); } // 1.12.: START = a ride without a trainer (1.15.0: not on a route)
            return;
        }
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillCircle(c, S * 0.24, S * 0.1); icon(dc, "trainer", c, S * 0.24, S * 0.12, P.ink);
        var a = "", col = P.fg, b = "", d = "";
        if (v == TL_CONN) { a = "Connecting"; b = "Taking control"; }
        else if (v == TL_READY) { a = "Connected"; col = P.good; b = F.tw == T_ROUTE ? (L.ctl ? "Gradient ready" : "Power only, no gradient|Power only") : (L.ctl ? "ERG ready" : "Power only, no ERG|Power only"); }
        // 27.11.: the choice made while connecting (S_TPICK), START rides it; 1.12.: today's workout (twd)
        var tw = F.tw, rp = F.prof, nm = tw != -1 && (v == TL_CONN || v == TL_READY);
        if (nm) { var rl = F.rideList(); d = tw > 0 && tw <= rl.size() ? strOf(rl[tw - 1]["n"]) : (tw == T_ROUTE && rp != null ? rp.name : FREE_RIDE); }
        else if (v == TL_REFUSED) { a = "Refuses control"; col = P.bad; b = "Another app controls it.|Another app has it.|App in use"; d = "Close it, or ride without ERG|Or ride without ERG|Or ride, no ERG"; }
        else if (v == TL_LOST) { a = "Lost, reconnecting|Lost"; col = P.bad; b = "Keeps trying"; }
        var start = v == TL_READY || v == TL_REFUSED, py = S * 0.81, ph = S * 0.13, bt = 0.0;
        if (start) { startHint(dc, S, P); pill(dc, c, py, S * 0.42, ph, P.acc); put(dc, c, py, inPill(dc, "START", [SM, XT], S * 0.38, ph), "START", S, P.ink, false, R0); bt = py - ph / 2.0 - G; }
        else { var by = S * 0.82; put(dc, c, by, XT, "BACK: the list", S, P.lbl, false, R0); bt = by - up(dc, XT) - G; }
        var ln = F.nickOf(L.name); // 1.15.1
        var nf = byInk(dc, [SM, XT], S * 0.1), ny = below(dc, S * 0.34, nf, S * 0.4); put(dc, c, ny, nf, ln, (S * 0.74).toNumber(), P.fg, true, R0);
        var a0 = first(a), af = topFont(dc, a0, [ME, SM, XT], (S * 0.8).toNumber(), S * 0.13, ny + dn(dc, nf, ln), S * 0.52), ay = below(dc, ny + dn(dc, nf, ln), af, S * 0.52);
        put(dc, c, ay, af, a, (S * 0.8).toNumber(), col, false, R0);
        var yb = ay + dn(dc, af, a0), lines = [b, d] as Array<String>;
        for (var i = 0; i < 2; i++) {
            if (lines[i].length() == 0) { continue; }
            var y = below(dc, yb, XT, S * (i == 0 ? 0.61 : 0.675)), m = roomC(dc, c, y, XT, "g", R0), t = pick(dc, lines[i], XT, m < (S * 0.74).toNumber() ? m : (S * 0.74).toNumber(), false);
            if (y + dn(dc, XT, t) > bt) { break; }
            put(dc, c, y, XT, t, (S * 0.74).toNumber(), i == 0 ? P.fg : (nm ? P.acc : P.lbl), i == 1 && nm, R0); yb = y + dn(dc, XT, t);
        }
    }
    // 27.11.2: the heart rate step: the heart, Searching (where a strap is paired) or Connected with the value, NEXT (27.11.7: the choice follows) / SKIP
    function drawTHr(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var c = S / 2, on = F.hrOn(now), w = (S * 0.74).toNumber();
        put(dc, c, S * 0.12, XT, "HEART RATE|HR", S, P.dim, false, R0);
        dc.setColor(on ? P.hr : P.faint, Graphics.COLOR_TRANSPARENT); dc.fillCircle(c, S * 0.3, S * 0.09); heart(dc, c, S * 0.3, S * 0.1, on ? P.ink : P.fg);
        var a = on ? "Connected" : "Searching", f = byInk(dc, [ME, SM, XT], S * 0.12), y = below(dc, S * 0.39, f, S * 0.47); put(dc, c, y, f, a, S, on ? P.good : P.fg, false, R0);
        var b = on ? F.hr.toString() + " bpm" : "Strap: watch menu, Sensors|Pair it in Sensors|In Sensors", y1 = below(dc, y + dn(dc, f, "g"), XT, S * 0.58);
        put(dc, c, y1, XT, b, w, on ? P.fg : P.lbl, false, R0);
        if (!on) { var y2 = below(dc, y1 + dn(dc, XT, "g"), XT, S * 0.65); put(dc, c, y2, XT, "or ride without", w, P.lbl, false, R0); }
        var py = S * 0.81, ph = S * 0.13, t = on ? "NEXT" : "SKIP";
        startHint(dc, S, P); pill(dc, c, py, S * 0.42, ph, P.acc); put(dc, c, py, inPill(dc, t, [SM, XT], S * 0.38, ph), t, S, P.ink, false, R0);
    }
    // 27.11.2: two small marks at the very top of the ride: the trainer (green connected, white without control, red lost) and the heart
    // (red while a heart rate comes, grey without)
    function linkMarks(dc as Dc, F as Flow, S as Number, P as Palette, now as Number, y) as Void { // 1.14.0: at y (a workout's first page: inside its rings)
        var v = F.link.shown();
        icon(dc, "trainer", S / 2 - S * 0.04, y, S * 0.045, v == TL_READY ? P.good : (v == TL_REFUSED ? P.fg : P.bad));
        heart(dc, S / 2 + S * 0.04, y, S * 0.036, F.hrOn(now) ? P.hr : P.dim);
    }
    // 28.11. (27.11.3, js drawTRec): the ride's pages (F.tPages: the target page first, then the phone's choice of workout, body, stats),
    // the edge ring, the dots and the trainer / heart marks on every page
    function drawTRec(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var R = F.tr;
        if (R == null) { return; }
        var pg = F.tPages(), n = pg.size(), id = pg[R.pg % n], W = F.wk, wn = id.equals("target") && W != null && W.i < W.dur.size(); // 1.14.0: a workout's first page: trNow
        if (F.cardOn(now)) { trCard(dc, F, S, P); return; } // 1.14.5: a round just started: what comes now, over every page
        if (id.equals("watts")) { trWatts(dc, F, S, P, now, n, R.pg % n); return; } // 1.14.0: the dial (its own dots and marks)
        if (!wn) { trRing(dc, F, S, P, n, id.equals("wk")); }
        pageDots(dc, S, P, n, R.pg % n); linkMarks(dc, F, S, P, now, wn ? S * 0.125 : S * 0.046);
        if (wn) { trNow(dc, F, S, P, now, n); }
        else if (id.equals("wk") && F.wk != null) { trWork(dc, F, S, P, now); }
        else if (id.equals("skip") && F.wk != null) { trSkip(dc, F, S, P); }
        else if (id.equals("body")) { trBody(dc, F, S, P, now); }
        else if (id.equals("stats")) { trStats(dc, S, P, R, F.rr); }
        else if (id.equals("dist")) { trDist(dc, S, P, R); } // 1.15.2
        else if (id.equals("route")) { trRoute(dc, F, S, P, now); } // 1.15.0
        else if (id.equals("prof")) { trProf(dc, F, S, P); }
        else if (id.equals("supp")) { trSupp(dc, F, S, P); }
        else { trTarget(dc, F, S, P, now); }
    }
    // 28.11.: the step kinds' colours, the workout builder's (js/myworkouts.js STEP_TYPES): work = the accent (orange), warm-up yellow,
    // cool-down blue, recovery / rest green (MIP: the 64-colour palette's nearest)
    function kindCol(P as Palette, k as Number) as Number { return k == 1 ? P.acc : (k == 2 ? P.wWarm : (k == 3 ? P.wCool : P.wRec)); }
    // a band on the bezel from p0 to p1 degrees clockwise from 12 o'clock, in pieces of at most 180 degrees (none under 1: an arc from a
    // degree to itself would be a whole circle), the page dots' gap (ga degrees each side of 9 o'clock) left out
    // VERIFY (Dc.drawArc, ARC_CLOCKWISE): degrees counter-clockwise from 3 o'clock, drawn clockwise from degreeStart to degreeEnd (as recRing)
    function arcP(dc as Dc, S as Number, col as Number, p0, p1, ga as Number) as Void { arcR(dc, S, col, p0, p1, ga, S / 2 - (S * 0.01).toNumber(), pw(S * 0.02)); }
    // 1.14.0 (js arcR): arcP at radius r with the pen p (the workout's first page: its bezel ring and the reps' segments)
    function arcR(dc as Dc, S as Number, col as Number, p0, p1, ga as Number, r, p as Number) as Void {
        var c = S / 2;
        dc.setColor(col, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(p);
        var cuts = ga > 0 ? [[p0, p1 < 270 - ga ? p1 : 270 - ga], [p0 > 270 + ga ? p0 : 270 + ga, p1]] as Array<Array> : [[p0, p1]] as Array<Array>;
        for (var j = 0; j < cuts.size(); j++) {
            var a = cuts[j][0].toFloat(), b = cuts[j][1].toFloat();
            while (b - a >= 1) {
                var e = b - a > 180 ? a + 180 : b, d0 = (90 - a + 720).toNumber() % 360, d1 = (90 - e + 720).toNumber() % 360;
                if (d0 != d1) { dc.drawArc(c, c, r, Graphics.ARC_CLOCKWISE, d0, d1); }
                a = e;
            }
        }
        dc.setPenWidth(1);
    }
    // 28.11. (the owner: "a progress bar along the edge that runs down like a timer"): in a workout the time left as a band that ends at 12
    // o'clock and shrinks from its front, in the step kinds' colours (grey while paused) over a faint track: whole = the whole workout (its
    // steps still to come), else the step now. A free ride has nothing to count down: the short recording arc at the top, as on a run.
    function trRing(dc as Dc, F as Flow, S as Number, P as Palette, n as Number, whole as Boolean) as Void {
        var R = F.tr, W = F.wk;
        if (R == null) { return; }
        if (W == null || W.i >= W.dur.size()) { recRing(dc, S, P, R.st == RS_RUN); return; }
        var ga = n > 1 ? (n - 1) * 5 + 6 : 0, run = R.st == RS_RUN;
        arcP(dc, S, P.faint, 0, 360, ga);
        if (!whole) { var d = W.dur[W.i], lf = W.left(R.t); arcP(dc, S, run ? kindCol(P, W.kd[W.i]) : P.dim, 360 - 360.0 * lf / d, 360, ga); return; }
        var k0 = 360.0 / W.tot, s = W.s0 + W.skp, from = (R.t + W.skp) * k0, col = -1; // 1.13.1: the workout's clock = the ride's + the seconds skipped
        for (var k = W.i; k < W.dur.size(); k++) {
            var ck = run ? kindCol(P, W.kd[k]) : P.dim;
            if (ck != col) { if (col >= 0) { arcP(dc, S, col, from, s * k0, ga); } col = ck; from = s * k0 > from ? s * k0 : from; }
            s += W.dur[k];
        }
        if (col >= 0) { arcP(dc, S, col, from, 360, ga); }
    }
    // 1.14.0 (the owner 08.12.: "no buttons, areas"; js wqPoly, trWatts): the watt page is a dial. The round screen is four quarters, the
    // touch areas themselves (FlowDelegate.wattQ: by quadrant, nothing in the centre disc), filled out to the edge, a thin ink cross between
    // them, in four greys (P.wq: the minus side darker, the plus side lighter, the 5 W quarter a little stronger; MIP has two greys between
    // black and white, 0x555555 and 0xAAAAAA, so there the two minus quarters share one and the plus quarters the other, the labels ink on
    // the light one: P.wqt). Each quarter is one filled polygon (an annulus sector: WQ_N points on the outer edge, WQ_N on the disc's edge;
    // Dc.fillPolygon takes up to 64 points, API 1.0.0, https://developer.garmin.com/connect-iq/api-docs/Toybox/Graphics/Dc.html). The label
    // big towards the outer corner; the pressed quarter orange for that second (R.wq / R.wqT). The centre ink disc holds the trainer / heart
    // marks, the watts ridden (largest) and TARGET; the page dots sit on an ink notch at 9 o'clock.
    function wqPoly(S as Number, q as Number, g as Number) as Array {
        var c = S / 2.0, sx = q % 2 == 1 ? 1 : -1, sy = q < 2 ? -1 : 1, ox = sx * g / 2.0, oy = sy * g / 2.0, a0 = [180, 270, 90, 0][q];
        var ro = S / 2.0 + 2, rd = S * WQ_R + g, o = [] as Array, inn = [] as Array;
        for (var k = 0; k < WQ_N; k++) {
            var a = (a0 + k * 90.0 / (WQ_N - 1)) * Math.PI / 180.0, cs = Math.cos(a), sn = Math.sin(a);
            o.add([ri(c + ox + cs * ro), ri(c + oy + sn * ro)]); inn.add([ri(c + ox + cs * rd), ri(c + oy + sn * rd)]);
        }
        for (var j = WQ_N - 1; j >= 0; j--) { o.add(inn[j]); }
        return o;
    }
    function trWatts(dc as Dc, F as Flow, S as Number, P as Palette, now as Number, n as Number, pg as Number) as Void {
        var R = F.tr;
        if (R == null) { return; }
        var c = S / 2, G = gap(S), W = F.wk, g = pw(S * 0.016), lf = byInk(dc, [LA, ME, SM, XT], S * 0.1);
        for (var q = 0; q < 4; q++) {
            var on = R.wq == q && R.wqT == now, x = c + (q % 2 == 1 ? 1 : -1) * S * WQ_L, y = c + (q < 2 ? -1 : 1) * S * WQ_L;
            dc.setColor(on ? P.acc : (P.wq[q] as Number), Graphics.COLOR_TRANSPARENT); dc.fillPolygon(wqPoly(S, q, g));
            txt(dc, x, y, lf, WQ_T[q], on ? P.ink : (P.wqt[q] as Number));
        }
        if (n > 1) { var h = S * ((n - 1) * 0.082 + 0.07); dc.setColor(P.ink, Graphics.COLOR_TRANSPARENT); dc.fillRoundedRectangle(-S * 0.04, c - h / 2, S * 0.1, h, S * 0.03); pageDots(dc, S, P, n, pg); } // the notch for the dots
        linkMarks(dc, F, S, P, now, c - S * 0.19);
        var aj = W != null ? W.adj() : 0, ajt = (aj > 0 ? "+" : "-") + (aj > 0 ? aj : -aj).toString() + " W", tg = R.tgt.toString() + " W";
        var tl = "TARGET " + tg + (aj != 0 ? ", " + ajt + "|TGT " + tg + " " + ajt + "|" + tg + " " + ajt + "|" + tg : "|TGT " + tg + "|" + tg), ty = c + S * 0.12;
        put(dc, c, ty, XT, tl, (S * 0.5).toNumber(), P.lbl, false, WQ_R);
        var top = c - S * 0.19 + S * 0.03 + G, bot = ty - up(dc, XT) - 2 * G, pv = F.link.livePw(now).toString();
        var gf = numIn(dc, [pv], [NTH, NHO, NME, NMI], [(S * 0.44).toNumber()], [c], top, bot, WQ_R - 0.02);
        txt(dc, c, numY(dc, gf, top, bot), gf, pv, P.fg);
    }
    // 1.14.0 (the owner: "the time left in the interval and how many reps / sets are left, at one glance; the watts need not be huge";
    // js trNow): a workout's first page. The bezel: the step now counting down (full at 12 o'clock, it empties clockwise; orange in a work
    // step, grey in the others, grey while paused) over a dark track; inside it one segment per rep of the set now (done paper, now
    // orange, to come dark grey; the rest between sets: the sets; outside repeats: the workout's entries, TWork.count); the counter on
    // top, the time left in the step the biggest number, the watts ridden with "/ target" (orange when more than 5 % off), heart rate
    // left, cadence right, what comes next at the bottom. No buttons (the watt page has them). A free ride keeps trTarget
    // 1.14.5 (js trCard): the round's card, CARD_S s from a step's start over the whole page (Flow.cardOn; any input puts it away and still
    // acts): the step counting down on the bezel (orange in work), the title orange in work, the step's time biggest, its watts, what follows
    function trCard(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var R = F.tr, W = F.wk;
        if (R == null || W == null) { return; }
        var i = W.i, c = S / 2, G = gap(S), q = F.roundCard(W, i), k = q[4] as Number, work = k == RK_WORK || k == RK_LAST, rn = 0.44;
        var bw = pw(S * 0.036), br = S / 2 - bw / 2.0;
        arcR(dc, S, P.faint, 0, 360, 0, br, bw);
        arcR(dc, S, work ? P.acc : P.dim, 360 - 360.0 * W.left(R.t) / W.dur[i], 360, 0, br, bw);
        var t0 = q[0] as String, ty = S * 0.26, tf = fontIn(dc, lastOf(t0), [LA, ME, SM, XT], roomC(dc, c, ty, ME, "W", rn), S * 0.12); // the largest font for the shortest variant (put takes the longest that fits it)
        put(dc, c, ty, tf, t0, (S * 0.76).toNumber(), work ? P.acc : P.fg, false, rn);
        var uy = S * 0.79; put(dc, c, uy, XT, q[3] as String, (S * 0.66).toNumber(), P.lbl, false, rn);
        var w0 = q[2] as String, wf = fontIn(dc, w0, [LA, ME, SM, XT], (S * 0.66).toNumber(), S * 0.11), wy = above(dc, uy - up(dc, XT), wf, "W", S * 0.67);
        put(dc, c, wy, wf, w0, (S * 0.7).toNumber(), P.fg, false, rn);
        var top = ty + dn(dc, tf, "W") + 2 * G, bot = wy - up(dc, wf) - 2 * G, d0 = q[1] as String;
        var nf = numIn(dc, [d0], [NTH, NHO, NME, NMI], [(S * 0.7).toNumber()], [c], top, bot, rn);
        txt(dc, c, numY(dc, nf, top, bot), nf, d0, P.fg);
    }
    // 1.14.5 (js markTxt): a line marked for CARD_S s after the rest (Flow.markOn): its text in ink on an orange band as wide as the text that fits
    function markTxt(dc as Dc, x, y, f, t as String, w, P as Palette, u as Boolean) as Void {
        var S = dc.getWidth(), G = gap(S), m = roomC(dc, x, y, f, t, R0) - (S * 0.06).toNumber(), v = pf(dc, t, f, w < m ? w : m, u), tw = dc.getTextWidthInPixels(v, f) + (S * 0.05).toNumber();
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillRoundedRectangle(x - tw / 2.0, y - up(dc, f) - G, tw, up(dc, f) + dn(dc, f, v) + 2 * G, S * 0.02);
        txt(dc, x, y, f, v, P.ink);
    }
    function trNow(dc as Dc, F as Flow, S as Number, P as Palette, now as Number, n as Number) as Void {
        var R = F.tr, W = F.wk;
        if (R == null || W == null) { return; }
        var L = F.link, c = S / 2, G = gap(S), i = W.i, run = R.st == RS_RUN, ga = n > 1 ? (n - 1) * 5 + 6 : 0, rn = 0.42;
        var bw = pw(S * 0.036), br = S / 2 - bw / 2.0, lf = W.left(R.t);
        arcR(dc, S, P.faint, 0, 360, ga, br, bw);
        arcR(dc, S, run && W.hard[i] ? P.acc : P.dim, 360 - 360.0 * lf / W.dur[i], 360, ga, br, bw);
        var p = W.posOf(i), sw = pw(S * 0.016), sr = br - bw / 2.0 - G - sw / 2.0;
        var m = W.topN, k = W.top[i];
        if (p[0] >= 0) { m = p[1]; k = p[0]; } else if (p[2] >= 0) { m = p[3]; k = p[2]; }
        var sa = 360.0 / m, sg = sa > 6 ? 2.5 : 0;
        for (var j = 0; j < m; j++) { arcR(dc, S, j < k ? P.fg : (j == k ? P.acc : P.faint), j * sa + sg, (j + 1) * sa - sg, ga, sr, sw); }
        // the counter, the time left
        var cy = S * 0.235;
        put(dc, c, cy, XT, W.count(), (S * 0.7).toNumber(), W.hard[i] ? P.acc : P.lbl, false, rn);
        // from the bottom up (a larger font size setting squeezes the time, never the lines under it): what comes next, heart rate and
        // cadence, the watts; the time left in the room above them
        var pv = L.livePw(now), ps = pv.toString(), ts = " / " + R.tgt.toString(), dv = pv - R.tgt, off = run && R.tgt > 0 && (dv < 0 ? -dv : dv) * 20 > R.tgt;
        var wf = fontIn(dc, ps, [ME, SM, XT], (S * 0.4).toNumber(), S * 0.12), ny = S * 0.8, by = above(dc, ny - up(dc, XT), SM, "0", S), wy = above(dc, by - up(dc, SM), wf, "0", S);
        var tl = clock(lf), top = cy + dn(dc, XT, "S") + G, bot = wy - up(dc, wf) - 2 * G;
        var tf = numIn(dc, [tl], [NTH, NHO, NME, NMI], [(S * 0.7).toNumber()], [c], top, bot, rn);
        txt(dc, c, numY(dc, tf, top, bot), tf, tl, P.fg);
        // the watts ridden and the target: one line, centred together
        var w1 = dc.getTextWidthInPixels(ps, wf), w2 = dc.getTextWidthInPixels(ts, XT), x0 = c - (w1 + w2) / 2.0;
        txtL(dc, x0, wy, wf, ps, off ? P.acc : P.fg); txtL(dc, x0 + w1, wy + dn(dc, wf, "0") - dn(dc, XT, "0"), XT, ts, P.lbl);
        // heart rate left, cadence right: each centred as a unit (the heart and its number; the number and RPM where it fits)
        var dx = S * 0.15, hs = F.hr > 0 ? F.hr.toString() : "--", cs = L.hasCad(now) ? L.liveCad(now).toString() : "--";
        var wl = S * 0.05 + dc.getTextWidthInPixels(hs, SM), xl = c - dx - wl / 2.0;
        heart(dc, xl + S * 0.018, by, S * 0.03, F.hrOn(now) ? P.hr : P.dim); txtL(dc, xl + S * 0.05, by, SM, hs, P.fg);
        var wc = dc.getTextWidthInPixels(cs, SM), wr = wc + S * 0.01 + dc.getTextWidthInPixels("RPM", XT), lim = c + half(S, by - up(dc, SM), by + dn(dc, SM, "0"), rn);
        if (c + dx + wr / 2.0 <= lim && c + dx - wr / 2.0 >= xl + wl + G) { var xr = c + dx - wr / 2.0; txtL(dc, xr, by, SM, cs, P.fg); txtL(dc, xr + wc + S * 0.01, by + dn(dc, SM, "0") - dn(dc, XT, "0"), XT, "RPM", P.lbl); }
        else { txt(dc, c + dx, by, SM, cs, P.fg); }
        // what comes next
        var nw = i + 1 < W.dur.size();
        var nx = "LAST STEP|LAST";
        if (W.lastRep()) { nx = "LAST REP|LAST"; }
        else if (nw) {
            var d = clock(W.dur[i + 1]), l = W.kd[i + 1] == WK_COOL ? "COOL-DOWN" : (W.lab[i + 1].length() > 0 ? W.lab[i + 1].toUpper() : (W.hard[i + 1] ? "WORK" : "EASY"));
            nx = "NEXT " + d + " " + l + "|" + d + " " + l + "|NEXT " + d + "|" + d;
        }
        put(dc, c, ny, XT, nx, (S * 0.7).toNumber(), P.lbl, false, rn);
    }
    // the target page, the overview (the owner: "one sheet with everything"): the time left in the step (a free ride: the ride's time) with
    // the ring, the step's label (a ramp: "WARM-UP 100 TO 180 W"), the target big (1.14.0: no - / + here, the watt page has them), the
    // offset under it (only when there is one), the trainer's power, cadence and heart rate, the next step (a free ride: the average).
    // gT0 .. gT1: the target's zone (no taps since 1.14.0)
    function trTarget(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var R = F.tr;
        if (R == null) { return; }
        var L = F.link, v = L.shown(), c = S / 2, G = gap(S), W = F.wk; // 1.13.3: never paused here (START opens the pause list)
        // 27.11.: in a workout the time left in the step (orange in a hard one), its label / counter, the offset, the next step and the time left
        var ct = clock(W != null ? W.left(R.t) : R.t), tf = fontIn(dc, ct, [NMI, ME, SM, XT], (S * 0.5).toNumber(), S * 0.1), ty = S * 0.13 > up(dc, tf) + S * 0.075 ? S * 0.13 : up(dc, tf) + S * 0.075;
        put(dc, c, ty, tf, ct, S, W != null && W.isHard() ? P.acc : P.fg, false, R0);
        var warn = v == TL_LOST ? "LOST, RECONNECTING|LOST" : (v == TL_REFUSED ? "NO CONTROL, OTHER APP|NO CONTROL" : (v == TL_OFF ? "NO TRAINER, NO ERG|NO TRAINER" : (!L.ctl ? "POWER ONLY, NO ERG|NO ERG" : "")));
        var done = W == null && F.wkDone > now, lab = done ? "WORKOUT DONE" : "TARGET W";
        if (W != null) { lab = W.shown(); }
        var wc = warn.length() == 0 ? (done ? P.good : (W != null ? P.fg : P.lbl)) : P.bad;
        var ly = below(dc, ty + dn(dc, tf, "0"), XT, S * 0.205), lp = warn.length() > 0 ? warn : lab, lm = roomC(dc, c, ly, XT, "W", R0);
        put(dc, c, ly, XT, warn.length() == 0 && W != null ? lp : alt(dc, first(lp), pick(dc, lp, XT, 0, false), XT, lm), S, wc, warn.length() == 0 && W != null, R0);
        // the bottom: AVG (a workout: the time left, the next step above it), the three numbers with labels, the separator
        var by = S * 0.85, bt = 0.0;
        if (W != null) {
            var tl = clock(W.totLeft(R.t)), nw = W.nextW(), nx = "LAST STEP";
            if (nw >= 0) { var nd = clock(W.dur[W.i + 1]), ns = nw.toString() + " W"; nx = "NEXT " + ns + ", " + nd + "|" + ns + ", " + nd + "|" + ns; }
            // the time left goes where the font size setting leaves no room for two lines
            if (inkH(dc, XT) <= S * 0.08) { put(dc, c, by, XT, tl + " LEFT|" + tl, S, P.lbl, false, R0); var ny = above(dc, by - up(dc, XT), XT, "g", S); put(dc, c, ny, XT, nx, S, P.fg, false, R0); bt = ny - up(dc, XT) - G; }
            else { put(dc, c, by, XT, nx, S, P.fg, false, R0); bt = by - up(dc, XT) - G; }
        }
        else { var ap = "AVG " + R.avgPw().toString(); put(dc, c, by, XT, ap + " W, " + rnd(R.kj).toString() + " kJ|" + ap + " W|" + ap, S, P.lbl, false, R0); bt = by - up(dc, XT) - G; }
        // the three numbers: the largest font whose row and labels fit 0.2 S and the circle (WATTS is W where it does not); 28.11.: no
        // cadence from the trainer = "--" (a 0 would say "not pedalling")
        var vals = [L.livePw(now).toString(), L.hasCad(now) ? L.liveCad(now).toString() : "--", F.hr > 0 ? F.hr.toString() : "--"] as Array<String>, vfs = [NMI, ME, SM, XT], vl = above(dc, bt, XT, "G", S * 0.735);
        var labs = ["WATTS", "RPM", "BPM"] as Array<String>, vf = XT, vy = 0.0, dx = -1.0, hOn = true;
        for (var pass = 0; pass < 3 && dx < 0; pass++) {
            if (pass == 1) { labs = ["W", "RPM", "BPM"] as Array<String>; }
            if (pass == 2) { hOn = false; }
            for (var i = 0; i < vfs.size(); i++) {
                vf = vfs[i]; vy = above(dc, vl - up(dc, XT), vf, "0", S * 0.655);
                dx = inkH(dc, vf) + G + inkH(dc, XT) <= S * 0.2 || i == vfs.size() - 1 ? colDx(dc, S, vals, labs, vf, vy, vl, hOn ? S * 0.05 : 0) : -1.0;
                if (dx >= 0) { break; }
            }
        }
        if (dx < 0) { dx = S * 0.18; }
        var sep = vy - up(dc, vf) - G - 1;
        for (var i = 0; i < 3; i++) {
            var x = c + (i - 1) * dx;
            txt(dc, x, vy, vf, vals[i], P.fg);
            if (i == 2 && hOn) { heart(dc, x - twC(dc, "BPM", XT) / 2.0 - S * 0.02, vl, S * 0.03, P.hr); }
            txt(dc, x + (i == 2 && hOn ? S * 0.015 : 0), vl, XT, labs[i], P.lbl);
        }
        dc.setColor(P.line, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.006 > 2 ? S * 0.006 : 2)); dc.drawLine(S * 0.12, sep, S * 0.88, sep); dc.setPenWidth(1);
        // the target between the label and the separator, the offset under it when there is one
        // 28.11.: a ramp says so under the target, plain: "WARM-UP" above it, "100 TO 180 W" (with the offset in it) under it, the offset after it
        var aj = W != null ? W.adj() : 0, t = R.tgt.toString(), top = ly + dn(dc, XT, "W") + G, sf = XT;
        var rp = W != null ? W.ramp() : null, ajt = (aj > 0 ? "+" : "-") + (aj > 0 ? aj : -aj).toString() + " W", ut = aj != 0 ? ajt : "";
        if (rp != null) { var ra = rp[0].toString() + " TO " + rp[1].toString() + " W"; ut = aj != 0 ? ra + ", " + ajt + "|" + ra : ra; }
        var room = sep - G - top - (ut.length() == 0 ? 0 : inkH(dc, sf) + G), gf = numIn(dc, [t], [NTH, NHO, NME, NMI], [(S * 0.44).toNumber()], [c], top, top + room, R0), gy = numY(dc, gf, top, top + room);
        txt(dc, c, gy, gf, t, P.acc); $.gT0 = top / S; $.gT1 = sep / S; // 1.14.0: no - / + here any more (the watt page)
        if (ut.length() > 0) {
            put(dc, c, below(dc, gy + dn(dc, gf, "0"), sf, 0), sf, ut, (S * 0.8).toNumber(), P.fg, false, R0); // clear of the page dots
        }
    }
    // 28.11.: the workout page (where am I, what comes next, how long is left): the repeat's counter (else the step's label), the target and
    // the time left in the step, the workout as blocks under a magnifying glass (the step now wide in the middle with its progress and a
    // marker, four steps each side narrower towards the edges; height = target watts, ramps as slopes, the step kinds' colours, done ones
    // grey), NEXT with its watts and length, the time left of the whole workout (the ring: the whole workout)
    function trWork(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var R = F.tr, W = F.wk;
        if (R == null || W == null) { return; }
        var c = S / 2, G = gap(S), i = W.i, n = W.dur.size(), run = R.st == RS_RUN;
        if (i >= n) { return; }
        var ly = S * 0.15 > up(dc, XT) + S * 0.1 ? S * 0.15 : up(dc, XT) + S * 0.1, cn = W.cnt[i], k = cn.find(","), lm = roomC(dc, c, ly, XT, cn, R0);
        // the counter "5/13, SET 2/3", where it does not fit "5/13"; outside repeats the step's label
        var lab = cn;
        if (cn.length() == 0) { lab = W.shown(); }
        else if (k != null && k > 0 && dc.getTextWidthInPixels(cn, XT) > (lm < (S * 0.62).toNumber() ? lm : (S * 0.62).toNumber())) { lab = cn.substring(0, k) as String; }
        put(dc, c, ly, XT, lab, (S * 0.62).toNumber(), W.hard[i] ? P.acc : P.lbl, true, R0);
        // the target and the time left in the step: one line, one font
        var tw = R.tgt.toString() + " W", tl = clock(W.left(R.t)), sp = S * 0.06, fs = [ME, SM, XT], f2 = XT, y2 = 0.0;
        for (var j = 0; j < fs.size(); j++) {
            f2 = fs[j]; y2 = below(dc, ly + dn(dc, XT, lab), f2, 0);
            if (dc.getTextWidthInPixels(tw, f2) + sp + dc.getTextWidthInPixels(tl, f2) <= roomC(dc, c, y2, f2, tw + tl, R0) && inkH(dc, f2) <= S * 0.12) { break; }
        }
        var w1 = dc.getTextWidthInPixels(tw, f2), x0 = c - (w1 + sp + dc.getTextWidthInPixels(tl, f2)) / 2.0;
        txtL(dc, x0, y2, f2, tw, run ? P.acc : P.dim); txtL(dc, x0 + w1 + sp, y2, f2, tl, P.fg);
        // the bottom: the time left of the workout (where two lines fit), NEXT above it
        var by = S * 0.84, nw = W.nextW(), nx = "LAST STEP", tot = clock(W.totLeft(R.t)), ny = by;
        if (nw >= 0) { var nd = clock(W.dur[i + 1]), ns = nw.toString() + " W"; nx = "NEXT " + ns + ", " + nd + "|" + ns + ", " + nd + "|" + ns; }
        if (inkH(dc, XT) <= S * 0.08) { put(dc, c, by, XT, tot + " LEFT|" + tot, S, P.lbl, false, R0); ny = above(dc, by - up(dc, XT), XT, "g", S); }
        put(dc, c, ny, XT, nx, S, P.fg, false, R0);
        // the magnifying glass between them
        var top = y2 + dn(dc, f2, "0") + 3 * G, bot = ny - up(dc, XT) - 2 * G;
        if (bot - top < S * 0.06) { return; }
        var hw = half(S, top, bot, 0.44), mw = 2 * hw * 0.32, sw = (2 * hw - mw) / 2.0, g = pw(S * 0.008), fr = [0.36, 0.27, 0.21, 0.16] as Array<Float>;
        var mx = 1;
        for (var q = i - 4; q <= i + 4; q++) { if (q < 0 || q >= n) { continue; } var a = W.plat(q, 0), b = W.plat(q, W.dur[q]); if (a > mx) { mx = a; } if (b > mx) { mx = b; } }
        for (var d = -4; d <= 4; d++) {
            var q = i + d, ad = d < 0 ? -d : d;
            if (q < 0 || q >= n) { continue; }
            var xa = c - mw / 2.0, xb = c + mw / 2.0;
            if (d != 0) { var o = mw / 2.0; for (var j = 1; j < ad; j++) { o += sw * fr[j - 1]; } var wd = sw * fr[ad - 1]; xa = d < 0 ? c - o - wd : c + o; xb = xa + wd; }
            xa += g / 2.0; xb -= g / 2.0;
            var ha = trH(top, bot, W.plat(q, 0), mx), hb = trH(top, bot, W.plat(q, W.dur[q]), mx), col = kindCol(P, W.kd[q]);
            if (d != 0) { dc.setColor(d < 0 ? P.faint : col, Graphics.COLOR_TRANSPARENT); dc.fillPolygon([[xa, bot], [xa, bot - ha], [xb, bot - hb], [xb, bot]]); continue; }
            var into = R.t - W.s0, f = into <= 0 ? 0.0 : (into >= W.dur[q] ? 1.0 : into * 1.0 / W.dur[q]), xs = xa + (xb - xa) * f, hs = trH(top, bot, W.plat(q, into), mx);
            if (xs - xa >= 1) { dc.setColor(P.faint, Graphics.COLOR_TRANSPARENT); dc.fillPolygon([[xa, bot], [xa, bot - ha], [xs, bot - hs], [xs, bot]]); }
            if (xb - xs >= 1) { dc.setColor(run ? col : P.dim, Graphics.COLOR_TRANSPARENT); dc.fillPolygon([[xs, bot], [xs, bot - hs], [xb, bot - hb], [xb, bot]]); }
            dc.setColor(P.fg, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.008)); dc.drawLine(xs, top, xs, bot); dc.setPenWidth(1);
            tri(dc, xs, top, S * 0.018, false, P.fg);
        }
    }
    // 1.13.1 (the owner: "a screen where I can skip a lap by tapping, when I am warmed up already, not on a button"): SKIP STEP, the step
    // now (its name, the time left in it), the orange SKIP pill (touch only: FlowDelegate.onTap -> E_ITEM 3, gK0 .. gK1), under it the next
    // step with its watts; on the last step no pill, "Last step"
    function trSkip(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var R = F.tr, W = F.wk;
        if (R == null || W == null) { return; }
        var c = S / 2, G = gap(S), i = W.i, n = W.dur.size();
        if (i >= n) { return; }
        var ty = S * 0.15 > up(dc, XT) + S * 0.1 ? S * 0.15 : up(dc, XT) + S * 0.1;
        put(dc, c, ty, XT, "SKIP STEP|SKIP", S, P.lbl, false, R0);
        // the step now and the time left in it, one line: the name is cut, the time never
        var nm = W.lab[i].length() > 0 ? W.lab[i] : W.shown(), tl = clock(W.left(R.t)), f2 = byInk(dc, [SM, XT], S * 0.1), y2 = below(dc, ty + dn(dc, XT, "S"), f2, 0);
        var sp = S * 0.04, tw = dc.getTextWidthInPixels(tl, f2), rm = roomC(dc, c, y2, f2, "Ag", R0), mx = (S * 0.8).toNumber();
        var nt = fit(dc, nm, f2, (rm < mx ? rm : mx) - tw - sp), w1 = dc.getTextWidthInPixels(nt, f2), x0 = c - (w1 + sp + tw) / 2.0;
        txtL(dc, x0, y2, f2, nt, P.fg); txtL(dc, x0 + w1 + sp, y2, f2, tl, P.fg);
        var cy = S * 0.52;
        if (i + 1 >= n) { var lf = byInk(dc, [ME, SM, XT], S * 0.12); put(dc, c, cy, lf, "Last step", (S * 0.8).toNumber(), P.fg, false, R0); return; }
        // the pill: a big touch target in the middle
        var ph = S * 0.17, pwd = S * 0.56;
        pill(dc, c, cy, pwd, ph, P.acc);
        put(dc, c, cy, inPill(dc, "SKIP", [ME, SM, XT], pwd - S * 0.04, ph), "SKIP", S, P.ink, false, R0);
        $.gK0 = (cy - ph / 2.0) / S; $.gK1 = (cy + ph / 2.0) / S; $.gKw = pwd / 2.0 / S;
        // the next step: its name and watts
        var nl = W.lab[i + 1].length() > 0 ? W.lab[i + 1] : (W.hard[i + 1] ? "Hard" : "Easy"), ws = W.nextW().toString() + " W";
        var ny = below(dc, cy + ph / 2.0, XT, 0) + G, nm2 = roomC(dc, c, ny, XT, "Ng", R0), nw = dc.getTextWidthInPixels("Next: " + ws, XT);
        var nx = fit(dc, nl, XT, (nm2 < mx ? nm2 : mx) - nw - dc.getTextWidthInPixels(", ", XT));
        put(dc, c, ny, XT, "Next: " + nx + ", " + ws + "|" + nx + ", " + ws + "|" + ws, S, P.lbl, false, R0);
    }
    // a block's height for w watts (the highest shown = the whole height top .. bot), at least 2 px
    function trH(top, bot, w as Number, mx as Number) as Float { var h = (bot - top) * w / mx.toFloat(); return h > 2 ? h.toFloat() : 2.0; }
    // 28.11.: the body page (how is my body doing): the ride's time, the heart rate big with the heart, its average and max, then cadence,
    // average power and kJ in a row
    function trBody(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var R = F.tr;
        if (R == null) { return; }
        var L = F.link, c = S / 2, G = gap(S);
        var ct = clock(R.t), tf = fontIn(dc, ct, [NMI, ME, SM, XT], (S * 0.44).toNumber(), S * 0.1), ty = S * 0.15 > up(dc, tf) + S * 0.085 ? S * 0.15 : up(dc, tf) + S * 0.085;
        put(dc, c, ty, tf, ct, S, P.fg, false, R0);
        var ly = below(dc, ty + dn(dc, tf, "0"), XT, 0); put(dc, c, ly, XT, "RIDE TIME|TIME", S, P.lbl, false, R0);
        // the row at the bottom: the largest font whose numbers and labels fit the circle
        var v = [L.hasCad(now) ? L.liveCad(now).toString() : "--", R.avgPw().toString(), rnd(R.kj).toString()] as Array<String>, fs = [ME, SM, XT];
        var l = ["RPM", "AVG W", "KJ"] as Array<String>, vf = XT, vy = 0.0, vl = 0.0, dx = -1.0;
        for (var pass = 0; pass < 2 && dx < 0; pass++) {
            if (pass == 1) { l = ["RPM", "W", "KJ"] as Array<String>; }
            for (var i = 0; i < fs.size() && dx < 0; i++) {
                vf = fs[i]; vy = S * 0.68; vl = below(dc, vy + dn(dc, vf, "0"), XT, 0);
                if (vl + dn(dc, XT, "G") > S * 0.9) { vy = vy - (vl + dn(dc, XT, "G") - S * 0.9); vl = below(dc, vy + dn(dc, vf, "0"), XT, 0); }
                dx = colDx(dc, S, v, l, vf, vy, vl, S * 0.03);
            }
        }
        if (dx < 0) { dx = S * 0.2; }
        for (var j = 0; j < 3; j++) { txt(dc, c + (j - 1) * dx, vy, vf, v[j], P.fg); txt(dc, c + (j - 1) * dx, vl, XT, l[j], P.lbl); }
        // the average and max heart rate above the row, the heart rate big between
        var am = R.hrN > 0 ? rnd(R.hrSum.toFloat() / R.hrN) : 0, at = "AVG " + orDash(am) + ", MAX " + orDash(R.hrMax) + "|" + orDash(am) + " / " + orDash(R.hrMax);
        var ay = above(dc, vy - up(dc, vf) - G, XT, "g", S); put(dc, c, ay, XT, at, S, P.lbl, false, R0);
        var top = ly + dn(dc, XT, "T") + G, bt = ay - up(dc, XT) - G, h = F.hr > 0 ? F.hr.toString() : "--", hx = c + S * 0.04;
        var hf = numIn(dc, [h], [NTH, NHO, NME, NMI], [(S * 0.5).toNumber()], [hx], top, bt, R0), hy = numY(dc, hf, top, bt), hs = S * 0.06;
        txt(dc, hx, hy, hf, h, P.fg);
        heart(dc, hx - dc.getTextWidthInPixels(h, hf) / 2.0 - G - hs * 0.7, hy, hs, F.hr > 0 ? P.hr : P.dim);
    }
    // 1.15.2 (the owner 28.12.: "somewhere the kilometres"; js trDist): the distance page: the ride's time, the kilometres big (on the flat, from
    // the power: Trainer.mc TRide.roll), the speed and the average power below
    function trDist(dc as Dc, S as Number, P as Palette, R as TRide) as Void {
        var c = S / 2, G = gap(S);
        var ct = clock(R.t), tf = fontIn(dc, ct, [NMI, ME, SM, XT], (S * 0.44).toNumber(), S * 0.1), ty = S * 0.15 > up(dc, tf) + S * 0.085 ? S * 0.15 : up(dc, tf) + S * 0.085;
        put(dc, c, ty, tf, ct, S, P.fg, false, R0);
        var ly = below(dc, ty + dn(dc, tf, "0"), XT, 0); put(dc, c, ly, XT, "RIDE TIME|TIME", S, P.lbl, false, R0);
        // the row at the bottom: the largest font whose numbers and labels fit the circle
        var v = [(R.spd * 3.6).format("%.1f"), "", R.avgPw().toString()] as Array<String>, l = ["KM/H", "", "AVG W"] as Array<String>, fs = [ME, SM, XT], vf = XT, vy = 0.0, vl = 0.0, dx = -1.0;
        for (var pass = 0; pass < 2 && dx < 0; pass++) {
            if (pass == 1) { l = ["KM/H", "", "W"] as Array<String>; }
            for (var i = 0; i < fs.size() && dx < 0; i++) {
                vf = fs[i]; vy = S * 0.7; vl = below(dc, vy + dn(dc, vf, "0"), XT, 0);
                if (vl + dn(dc, XT, "G") > S * 0.9) { vy = vy - (vl + dn(dc, XT, "G") - S * 0.9); vl = below(dc, vy + dn(dc, vf, "0"), XT, 0); }
                dx = colDx(dc, S, v, l, vf, vy, vl, S * 0.03);
            }
        }
        if (dx < 0) { dx = S * 0.2; }
        for (var j = 0; j < 3; j += 2) { txt(dc, c + (j - 1) * dx, vy, vf, v[j], P.fg); txt(dc, c + (j - 1) * dx, vl, XT, l[j], P.lbl); }
        // KM above the row, the kilometres big between
        var uy = above(dc, vy - up(dc, vf) - G, XT, "K", S); put(dc, c, uy, XT, "KM", S, P.lbl, false, R0);
        var top = ly + dn(dc, XT, "T") + G, bt = uy - up(dc, XT) - G, h = Fields.km(R.dst), hf = numIn(dc, [h], [NTH, NHO, NME, NMI], [(S * 0.8).toNumber()], [c], top, bt, R0);
        txt(dc, c, numY(dc, hf, top, bt), hf, h, P.fg);
    }
    /* ---- 1.15.0: the route ride's pages (RouteRide.mc, F.rr) ---- */
    function rkTxt(m as Float) as String { return (m / 1000.0).format("%.1f"); }
    // a number with its sign and unit beside it (the number fonts have no + and no %): the sign left, the unit right, the number centred on c
    function trGrade(dc as Dc, S as Number, P as Palette, g as Float, top, bot) as Void {
        var c = S / 2, G = gap(S), k = rnd(g * 10.0), a = k < 0 ? -k : k, t = (a / 10).toString() + "." + (a % 10).toString(), f = numIn(dc, [t], [NTH, NHO, NME, NMI], [(S * 0.46).toNumber()], [c], top, bot, R0), y = numY(dc, f, top, bot);
        var w = twC(dc, t, f) / 2.0, sf = byInk(dc, [LA, ME, SM, XT], S * 0.16), sg = k > 0 ? "+" : (k < 0 ? "-" : "");
        txt(dc, c, y, f, t, P.acc);
        if (sg.length() > 0) { txt(dc, c - w - G - twC(dc, sg, sf) / 2.0, y, sf, sg, P.acc); }
        txt(dc, c + w + G + twC(dc, "%", sf) / 2.0, y, sf, "%", P.lbl);
    }
    // what is wrong with the trainer, "" nothing
    function trWarn(L as TLink) as String {
        var v = L.shown();
        return v == TL_LOST ? "LOST, RECONNECTING|LOST" : (v == TL_REFUSED ? "NO CONTROL, OTHER APP|NO CONTROL" : (v == TL_OFF ? "NO TRAINER" : (!L.ctl ? "POWER ONLY, NO GRADIENT|POWER ONLY" : "")));
    }
    // the support now: "AUTO 142 %", "TOUR", "OFF"
    function supTxt(Q as RouteRide) as String { var n = Q.P.modeName(Q.md).toUpper(); return Q.md == RM_AUTO ? n + " " + rnd(Q.f).toString() + " %" : n; }
    // the battery: a bar with the percent beside it, centred on y
    function batBar(dc as Dc, S as Number, P as Palette, y, pc as Number) as Void {
        var c = S / 2, w = S * 0.28, h = pw(S * 0.055), t = pc.toString() + "%", tw = twC(dc, "100%", XT), x0 = c - (w + S * 0.035 + tw) / 2.0, m = pw(S * 0.008), col = pc <= 10 ? P.bad : P.good;
        dc.setColor(P.dim, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(ri(x0), ri(y - h / 2.0), ri(w), h); dc.fillRectangle(ri(x0 + w), ri(y - h / 4.0), pw(S * 0.012), pw(h / 2.0));
        dc.setColor(P.ink, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(ri(x0) + m, ri(y - h / 2.0) + m, ri(w) - 2 * m, h - 2 * m);
        if (pc > 0) { dc.setColor(col, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(ri(x0) + 2 * m, ri(y - h / 2.0) + 2 * m, pw((ri(w) - 4 * m) * pc / 100), h - 4 * m); }
        txtL(dc, x0 + w + S * 0.035, y, XT, t, pc <= 10 ? P.bad : P.fg);
    }
    // the route now: the e-bike's battery and support (a plain bike: the ride's time, the route's name) on top, the road's gradient big, speed
    // and power, what is left (after the finish: what was ridden)
    function trRoute(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var Q = F.rr, R = F.tr;
        if (Q == null || R == null) { return; }
        var c = S / 2, G = gap(S), eb = Q.P.eb != null, wn = trWarn(F.link), y = 0.0, t = "", col = P.lbl;
        if (eb && !Q.done) { y = S * 0.135; batBar(dc, S, P, y, Q.pct()); y += S * 0.03; t = supTxt(Q); col = P.fg; }
        else {
            var ct = clock(R.t), tf = fontIn(dc, ct, [NMI, ME, SM, XT], (S * 0.5).toNumber(), S * 0.1);
            y = S * 0.13 > up(dc, tf) + S * 0.075 ? S * 0.13 : up(dc, tf) + S * 0.075;
            put(dc, c, y, tf, ct, S, P.fg, false, R0); y += dn(dc, tf, "0"); t = Q.done ? "FINISH" : Q.P.name;
            if (Q.done) { col = P.good; }
        }
        if (wn.length() > 0) { t = wn; col = P.bad; }
        var ly = below(dc, y, XT, S * 0.2); put(dc, c, ly, XT, t, (S * 0.76).toNumber(), col, wn.length() == 0 && !eb && !Q.done, R0);
        // speed and power; what is left (after the finish: what was ridden) in one line, its word under it where the font size setting leaves room
        var sep = S * 0.52, v = [(Q.v * 3.6).format("%.1f"), "", F.link.livePw(now).toString()] as Array<String>, l = ["KM/H", "", "WATTS"] as Array<String>, bf = byInk(dc, [SM, XT], S * 0.1);
        var a = rkTxt(Q.done ? Q.x : Q.left()) + " km", b = rnd(Q.done ? Q.up : Q.upLeft()).toString() + " m", wy = S * 0.885, wf = up(dc, XT) + dn(dc, XT, "L") < S * 0.075, by = wf ? above(dc, wy - up(dc, XT), bf, "k", S * 0.8) : S * 0.83;
        if (wf) { put(dc, c, wy, XT, Q.done ? "RIDDEN" : "LEFT", S, P.lbl, false, R0); }
        put(dc, c, by, bf, a + "   " + b + " up|" + a + "  " + b + "|" + a, S, P.fg, false, R0); cols(dc, S, P, v, l, sep, 0, by - up(dc, bf) - G, [ME, SM, XT], true);
        dc.setColor(P.line, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.006 > 2 ? S * 0.006 : 2)); dc.drawLine(S * 0.12, sep, S * 0.88, sep); dc.setPenWidth(1);
        trGrade(dc, S, P, Q.g, ly + dn(dc, XT, "g") + G, sep - G);
    }
    // the whole profile: ridden orange, to come grey, the rider's place in white, the stages' ends as ticks under it; then the kilometres, the
    // climb and the stage. VERIFY on the fenix 8: about 100 rectangles a frame, once a second (the columns themselves are kept: RouteProf.cols)
    function trProf(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var Q = F.rr;
        if (Q == null) { return; }
        var A = Q.P, c = S / 2, top = S * 0.25, bot = S * 0.53, cw = S > 300 ? 3 : 2, hw = S * 0.39, n = (2 * hw / cw).toNumber(), cl = A.cols(n), x0 = (c - n * cw / 2.0).toNumber(), px = Q.done ? n : (Q.x / A.len * n).toNumber();
        var ey = S * 0.165 > up(dc, XT) + S * 0.08 ? S * 0.165 : up(dc, XT) + S * 0.08; put(dc, c, ey, XT, A.name, (S * 0.7).toNumber(), P.lbl, true, R0);
        var sp = A.hi - A.lo;
        if (sp < 400) { sp = 400; } // at least 40 m high: a flat road stays flat
        var base = A.hi - sp - sp * 0.12, k = (bot - top) / (A.hi - base);
        for (var i = 0; i < n; i++) { var h = ri((cl[i] - base) * k); dc.setColor(i < px ? P.acc : P.dim, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(x0 + i * cw, ri(bot) - h, cw, h); }
        dc.setColor(P.fg, Graphics.COLOR_TRANSPARENT);
        if (!Q.done) {
            var x = x0 + px * cw, h1 = ri((cl[px < n ? px : n - 1] - base) * k), e = (S * 0.03).toNumber();
            dc.fillRectangle(x - 1, ri(bot) - h1 - e, 3, h1 + e); tri(dc, x + 0.5, bot - h1 - S * 0.045, S * 0.02, false, P.fg);
        }
        dc.setColor(P.fg, Graphics.COLOR_TRANSPARENT);
        for (var i1 = 0; i1 < A.st.size() - 1; i1++) { dc.fillRectangle(x0 + (A.st[i1].toFloat() / A.len * n).toNumber() * cw - 1, ri(bot) + 2, 3, (S * 0.025).toNumber()); }
        var f = byInk(dc, [SM, XT], S * 0.1), y1 = below(dc, bot + S * 0.025, f, S * 0.61), y2 = below(dc, y1 + dn(dc, f, "k"), f, S * 0.71), y3 = below(dc, y2 + dn(dc, f, "m"), XT, S * 0.81);
        var a = rkTxt(Q.x), b = rnd(Q.up).toString();
        put(dc, c, y1, f, Q.done ? a + " km" : a + " / " + rkTxt(A.len.toFloat()) + " km|" + a + " km", S, P.fg, false, R0);
        put(dc, c, y2, f, Q.done ? b + " m up" : b + " / " + rnd(A.up).toString() + " m up|" + b + " m up", S, P.fg, false, R0);
        if (y3 + dn(dc, XT, "G") < S * 0.95) { put(dc, c, y3, XT, Q.done ? "FINISH" : (A.st.size() > 1 ? "STAGE " + (Q.s + 1).toString() + "/" + A.st.size().toString() : rnd(Q.x / A.len * 100.0).toString() + " %"), S, Q.done ? P.good : P.acc, false, R0); }
    }
    // the e-bike's support: - and + around the mode (the touch areas are the left and the right third, FlowDelegate suppQ), the motor's watts,
    // the battery and what the rest of the route needs with it, and whether it lasts
    function trSupp(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var Q = F.rr;
        if (Q == null) { return; }
        if (Q.P.eb == null) { return; }
        var c = S / 2, G = gap(S), ey = S * 0.15 > up(dc, XT) + S * 0.085 ? S * 0.15 : up(dc, XT) + S * 0.085; put(dc, c, ey, XT, "SUPPORT", S, P.lbl, false, R0);
        var my = S * 0.35, w = S * 0.075, dx = S * 0.3, nm = Q.P.modeName(Q.md).toUpper(), f = fontIn(dc, nm, [LA, ME, SM, XT], (S * 0.4).toNumber(), S * 0.16), off = Q.md == RM_OFF, at = Q.md == RM_AUTO;
        for (var q = 0; q < 2; q++) { // the ends of the row of modes: dark
            var x = c + (q == 0 ? -dx : dx), on = q == 0 ? !off : !at, h = pw(S * 0.016); dc.setColor(on ? P.acc : P.faint, Graphics.COLOR_TRANSPARENT); dc.fillCircle(x, my, w);
            dc.setColor(on ? P.ink : P.dim, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(ri(x - w / 2.0), ri(my) - h / 2, ri(w), h);
            if (q == 1) { dc.fillRectangle(ri(x) - h / 2, ri(my - w / 2.0), h, ri(w)); }
        }
        put(dc, c, my, f, nm, (S * 0.42).toNumber(), P.fg, false, R0);
        var fy = below(dc, my + dn(dc, f, "g"), XT, S * 0.465);
        if (!off) { put(dc, c, fy, XT, rnd(Q.f).toString() + " %", (S * 0.4).toNumber(), P.lbl, false, R0); }
        var e = Q.empty(), ls = Q.done ? "FINISH" : (e < 0.0 ? "LASTS" : (e == 0.0 ? "EMPTY" : "EMPTY IN " + rkTxt(e) + " KM|" + rkTxt(e) + " KM")), by = S * 0.84;
        var v = [rnd(Q.m).toString(), rnd(Q.bat).toString(), Q.done ? "0" : rnd(Q.need(Q.f, Q.x)).toString()] as Array<String>, l = ["MOTOR", "WH LEFT", "NEED"] as Array<String>, sf = byInk(dc, [SM, XT], S * 0.1);
        put(dc, c, by, sf, ls, S, e < 0.0 ? P.good : P.bad, false, R0);
        var yb = fy + dn(dc, XT, "%"), bt = by - up(dc, sf) - G;
        if (cols(dc, S, P, v, l, yb, S * 0.61, bt, [ME, SM, XT], false) >= 0) { cols(dc, S, P, v, l, yb, S * 0.61, bt, [ME, SM, XT], true); }
        else { put(dc, c, (yb + bt) / 2.0, XT, v[1] + " / " + v[2] + " WH|" + v[1] + " WH", S, P.fg, false, R0); }
    }
    // 27.11.: the trainer's choice: a free ride (one target) or a workout (its length under it); while connecting it says so
    // 27.11.6 (js drawTPick): the chooser's step: its title, the sub line (Training / a category: its workouts; a workout: its length)
    function drawTPick(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var t = titleOf(F, 0); // 1.13.1: the sub lines kept with the list (Flow.tSub); 1.14.0: title, sub and foot shared with Nav.mc
        list(dc, F, S, P, F.listItems(), t[0] as String, t[1], false, subOf(dc, F, S, F.sel, 0), null, footOf(F, P, 0, null));
    }
    function orDash(n as Number) as String { return n > 0 ? n.toString() : "--"; }
    // the ride's second page: this target's block (time, avg power), then the whole ride
    function trStats(dc as Dc, S as Number, P as Palette, R as TRide, Q as RouteRide or Null) as Void { // 1.15.0: Q a route ride: this stage's block instead of this target's
        var c = S / 2, G = gap(S), bAvg = R.bN > 0 ? rnd(R.bSum.toFloat() / R.bN) : 0, sm = R.sum();
        var af = byInk(dc, [SM, XT], S * 0.1), ay = S * 0.17 > up(dc, af) + S * 0.09 ? S * 0.17 : up(dc, af) + S * 0.09; put(dc, c, ay, af, Q != null ? (Q.done ? "AFTER THE FINISH|AFTER" : (Q.P.st.size() > 1 ? "STAGE " + (Q.s + 1).toString() : "ROUTE")) : "AT " + R.tgt.toString() + " W", S, P.acc, false, R0);
        var v1 = [R.avgPw().toString(), R.pwMax.toString(), rnd(R.kj).toString()] as Array<String>, v2 = [orDash(numOf(sm["np"])), orDash(numOf(sm["cad"])), orDash(numOf(sm["hr"]))] as Array<String>;
        // the block's time, its average, the separator, two rows of three: the numbers' font shrinks first, then the time, then the average
        // goes, then the second row
        var FS3 = [[ME, SM, XT], [SM, XT], [XT]] as Array<Array>, l1 = ["AVG W", "MAX W", "KJ"] as Array<String>, l2 = ["NP", "RPM", "AVG HR"] as Array<String>, bc = clock(R.t - R.bT0);
        for (var q = 0; q < 12; q++) {
            var lvl = q < 9 ? q / 3 : 2, fs = FS3[q % 3], two = q < 9;
            var tf = fontIn(dc, bc, [NME, NMI, ME, SM], (S * 0.7).toNumber(), lvl == 0 ? S * 0.2 : S * 0.14), ty = below(dc, ay + dn(dc, af, "A"), tf, S * 0.3);
            var ly = below(dc, ty + dn(dc, tf, "0"), XT, S * 0.41), lt = Q != null ? bAvg.toString() + " W avg" : bAvg.toString() + " W avg at this target|" + bAvg.toString() + " W avg";
            var sep = (lvl < 2 ? ly + dn(dc, XT, "g") : ty + dn(dc, tf, "0")) + G + 1;
            var b1 = cols(dc, S, P, v1, l1, sep + 1, S * 0.58, S * (0.5 + R0), fs, false);
            var b2 = b1 < 0 || !two ? -1.0 : cols(dc, S, P, v2, l2, b1, 0, S * 0.9, fs, false);
            if ((two ? b2 : b1) < 0 && q < 11) { continue; }
            txt(dc, c, ty, tf, bc, P.fg);
            if (lvl < 2) { put(dc, c, ly, XT, lt, S, P.lbl, false, R0); }
            dc.setColor(P.line, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.006 > 2 ? S * 0.006 : 2)); dc.drawLine(S * 0.12, sep, S * 0.88, sep); dc.setPenWidth(1);
            var c1 = cols(dc, S, P, v1, l1, sep + 1, S * 0.58, S * (0.5 + R0), fs, true);
            if (c1 > 0 && two) { cols(dc, S, P, v2, l2, c1, 0, S * 0.9, fs, true); }
            return;
        }
    }
    /* ---- 27.11.4: the summary after a trainer ride, one question per page (js drawTSum ... tsPw; Flow.tsPages, F.sel = the page): what
     *      did I do (ov), did I hit the targets, did I fade (iv: a workout), how hard was it for my body (hr), what were my numbers (pw, the
     *      last: DONE). The page dots on the left as on the ride; UP / DOWN page, START / BACK done ---- */
    function drawTSum(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var s = F.tsum;
        if (s == null) { return; }
        var pg = F.tsPages(), n = pg.size(), i = F.sel % n, id = pg[i], last = i == n - 1;
        pageDots(dc, S, P, n, i);
        if (id.equals("rt")) { tsRoute(dc, S, P, s, last); } // 1.15.0
        else if (id.equals("iv")) { tsIv(dc, S, P, s, last); }
        else if (id.equals("hr")) { tsHr(dc, S, P, s, last); }
        else if (id.equals("pw")) { tsPw(dc, S, P, s, last); }
        else { tsOver(dc, S, P, s, last); }
    }
    // a page's title (XTINY, the accent) at the top; its ink bottom
    function tsHead(dc as Dc, S as Number, P as Palette, t as String) as Float {
        var y0 = S * 0.13 > up(dc, XT) + S * 0.09 ? S * 0.13 : up(dc, XT) + S * 0.09, y = downTo(dc, XT, first(t), y0, R0);
        put(dc, S / 2, y, XT, t, S, P.acc, false, R0);
        return y + dn(dc, XT, "G");
    }
    // the last page's DONE at the bottom (a tap on it: done); the ink top left above it
    function tsDone(dc as Dc, S as Number, P as Palette) as Float {
        var y = S * 0.88;
        put(dc, S / 2, y, XT, "DONE", S, P.lbl, false, R0);
        return y - up(dc, XT) - gap(S);
    }
    // a difference as "+2", "-9", "0"
    function sgnTxt(d as Number) as String { return d > 0 ? "+" + d.toString() : d.toString(); }
    // Monkey C only: js Math.round(a / b) for b > 0 (rnd() rounds -2.5 to -3, js to -2)
    function tsDiv(a as Number, b as Number) as Number { var q = 2 * a + b, d = 2 * b; return q >= 0 ? q / d : -((d - 1 - q) / d); }
    // the units ridden (sets, else intervals: uw > 0)
    function tsUnits(s as Dictionary) as Array<Number> {
        var r = [] as Array<Number>, uw = arrOf(s["uw"]);
        for (var u = 0; u < uw.size(); u++) { if (numOf(uw[u]) > 0) { r.add(u); } }
        return r;
    }
    // row j of k over the n units ridden: its first index (k runs as even as whole units allow)
    function tsFrom(n as Number, k as Number, j as Number) as Number { return j * n / k; }
    // the row's label under SET / #: "2", "1-2"
    function tsLab(U as Array<Number>, a as Number, b as Number) as String {
        return (U[a] + 1).toString() + (a == b ? "" : "-" + (U[b] + 1).toString());
    }
    // js tsTab (27.11.5): a Garmin-style table: the header hh (XTINY, grey) and the rows r (four texts each, in font f; cl[j] the colours of
    // row j's texts; digits and capitals only: no descenders); the first column left-aligned, the others right-aligned, each as wide as its
    // widest text, sp between them, the table centred, a row pitch of the ink and two gaps. The ink bottom, -1 where a line does not fit
    // above bot or inside the circle (at most 0.8 S wide: clear of the page dots)
    function tsTab(dc as Dc, S as Number, P as Palette, hh as Array<String>, r as Array<Array<String>>, cl as Array<Array<Number>>, f, sp, top, bot, draw as Boolean) as Float {
        var G = gap(S), rh = up(dc, f) + dn(dc, f, "0") + 2 * G, n = r.size(), w = [0, 0, 0, 0] as Array<Number>;
        for (var q = 0; q < 4; q++) {
            w[q] = dc.getTextWidthInPixels(hh[q], XT);
            for (var j = 0; j < n; j++) { var x = dc.getTextWidthInPixels(r[j][q], f); if (x > w[q]) { w[q] = x; } }
        }
        var tw = w[0] + w[1] + w[2] + w[3] + 3 * sp, x0 = S / 2.0 - tw / 2.0, hy = top + up(dc, XT), y0 = hy + dn(dc, XT, "0") + 2 * G + up(dc, f);
        if (tw > S * 0.8 || tw > roomC(dc, S / 2, hy, XT, "0", R0)) { return -1.0; }
        for (var j1 = 0; j1 < n; j1++) {
            var y = y0 + j1 * rh;
            if (y + dn(dc, f, "0") > bot || tw > roomC(dc, S / 2, y, f, "0", R0)) { return -1.0; }
        }
        if (draw) {
            var xs = [x0, x0 + w[0] + sp + w[1], x0 + w[0] + w[1] + w[2] + 2 * sp, x0 + tw] as Array;
            for (var j2 = -1; j2 < n; j2++) {
                var t = j2 < 0 ? hh : r[j2], ff = j2 < 0 ? XT : f, y2 = j2 < 0 ? hy : y0 + j2 * rh;
                for (var q2 = 0; q2 < 4; q2++) {
                    var xq = q2 == 0 ? xs[0] : xs[q2] - dc.getTextWidthInPixels(t[q2], ff);
                    txtL(dc, xq, y2, ff, t[q2], j2 < 0 ? P.dim : cl[j2][q2]);
                }
            }
        }
        return y0 + (n - 1) * rh + dn(dc, f, "0");
    }
    // js tsLine (27.11.5): one XTINY line of texts t in the colours cl, centred on y: a small space after the first, third ..., a wider one
    // after the second ("136 AVG  169 MAX", "RECOVERY 60 S -56"); false where it does not fit inside the circle
    function tsLine(dc as Dc, S as Number, P as Palette, y, t as Array<String>, cl as Array<Number>, draw as Boolean) as Boolean {
        var sp = S * 0.022, w = 0.0, n = t.size();
        for (var k = 0; k < n; k++) { w += dc.getTextWidthInPixels(t[k], XT) + (k < n - 1 ? (k % 2 == 1 ? 2 * sp : sp) : 0.0); }
        if (w > roomC(dc, S / 2, y, XT, "0", R0)) { return false; }
        if (draw) {
            var x = S / 2.0 - w / 2.0;
            for (var k1 = 0; k1 < n; k1++) { txtL(dc, x, y, XT, t[k1], cl[k1]); x += dc.getTextWidthInPixels(t[k1], XT) + (k1 % 2 == 1 ? 2 * sp : sp); }
        }
        return true;
    }
    // js: tsRoute (1.15.0): a route ride's first page: SAVED, the route, how far, how high, how fast, the stages done (all: green), the
    // e-bike's battery
    function tsRoute(dc as Dc, S as Number, P as Palette, s as Dictionary, last as Boolean) as Void {
        var q = s["rr"] as Dictionary, c = S / 2, sf = byInk(dc, [SM, XT], S * 0.1), sy = S * 0.15 > up(dc, sf) + S * 0.1 ? S * 0.15 : up(dc, sf) + S * 0.1, bot = last ? tsDone(dc, S, P) : S * 0.92; put(dc, c, sy, sf, "SAVED", S, P.acc, false, R0);
        var ny = below(dc, sy + dn(dc, sf, "S"), sf, S * 0.26); put(dc, c, ny, sf, strOf(q["rn"]), (S * 0.8).toNumber(), P.fg, true, R0);
        var sn = numOf(q["sn"]), sN = numOf(q["sN"]), lf = numOf(q["left"]).toString() + "% LEFT";
        var st = sn >= sN ? "FINISH" + (sN > 1 ? ", " + sN.toString() + " STAGES" : "") : sn.toString() + "/" + sN.toString() + " STAGES", eb = q["ebn"] != null ? numOf(q["used"]).toString() + " WH, " + lf + "|" + lf : "";
        var v = [rkTxt(fltOf(q["d"])), numOf(q["up"]).toString(), (fltOf(q["v"]) * 3.6).format("%.1f")] as Array<String>, l = ["KM", "M UP", "KM/H"] as Array<String>, cb = cols(dc, S, P, v, l, ny + dn(dc, sf, "g"), S * 0.42, bot, [NMI, ME, SM, XT], true);
        var y1 = below(dc, cb < 0 ? ny + dn(dc, sf, "g") : cb, XT, S * 0.68), y2 = below(dc, y1 + dn(dc, XT, "G"), XT, S * 0.78);
        if (y1 + dn(dc, XT, "G") <= bot) { put(dc, c, y1, XT, st, S, sn >= sN ? P.good : P.acc, false, R0); }
        if (eb.length() > 0 && y2 + dn(dc, XT, "G") <= bot) { put(dc, c, y2, XT, eb, S, P.fg, false, R0); }
    }
    // 1. what did I do: SAVED, the workout's name (or Free ride), the ride's time big, how much of the workout was done (all: green),
    // average power, 1.15.2: the kilometres (a route ride has them on its own page) and kJ. Where it does not fit: the numbers' font
    // shrinks, then the time's, then the name goes
    function tsOver(dc as Dc, S as Number, P as Palette, s as Dictionary, last as Boolean) as Void {
        var c = S / 2, bot = last ? tsDone(dc, S, P) : S * 0.9, ct = clock(numOf(s["t"])), wt = numOf(s["wt"]), wk = wt > 0, rt = s["rr"], nm = wk ? strOf(s["wn"]) : (rt instanceof Dictionary ? strOf((rt as Dictionary)["rn"]) : "Free ride");
        var sf = byInk(dc, [SM, XT], S * 0.1), sy = S * 0.15 > up(dc, sf) + S * 0.1 ? S * 0.15 : up(dc, sf) + S * 0.1; put(dc, c, sy, sf, rt != null ? "RIDE" : "SAVED", S, P.acc, false, R0);
        var ln = "", lc = P.good, ivN = numOf(s["ivN"]), ivD = numOf(s["ivD"]);
        if (wk && ivN > 0) {
            var a = ivD.toString() + "/" + ivN.toString();
            ln = (s["uS"] == true ? a + " INTERVALS, " + numOf(s["uD"]).toString() + "/" + numOf(s["uN"]).toString() + " SETS|" : "") + a + " INTERVALS|" + a;
            lc = ivD >= ivN ? P.good : P.acc;
        } else if (wk) {
            var p = tsDiv(100 * numOf(s["wd"]), wt);
            ln = p.toString() + "% OF THE WORKOUT|" + p.toString() + "%"; lc = p >= 100 ? P.good : P.acc;
        }
        var m = rt != null ? 0 : numOf(s["d"]), v = [numOf(s["avgPw"]).toString(), m > 0 ? kmTxt(m.toFloat()) : "", numOf(s["kj"]).toString()] as Array<String>, l = ["AVG W", m > 0 ? "KM" : "", "KJ"] as Array<String>;
        var FS3 = [[NME, ME, SM, XT], [ME, SM, XT], [SM, XT]] as Array<Array>;
        for (var q = 0; q < 9; q++) {
            var lvl = q / 3, fs = FS3[q % 3], nmOn = lvl < 2, nf = byInk(dc, [SM, XT], S * 0.1), ny = below(dc, sy + dn(dc, sf, "S"), nf, 0);
            var nb = nmOn ? ny + dn(dc, nf, nm) : sy + dn(dc, sf, "S");
            var tf = topFont(dc, ct, lvl < 1 ? [NME, NMI, ME] : [NMI, ME, SM], (S * 0.8).toNumber(), lvl < 1 ? S * 0.2 : S * 0.13, nb, S * 0.4);
            var ty = below(dc, nb, tf, S * 0.4), yb = ty + dn(dc, tf, "0"), ly = 0.0;
            if (ln.length() > 0) { ly = below(dc, yb, XT, 0); yb = ly + dn(dc, XT, "g"); }
            if (cols(dc, S, P, v, l, yb, S * 0.66, bot, fs, false) < 0 && q < 8) { continue; }
            if (nmOn) { put(dc, c, ny, nf, nm, (S * 0.8).toNumber(), P.fg, true, R0); }
            txt(dc, c, ty, tf, ct, P.fg);
            if (ln.length() > 0) { put(dc, c, ly, XT, ln, (S * 0.8).toNumber(), lc, false, R0); }
            cols(dc, S, P, v, l, yb, S * 0.66, bot, fs, true);
            return;
        }
    }
    // js tsWhat (27.11.5): what the intervals were: "39 x 0:30 @ 370 W", only what they all have in common ("5 x 5:00", "5 INTERVALS @
    // 300 W", "5 INTERVALS"; the target is the one sent)
    function tsWhat(s as Dictionary) as String {
        var n = numOf(s["ivN"]), d = numOf(s["ivS"]), w = numOf(s["ivW"]);
        var a = d > 0 ? n.toString() + " x " + clock(d) : n.toString() + (n == 1 ? " INTERVAL" : " INTERVALS");
        return w > 0 ? a + " @ " + w.toString() + " W|" + a : a;
    }
    // 2. did I hit the targets, did I fade (27.11.5: Garmin's lap table): under the title what the intervals were, then a table, per set
    // (else per interval; more than four: runs of them, "1-2") the average watts without the ramp seconds, the difference to the target
    // (green: at most 5 W under) and the peak heart rate; a set or interval cut short: a grey row. Where it does not fit: narrower columns,
    // the header "W" for "AVG W", the rows' font shrinks, then fewer runs; the table sits a third down the room left where it fits there
    function tsIv(dc as Dc, S as Number, P as Palette, s as Dictionary, last as Boolean) as Void {
        var G = gap(S), top = tsHead(dc, S, P, "INTERVALS"), bot = last ? tsDone(dc, S, P) : S * 0.9, U = tsUnits(s), nu = U.size(), sets = s["uS"] == true;
        var uw = arrOf(s["uw"]), ut = arrOf(s["ut"]), uhp = arrOf(s["uhp"]), udn = arrOf(s["udn"]), ucn = arrOf(s["ucn"]);
        var h0 = sets ? "SET" : "#", what = tsWhat(s), w0 = first(what), FR = [ME, SM, TI, XT] as Array;
        var full = dc.getTextWidthInPixels(w0, TI) <= roomC(dc, S / 2, below(dc, top, TI, 0), TI, w0, R0); // all of it in TINY, else in XTINY where it fits there
        for (var k = nu < 4 ? nu : 4; k >= 0; k--) {
            var r = [] as Array<Array<String>>, cl = [] as Array<Array<Number>>;
            for (var j = 0; j < k; j++) {
                var f = tsFrom(nu, k, j), t = tsFrom(nu, k, j + 1) - 1, w = 0, g = 0, hp = 0, cut = false;
                for (var q = f; q <= t; q++) {
                    var u = U[q], h = numOf(uhp[u]);
                    w += numOf(uw[u]); g += numOf(ut[u]);
                    if (h > hp) { hp = h; }
                    if (u < udn.size() && u < ucn.size() && numOf(udn[u]) < numOf(ucn[u])) { cut = true; }
                }
                w = tsDiv(w, t - f + 1); g = tsDiv(g, t - f + 1);
                r.add([tsLab(U, f, t), w.toString(), sgnTxt(w - g), hp > 0 ? hp.toString() : "--"] as Array<String>);
                cl.add(cut ? [P.dim, P.dim, P.dim, P.dim] as Array<Number> : [P.fg, P.fg, w - g >= -5 ? P.good : P.bad, P.fg] as Array<Number>);
            }
            for (var z = 0; z < 2; z++) {
                var cf = z == (full ? 0 : 1) ? TI : XT, cy = below(dc, top, cf, 0), lo = cy + dn(dc, cf, "0") + 2 * G;
                if (k == 0) { put(dc, S / 2, cy, cf, what, (S * 0.8).toNumber(), P.fg, false, R0); return; }
                for (var st = 0; st < 3; st++) {
                    var hh = [h0, st < 2 ? "AVG W" : "W", "+/-", "HR"] as Array<String>, sp = S * (st == 0 ? 0.06 : 0.035);
                    for (var fi = 0; fi < FR.size(); fi++) {
                        var fr = FR[fi], b = tsTab(dc, S, P, hh, r, cl, fr, sp, lo, bot, false);
                        if (b < 0) { continue; }
                        var mid = lo + (bot - b) / 3.0, tt = tsTab(dc, S, P, hh, r, cl, fr, sp, mid, bot, false) >= 0 ? mid : lo;
                        put(dc, S / 2, cy, cf, what, (S * 0.8).toNumber(), P.fg, false, R0); tsTab(dc, S, P, hh, r, cl, fr, sp, tt, bot, true);
                        return;
                    }
                }
            }
        }
    }
    // 3. how hard was it for my body: average and max heart rate; with the profile's zones the time in each (tsZones), else the heart rate
    // over the ride; one line with the recovery (the average drop in the 60 s after the sets / intervals, where one was measured). No heart
    // rate: one line. Where it does not fit: the numbers' font shrinks, then they go on one line ("136 AVG  169 MAX"), then the recovery
    // line goes, then the zones / the curve
    function tsHr(dc as Dc, S as Number, P as Palette, s as Dictionary, last as Boolean) as Void {
        var c = S / 2, G = gap(S), top = tsHead(dc, S, P, "HEART RATE|HR"), bot = last ? tsDone(dc, S, P) : S * 0.9;
        if (numOf(s["hr"]) <= 0) {
            dc.setColor(P.faint, Graphics.COLOR_TRANSPARENT); dc.fillCircle(c, S * 0.38, S * 0.09); heart(dc, c, S * 0.38, S * 0.1, P.dim);
            var nf = byInk(dc, [SM, XT], S * 0.1), ny0 = below(dc, S * 0.47, nf, S * 0.58); put(dc, c, ny0, nf, "No heart rate|No HR", S, P.fg, false, R0);
            var y1 = below(dc, ny0 + dn(dc, nf, "g"), XT, 0);
            if (y1 + dn(dc, XT, "g") <= bot) { put(dc, c, y1, XT, "recorded", S, P.lbl, false, R0); }
            return;
        }
        var v = [numOf(s["hr"]).toString(), "", numOf(s["maxHr"]).toString()] as Array<String>, l = ["AVG", "", "MAX"] as Array<String>, FN = [NMI, ME, SM, XT] as Array;
        var nv = [numOf(s["hr"]).toString(), "AVG", numOf(s["maxHr"]).toString(), "MAX"] as Array<String>, nc = [P.fg, P.lbl, P.fg, P.lbl] as Array<Number>;
        var zs = s["zs"] instanceof Array ? s["zs"] as Array : null, hs = arrOf(s["hs"]), ur = arrOf(s["urec"]);
        var zt = 0, hn = 0, rs = 0, rn = 0;
        if (zs != null) { for (var k = 0; k < 5; k++) { zt += numOf(zs[k]); } }
        for (var k1 = 0; k1 < hs.size(); k1++) { if (numOf(hs[k1]) > 0) { hn++; } }
        for (var k2 = 0; k2 < ur.size(); k2++) { var x = numOf(ur[k2]); if (x != REC_NONE) { rs += x; rn++; } }
        var rp = up(dc, XT) + dn(dc, XT, "0") + 2 * G, rd = rn > 0 ? tsDiv(rs, rn) : 0, ny = below(dc, top + G, XT, 0);
        var rv = rd > 0 ? "-" + rd.toString() : (rd < 0 ? "+" + (-rd).toString() : "0");
        var rt = [["RECOVERY 60 S", rv] as Array<String>, ["REC 60 S", rv] as Array<String>] as Array<Array<String>>, rcl = [P.lbl, P.fg] as Array<Number>;
        // the tries in order: with the zones / the curve (q < 4), with the recovery line (q % 4 < 2), the numbers on one line (q odd)
        for (var q = 0; q < 8; q++) {
            var ex = q < 4, rc = q % 4 < 2, ln = q % 2 == 1;
            if ((ex && zt <= 0 && hn < 2) || (rc && rn == 0)) { continue; }
            var nb = bot - (rc ? rp : 0.0) - (ex ? (zt > 0 ? 5 * rp - 2 * G : S * 0.1) + 2 * G : 0.0), y0 = ex ? 0.0 : S * 0.27;
            var ly0 = nb - dn(dc, XT, "0") < S * 0.3 ? nb - dn(dc, XT, "0") : S * 0.3, ly = ly0 > ny ? ly0 : ny; // the one line: lower where there is room (wider)
            var cb = -1.0;
            if (ln) { if (ly + dn(dc, XT, "0") <= nb && tsLine(dc, S, P, ly, nv, nc, false)) { cb = ly + dn(dc, XT, "0"); } }
            else { cb = cols(dc, S, P, v, l, top + G, y0, nb, FN, false); }
            if (cb < 0) { continue; }
            var mt = cb + 2 * G, zb = bot - (rc ? rp : 0.0), eb = cb;
            if (ex && zt > 0 && zs != null) { eb = tsZones(dc, S, P, zs, mt, zb, false); if (eb < 0) { continue; } }
            else if (ex) { eb = rc ? (zb < S * 0.76 ? zb : S * 0.76) : (bot < S * 0.82 ? bot : S * 0.82); if (eb - mt < S * 0.1) { continue; } }
            var ry = eb + 2 * G + up(dc, XT), ri = -1;
            if (rc && ry + dn(dc, XT, "0") <= bot) { ri = tsLine(dc, S, P, ry, rt[0], rcl, false) ? 0 : (tsLine(dc, S, P, ry, rt[1], rcl, false) ? 1 : -1); }
            if (rc && ri < 0) { continue; }
            if (ln) { tsLine(dc, S, P, ly, nv, nc, true); } else { cols(dc, S, P, v, l, top + G, y0, nb, FN, true); }
            if (ex && zt > 0 && zs != null) { tsZones(dc, S, P, zs, mt, zb, true); } else if (ex) { tsCurve(dc, S, P, hs, mt, eb); }
            if (rc) { tsLine(dc, S, P, ry, rt[ri], rcl, true); }
            return;
        }
    }
    // js zTime (27.11.5): a zone's time: m:ss, from an hour h:mm
    function zTime(x as Number) as String { return x < 3600 ? clock(x) : (x / 3600).toString() + ":" + ((x % 3600) / 60).format("%02d"); }
    // js tsZones (27.11.5): the time in the five zones as Garmin shows it: a row each, Z5 on top: the label, a bar as long as the time (the
    // longest zone the whole bar; the zone colours grey, blue, green, orange, red), the time right-aligned. The rows share their columns, as
    // wide as the lowest row inside the circle allows; the ink bottom, -1 where they do not fit above bot or a bar would be shorter than 0.2 S
    function tsZones(dc as Dc, S as Number, P as Palette, zs as Array, top, bot, draw as Boolean) as Float {
        var c = S / 2.0, G = gap(S), zp = up(dc, XT) + dn(dc, XT, "0") + 2 * G, y0 = top + up(dc, XT), sp = S * 0.03;
        var cl = [P.dim, P.wCool, P.wRec, P.acc, P.bad] as Array<Number>, tx = [] as Array<String>;
        var hw = S * 0.36, wl = 0, wt = 0, mx = 1;
        for (var k = 0; k < 5; k++) {
            var y = y0 + k * zp, h = half(S, y - up(dc, XT), y + dn(dc, XT, "0"), R0), z = numOf(zs[4 - k]);
            if (h < hw) { hw = h; }
            if (z > mx) { mx = z; }
            tx.add(zTime(z));
            var a = dc.getTextWidthInPixels("Z" + (5 - k).toString(), XT), b = dc.getTextWidthInPixels(tx[k], XT);
            if (a > wl) { wl = a; }
            if (b > wt) { wt = b; }
        }
        var bw = 2 * hw - wl - wt - 2 * sp, yb = y0 + 4 * zp + dn(dc, XT, "0");
        if (yb > bot || bw < S * 0.2) { return -1.0; }
        if (draw) {
            for (var k1 = 0; k1 < 5; k1++) {
                var y1 = y0 + k1 * zp, z1 = numOf(zs[4 - k1]), bl = bw * z1 / mx;
                txtL(dc, c - hw, y1, XT, "Z" + (5 - k1).toString(), P.lbl);
                if (z1 > 0) { dc.setColor(cl[4 - k1], Graphics.COLOR_TRANSPARENT); dc.fillRectangle(c - hw + wl + sp, y1 - up(dc, XT), bl > 2 ? bl : 2, up(dc, XT) + dn(dc, XT, "0")); }
                txtL(dc, c + hw - dc.getTextWidthInPixels(tx[k1], XT), y1, XT, tx[k1], P.fg);
            }
        }
        return yb;
    }
    // the heart rate over the ride (the upload's series, one value per 10 s or more; 0 = none: a gap) between top and bot
    function tsCurve(dc as Dc, S as Number, P as Palette, hs as Array, top, bot) as Void {
        var c = S / 2.0, n = hs.size(), hw = half(S, top, bot, 0.42), mn = 999, mx = 0;
        for (var k = 0; k < n; k++) { var h = numOf(hs[k]); if (h > 0 && h < mn) { mn = h; } if (h > mx) { mx = h; } }
        if (mx <= 0 || n < 2) { return; }
        var lo = mn - 5, H = (bot - top).toFloat(), sc = H / (mx + 5 - lo), dx = 2 * hw / (n - 1);
        dc.setColor(P.hr, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.01));
        for (var k1 = 1; k1 < n; k1++) {
            var a = numOf(hs[k1 - 1]), b = numOf(hs[k1]);
            if (a > 0 && b > 0) { dc.drawLine(c - hw + (k1 - 1) * dx, bot - (a - lo) * sc, c - hw + k1 * dx, bot - (b - lo) * sc); }
        }
        dc.setPenWidth(1);
    }
    // 4. what were my numbers: NP, max power, average cadence; the best 30 s, 1 min, 5 min (those the ride was long enough for); DONE.
    // Where it does not fit: the numbers' font shrinks, then the best row goes
    function tsPw(dc as Dc, S as Number, P as Palette, s as Dictionary, last as Boolean) as Void {
        var c = S / 2, G = gap(S), top = tsHead(dc, S, P, "POWER"), bot = last ? tsDone(dc, S, P) : S * 0.9;
        var b30 = numOf(s["b30"]), b60 = numOf(s["b60"]), b300 = numOf(s["b300"]), two = b30 > 0;
        var v1 = [orDash(numOf(s["np"])), numOf(s["maxPw"]).toString(), orDash(numOf(s["cad"]))] as Array<String>, l1 = ["NP", "MAX W", "RPM"] as Array<String>;
        // the best row: three columns, two the outer ones, one the middle (a ride of 30 s .. 5 min)
        var v2 = (b300 > 0 ? [b30.toString(), b60.toString(), b300.toString()] : (b60 > 0 ? [b30.toString(), "", b60.toString()] : ["", b30.toString(), ""])) as Array<String>;
        var l2 = (b300 > 0 ? ["30 S", "1 MIN", "5 MIN"] : (b60 > 0 ? ["30 S", "", "1 MIN"] : ["", "30 S", ""])) as Array<String>;
        var lo = bot - 2 * G; // the best row not right on DONE
        var FS3 = [[ME, SM, XT], [SM, XT], [XT]] as Array<Array>;
        for (var q = 0; q < 6; q++) {
            var fs = FS3[q % 3], on = two && q < 3, b1 = cols(dc, S, P, v1, l1, top, S * 0.3, bot, fs, false), by = b1 < 0 ? 0.0 : below(dc, b1 + G, XT, S * 0.56);
            var b2 = on && b1 >= 0 ? cols(dc, S, P, v2, l2, by + dn(dc, XT, "B"), 0, lo, fs, false) : 0.0;
            if ((b1 < 0 || b2 < 0) && q < 5) { continue; }
            cols(dc, S, P, v1, l1, top, S * 0.3, bot, fs, true);
            if (on) { put(dc, c, by, XT, "BEST", S, P.acc, false, R0); cols(dc, S, P, v2, l2, by + dn(dc, XT, "B"), 0, lo, fs, true); }
            return;
        }
    }
    function distTxt(m as Float) as String { return m >= 1000.0 ? (m / 1000.0).format("%.1f") + " km" : rnd(m).toString() + " m"; }
    // the segment popup: warning before, live delta against the PR, the result for 5 s (inside the ring)
    function segScreen(dc as Dc, F as Flow, S as Number, P as Palette, g as Dictionary) as Void {
        var c = S / 2, k = strOf(g["k"]), len = fltOf(g["len"]), name = strOf(g["name"]), r = c - (S * 0.03).toNumber(), ri = 0.5 - 0.03 - 0.015 - 0.015, G = gap(S);
        if (k.equals("warn")) {
            dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.03)); dc.drawCircle(c, c, r); dc.setPenWidth(1);
            var a = byInk(dc, [SM, XT], S * 0.1), ay = S * 0.22; put(dc, c, ay, a, "SEGMENT IN", S, P.acc, false, ri);
            var pr = numOf(g["pr"]), t = distTxt(len) + (pr > 0 ? ", PR " + clock(pr) + "|" + distTxt(len) : ""), nf = byInk(dc, [SM, XT], S * 0.1);
            var ty = S * 0.74, ny = above(dc, ty - up(dc, XT), nf, name, S * 0.62);
            put(dc, c, ty, XT, t, (S * 0.7).toNumber(), P.lbl, false, ri); put(dc, c, ny, nf, name, (S * 0.74).toNumber(), P.fg, true, ri);
            var ct = clock(imax(0, numOf(g["eta"]))), top = ay + dn(dc, a, "G") + G, bot = ny - up(dc, nf) - G, f = numIn(dc, [ct], [NHO, NME, NMI, ME], [(S * 0.8).toNumber()], [c], top, bot, ri);
            txt(dc, c, numY(dc, f, top, bot), f, ct, P.fg);
            return;
        }
        if (k.equals("live")) {
            var done = fltOf(g["done"]), delta = numOf(g["delta"]), ahead = delta <= 0, col = ahead ? P.good : P.bad, part = len > 0.0 ? done / len : 0.0;
            if (part > 1.0) { part = 1.0; }
            dc.setPenWidth(pw(S * 0.03)); dc.setColor(P.faint, Graphics.COLOR_TRANSPARENT); dc.drawCircle(c, c, r);
            if (part > 0.0) { dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); if (part >= 0.999) { dc.drawCircle(c, c, r); } else { dc.drawArc(c, c, r, Graphics.ARC_CLOCKWISE, 90, 90 - (part * 360).toNumber()); } }
            dc.setPenWidth(1);
            var ny = S * 0.17 > up(dc, XT) + S * 0.1 ? S * 0.17 : up(dc, XT) + S * 0.1; put(dc, c, ny, XT, name, (S * 0.6).toNumber(), P.fg, true, ri);
            var left = len - done, dl = distTxt(left > 0.0 ? left : 0.0), gt = dl + " to go|" + dl, gy = S * 0.8; put(dc, c, gy, XT, gt, S, P.lbl, false, ri);
            var ref = g.hasKey("ref") ? strOf(g["ref"]) : "PR", top = ny + dn(dc, XT, name) + G; // "PR" | "KOM" | "" (nothing to beat: the time runs)
            var bot = gy - up(dc, XT) - G, big = "", bc = P.fg, l1 = "", l1c = P.lbl, l2 = "", l3 = "";
            if (ref.length() == 0) { big = clock(numOf(g["time"])); l1 = "NO TIME TO BEAT"; }
            else {
                big = clock(ahead ? -delta : delta); bc = col; l1 = (ahead ? "AHEAD OF " : "BEHIND ") + ref; l1c = col;
                var need = fltOf(g["need"]);
                if (need > 0.0) { l2 = "Need " + (F.sp.equals("ride") ? (need * 3.6).format("%.1f") + " km/h" : Fields.pace(1000.0 / need, 1000.0) + " /km"); l3 = "FOR " + ref; }
                else { l2 = ref + " out of reach"; }
            }
            // from the bottom: FOR KOM, Need ..., then the big delta and its line in the rest
            var f2 = byInk(dc, [SM, XT], S * 0.1);
            if (l3.length() > 0) { var y3 = above(dc, bot, XT, l3, S * 0.7); put(dc, c, y3, XT, l3, S, P.lbl, false, ri); bot = y3 - up(dc, XT) - G; }
            if (l2.length() > 0) { var y2 = above(dc, bot, f2, l2, S * 0.63); put(dc, c, y2, f2, l2, (S * 0.76).toNumber(), l3.length() > 0 ? P.fg : P.lbl, false, ri); bot = y2 - up(dc, f2) - G; }
            var y1 = above(dc, bot, XT, l1, S * 0.505); put(dc, c, y1, XT, l1, S, l1c, false, ri); bot = y1 - up(dc, XT) - G;
            // the sign in a text font (the fenix 7's number fonts have digits only)
            var sg = ref.length() == 0 ? "" : (ahead ? "-" : "+"), sw = sg.length() > 0 ? dc.getTextWidthInPixels(sg, LA) + 2 : 0;
            var f = numIn(dc, [big], [NHO, NME, NMI, ME], [(S * 0.8).toNumber() - sw], [c + sw / 2.0], top, bot, ri), bw = dc.getTextWidthInPixels(big, f), by = numY(dc, f, top, bot), bx = c - (bw + sw) / 2.0;
            dc.setColor(bc, Graphics.COLOR_TRANSPARENT);
            if (sw > 0) { dc.drawText(bx, by, LA, sg, VL); }
            dc.drawText(bx + sw, by, f, big, VL);
            return;
        }
        var pr2 = g["pr"] == true, dl2 = numOf(g["delta"]), col2 = pr2 || dl2 <= 0 ? P.good : P.bad, ink = pr2 ? P.ink : P.fg;
        if (pr2) { dc.setColor(col2, Graphics.COLOR_TRANSPARENT); dc.fillCircle(c, c, c); }
        var a2 = byInk(dc, [SM, XT], S * 0.1), ay2 = S * 0.2 > up(dc, a2) + S * 0.1 ? S * 0.2 : up(dc, a2) + S * 0.1; put(dc, c, ay2, a2, pr2 ? "NEW PR" : "SEGMENT DONE", S, pr2 ? ink : P.acc, false, R0);
        var ny2 = below(dc, ay2 + dn(dc, a2, "G"), XT, S * 0.3); put(dc, c, ny2, XT, name, (S * 0.66).toNumber(), ink, true, R0);
        var ref2 = g.hasKey("ref") ? strOf(g["ref"]) : "PR", vt = (dl2 <= 0 ? "-" : "+") + clock(dl2 < 0 ? -dl2 : dl2) + " vs " + ref2;
        var bot2 = S * 0.82;
        if (ref2.length() > 0) { var vf = fontIn(dc, vt, [ME, SM, XT], (S * 0.7).toNumber(), S * 0.12), vy = above(dc, S * 0.82, vf, vt, S * 0.7); put(dc, c, vy, vf, vt, S, pr2 ? ink : col2, false, R0); bot2 = vy - up(dc, vf) - G; }
        var top2 = ny2 + dn(dc, XT, name) + G, ct2 = clock(numOf(g["time"])), f3 = numIn(dc, [ct2], [NHO, NME, NMI, ME], [(S * 0.8).toNumber()], [c], top2, bot2, R0);
        txt(dc, c, numY(dc, f3, top2, bot2), f3, ct2, ink);
    }
    // the route page: next turn on top, the line with the position dot, the distance left at the bottom
    function routePage(dc as Dc, F as Flow, S as Number, P as Palette) as Void {
        var r = F.route, ri = F.routeInfo(), G = gap(S), c = S / 2;
        if (r == null) { return; }
        if (ri == null) { return; }
        var turn = ri["turn"], off = numOf(ri["off"]), tb = S * 0.25;
        if (off > 0) { // off the route (Feed.mc RouteTrack: more than 40 m for 8 s)
            var f = byInk(dc, [SM, XT], S * 0.1), y = S * 0.165 > up(dc, f) + S * 0.1 ? S * 0.165 : up(dc, f) + S * 0.1; put(dc, c, y, f, "OFF ROUTE", S, P.bad, false, R0);
            var y2 = below(dc, y + dn(dc, f, "O"), XT, S * 0.235); put(dc, c, y2, XT, distTxt(off.toFloat()) + " away", S, P.fg, false, R0); tb = y2 + dn(dc, XT, "y");
        } else if (turn instanceof Dictionary) {
            var tn = turn as Dictionary, dir = strOf(tn["dir"]), tin = fltOf(tn["in"]), tt = strOf(tn["txt"]);
            turnArrow(dc, S * 0.28, S * 0.2, S * 0.08, dir.equals("L"), P.acc);
            var d = tin < 1000.0 ? (rnd(tin / 10.0) * 10).toString() + " m" : (tin / 1000.0).format("%.1f") + " km", f = byInk(dc, [ME, SM, XT], S * 0.1), y = S * 0.175 > up(dc, f) + S * 0.1 ? S * 0.175 : up(dc, f) + S * 0.1;
            putL(dc, S * 0.37, y, f, d, (S * 0.42).toNumber(), P.fg, false, R0);
            if (tt.length() == 0) { tt = dir.equals("L") ? "Turn left" : "Turn right"; }
            var y2 = below(dc, y + dn(dc, f, "m"), XT, S * 0.245);
            putL(dc, S * 0.37, y2, XT, tt, (S * 0.45).toNumber(), P.lbl, true, R0); tb = y2 + dn(dc, XT, tt);
        } else { var y = S * 0.2; put(dc, c, y, XT, "FINISH AHEAD", S, P.acc, false, R0); tb = y + dn(dc, XT, "F"); }
        // the bottom: the km left, TO FINISH where there is room
        var kf = byInk(dc, [ME, SM, XT], S * 0.1), km = kmTxt(fltOf(ri["left"])), w = dc.getTextWidthInPixels(km, kf), uw = S * 0.07;
        var fy = S * 0.885, fr = roomC(dc, S / 2, fy, XT, "T", R0), ft = pick(dc, "TO FINISH|TO GO", XT, fr, false);
        var two = fy - up(dc, XT) - G - inkH(dc, kf) > S * 0.7 && dc.getTextWidthInPixels(ft, XT) <= fr, ky = two ? above(dc, fy - up(dc, XT), kf, "0", S * 0.79) : S * 0.82, x = S / 2.0 - (w + uw) / 2.0;
        txtL(dc, x, ky, kf, km, P.fg);
        var base = ky - dc.getFontHeight(kf) / 2.0 + asc(kf); txtL(dc, x + w + S * 0.015, base - asc(XT) + dc.getFontHeight(XT) / 2.0, XT, "km", P.lbl);
        if (two) { put(dc, c, fy, XT, ft, S, P.lbl, false, R0); }
        // the route in the box between: points 0..1 (flat u / v, Feed.mc RouteTrack.face); total length, then the part done in the accent
        var pu = arrOf(r["u"]), pv = arrOf(r["v"]), bx = S * 0.2, bw = S * 0.6, by = tb + G + S * 0.03, bh = ky - up(dc, kf) - G - S * 0.03 - by, n = pu.size();
        if (n < 2 || pv.size() != n || bh < S * 0.1) { return; }
        var tot = 0.0;
        for (var k = 1; k < n; k++) { tot += segLen(pu, pv, k, bw, bh); }
        dc.setColor(P.path, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.014));
        for (var k = 1; k < n; k++) { dc.drawLine(rp(pu, k - 1, bx, bw), rp(pv, k - 1, by, bh), rp(pu, k, bx, bw), rp(pv, k, by, bh)); }
        var to = fltOf(ri["pos"]) * tot, acc = 0.0, ax = rp(pu, 0, bx, bw), ay = rp(pv, 0, by, bh);
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.022));
        for (var k = 1; k < n; k++) {
            var l = segLen(pu, pv, k, bw, bh), x0 = rp(pu, k - 1, bx, bw), y0 = rp(pv, k - 1, by, bh), x1 = rp(pu, k, bx, bw), y1 = rp(pv, k, by, bh);
            if (acc + l >= to) { var q = l > 0.0 ? (to - acc) / l : 0.0; ax = x0 + (x1 - x0) * q; ay = y0 + (y1 - y0) * q; dc.drawLine(x0, y0, ax, ay); break; }
            dc.drawLine(x0, y0, x1, y1); acc += l; ax = x1; ay = y1;
        }
        dc.setPenWidth(1);
        var fx = rp(pu, n - 1, bx, bw), fy2 = rp(pv, n - 1, by, bh);
        dc.setColor(P.fg, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(fx - S * 0.016, fy2 - S * 0.016, S * 0.032, S * 0.032); // the finish
        if (F.navOn) { ax = bx + navU(F) * bw; ay = by + navV(F) * bh; } // the watch's real position (off the route it leaves the line)
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillCircle(ax, ay, S * 0.034);
        dc.setColor(P.fg, Graphics.COLOR_TRANSPARENT); dc.fillCircle(ax, ay, S * 0.019);
    }
    // the watch's own position in the route box (Feed.mc RouteTrack), kept inside the screen
    function navU(F as Flow) as Float { return F.navU < -0.2 ? -0.2 : (F.navU > 1.2 ? 1.2 : F.navU.toFloat()); }
    function navV(F as Flow) as Float { return F.navV < -0.4 ? -0.4 : (F.navV > 1.2 ? 1.2 : F.navV.toFloat()); }
    // point k of the route on one axis (the flat u or v array), in pixels of the box at o with size w
    function rp(a as Array, k as Number, o, w) as Float { return (o + fltOf(a[k]) * w).toFloat(); }
    function segLen(pu as Array, pv as Array, k as Number, bw, bh) as Float {
        var dx = (fltOf(pu[k]) - fltOf(pu[k - 1])) * bw, dy = (fltOf(pv[k]) - fltOf(pv[k - 1])) * bh;
        return Math.sqrt(dx * dx + dy * dy).toFloat();
    }
    // an arrow turning left or right (the curve as two lines)
    function turnArrow(dc as Dc, x, y, s, left as Boolean, col as Number) as Void {
        var k = left ? -1 : 1;
        dc.setColor(col, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(s * 0.3));
        ln(dc, x - k * s * 0.3, y + s * 0.9, x - k * s * 0.3, y - s * 0.1);
        ln(dc, x - k * s * 0.3, y - s * 0.1, x - k * s * 0.05, y - s * 0.4);
        ln(dc, x - k * s * 0.05, y - s * 0.4, x + k * s * 0.2, y - s * 0.4);
        dc.setPenWidth(1);
        dc.fillPolygon([[ri(x + k * s * 0.8), ri(y - s * 0.4)], [ri(x + k * s * 0.2), ri(y - s * 0.95)], [ri(x + k * s * 0.2), ri(y + s * 0.15)]]);
    }

    /* ---- 1.12.: the new screens (js/watchscreens.js, same names and numbers): the TODAY card and screen, the outdoor ride's power meter
     *      step, the big-number pages with the heart rate bar and the elevation profile, the fuel banner ---- */
    // a pill at the bottom with t in it (SKIP / NEXT / START): the one START presses; returns the room's bottom above it
    // 1.13.5 (js pillLab): a pill's word a, or b where a does not fit it (a large font setting)
    function pillLab(dc as Dc, S as Number, a as String, b as String) as String { return dc.getTextWidthInPixels(a, XT) <= S * 0.38 ? a : b; }
    function skipPill(dc as Dc, S as Number, P as Palette, t as String) as Float {
        var c = S / 2, py = S * 0.81, ph = S * 0.13; startHint(dc, S, P);
        pill(dc, c, py, S * 0.42, ph, P.acc); put(dc, c, py, inPill(dc, t, [SM, XT], S * 0.38, ph), t, S, P.ink, false, R0);
        return py - ph / 2 - gap(S);
    }
    // 1.13.5 (js calLines): the line under the calibration's word
    function calLines(L as TLink, pc as Number, P as Palette) as Array {
        if (pc == CAL_ASK_D) { return [["No weight on the pedals|No weight", P.lbl, false]] as Array; }
        if (pc == CAL_RUN) { return [[L.name, P.fg, true]] as Array; }
        if (pc == CAL_OK) { var o = L.calOff; return o != null ? [["Offset " + o.toString(), P.lbl, false]] as Array : [] as Array; }
        if (pc == CAL_NO) { return [["Not supported", P.lbl, false]] as Array; }
        return [[pc == CAL_LOST ? "Connection lost|Lost" : "Try again", P.lbl, false]] as Array;
    }
    // a power meter: a lightning bolt (power)
    function pmIcon(dc as Dc, x, y, s, col as Number) as Void {
        dc.setColor(col, Graphics.COLOR_TRANSPARENT);
        dc.fillPolygon([[ri(x + s * 0.12), ri(y - s * 0.46)], [ri(x - s * 0.26), ri(y + s * 0.06)], [ri(x - s * 0.02), ri(y + s * 0.06)], [ri(x - s * 0.12), ri(y + s * 0.46)], [ri(x + s * 0.26), ri(y - s * 0.06)], [ri(x + s * 0.02), ri(y - s * 0.06)]]);
    }
    // 1.12.: the outdoor ride's power meter step (drawTScan's look): the meters found (wheel list, Skip last), nothing yet: Searching and
    // SKIP; the meter chosen: Connecting (SKIP), Connected with its watts and battery (NEXT); 1.12.1: the watch's own meter (Sensors menu,
    // spwOn): Connected, "Watch sensors", its watts, no battery (NEXT)
    function pscanScr(dc as Dc, F as Flow, S as Number, P as Palette, now as Number) as Void {
        var L = F.pm, sys = F.spwOn(now), v = sys ? TL_READY : L.shown(), c = S / 2, n = L.list.size();
        if ((v == TL_SCAN || v == TL_OFF) && n > 0) {
            list(dc, F, S, P, F.listItems(), "POWER METER", "POWER", false, subOf(dc, F, S, F.sel, now), SEARCHING, []);
            return;
        }
        var tt = alt(dc, "POWER METER", "POWER", XT, roomC(dc, c, S * 0.12, XT, "P", R0)); put(dc, c, S * 0.12, XT, tt, S, P.dim, false, R0);
        // 1.13.5: the calibration (pc: -1 none, CAL_ASK_D the prompt, else L.cal); connected with a control point: the pill NEXT / CALIBRATE (UP / DOWN)
        var pc = !sys && F.pcalShown(now) ? (F.pcal == PC_ASK ? CAL_ASK_D : L.cal) : -1, on = v == TL_READY || pc >= 0, cal = !sys && pc < 0 && v == TL_READY && L.calOn();
        var pl = pc == CAL_RUN ? "" : (pc == CAL_ASK_D ? pillLab(dc, S, "CALIBRATE", "CAL") : (pc == CAL_FAIL || pc == CAL_LOST ? "RETRY" : (pc >= 0 ? "NEXT" : (on ? (cal && F.pcs == 1 ? pillLab(dc, S, "CALIBRATE", "CAL") : "NEXT") : "SKIP"))));
        var bt = pl.length() > 0 ? skipPill(dc, S, P, pl) : S * 0.745 - gap(S);
        if (cal) { scrollArc(dc, S, P, F.pcs, 2); }
        dc.setColor(on ? P.acc : P.faint, Graphics.COLOR_TRANSPARENT); dc.fillCircle(c, S * 0.29, S * 0.08); pmIcon(dc, c, S * 0.29, S * 0.1, on ? P.ink : P.fg);
        var a = pc == CAL_ASK_D ? "Crank down" : (pc == CAL_RUN ? "Calibrating" : (pc == CAL_OK ? "OK" : (pc >= 0 ? "Failed" : (on ? "Connected" : (v == TL_CONN ? "Connecting" : (v == TL_LOST ? "Lost" : "Searching"))))));
        var f = byInk(dc, [ME, SM, XT], S * 0.12), y = below(dc, S * 0.37, f, S * 0.45);
        put(dc, c, y, f, a, S, pc == CAL_OK || (on && pc < 0) ? P.good : P.fg, false, R0);
        var yb = y + dn(dc, f, "g"), lines = [[L.name, P.fg, true]] as Array;
        if (pc >= 0) { lines = calLines(L, pc, P); }
        else if (sys) { lines = [["From the watch's sensors|Watch sensors", P.fg, false], [F.spw.toString() + " W", P.lbl, false]] as Array; }
        else if (on) {
            var p = L.livePw(now).toString() + " W", bs = L.batt.toString() + " %";
            lines = [[L.name, P.fg, true], [p + (L.batt >= 0 ? ", battery " + bs + "|" + p + ", " + bs + "|" + p : ""), P.lbl, false]] as Array;
        }
        else if (v == TL_SCAN || v == TL_OFF) { lines = [["Turn the cranks to wake it|Turn the cranks", P.lbl, false], ["or ride without", P.lbl, false]] as Array; }
        for (var i = 0; i < lines.size(); i++) {
            var ln = lines[i] as Array, s0 = ln[0] as String, u = ln[2] as Boolean;
            var yy = below(dc, yb, XT, 0), m = roomC(dc, c, yy, XT, "g", R0), t = pick(dc, s0, XT, m < (S * 0.74).toNumber() ? m : (S * 0.74).toNumber(), u);
            if (yy + dn(dc, XT, t) > bt) { break; }
            put(dc, c, yy, XT, t, (S * 0.74).toNumber(), ln[1] as Number, u, R0); yb = yy + dn(dc, XT, t);
        }
    }
    // a page drawn by bigPage: more than four fields, or a widget
    function bigOn(ids as Array<String>) as Boolean {
        if (ids.size() > 4) { return true; }
        for (var i = 0; i < ids.size(); i++) { if (Fields.isWidget(ids[i])) { return true; } }
        return false;
    }
    // bigPage's rows: the first field alone (big), a widget alone, the other numbers in pairs (an odd one alone before them)
    function bigRows(ids as Array<String>) as Array<Array<String>> {
        var out = [] as Array<Array<String>>, pend = [] as Array<String>;
        for (var i = 0; i < ids.size(); i++) {
            if (i == 0 || Fields.isWidget(ids[i])) { rowsFlush(out, pend); pend = [] as Array<String>; out.add([ids[i]] as Array<String>); }
            else { pend.add(ids[i]); }
        }
        rowsFlush(out, pend);
        return out;
    }
    function rowsFlush(out as Array<Array<String>>, pend as Array<String>) as Void {
        var k = 0, n = pend.size();
        if (n % 2 == 1) { out.add([pend[0]] as Array<String>); k = 1; }
        while (k + 1 < n) { out.add([pend[k], pend[k + 1]] as Array<String>); k += 2; }
    }
    // the header line of a 5-field page (its first field): "TIME 1:24:10", the clock, "LAP 3" (the lap just finished: "LAP 3 DONE" in an
    // orange pill); returns its ink bottom
    function bigHead(dc as Dc, S as Number, P as Palette, id as String, R as Rec, now as Number) as Float {
        var c = S / 2, v = Fields.text(id, R), lap = id.equals("lapNo"), done = lap && R.done;
        var t = lap ? "LAP " + v + (done ? " DONE|LAP " + v : "") : (id.equals("clock") ? v : shortLab(id) + " " + v + "|" + v), t0 = first(t), t1 = lastV(t);
        var f = XT, y = S * 0.1, tt = t1, fs = [SM, XT], us = [t0, t1] as Array<String>;
        for (var a = 0; a < 2; a++) { // the long form in SMALL, the short one, then XTINY: the first whose line stays above 0.19 S
            var g = fs[a];
            for (var b = 0; b < 2; b++) { f = g; tt = us[b]; y = downTo(dc, g, tt, S * 0.1 > up(dc, g) + S * 0.05 ? S * 0.1 : up(dc, g) + S * 0.05, done ? R0 - 0.04 : R0 - 0.01); if (y + dn(dc, g, tt) <= S * 0.19) { break; } }
            if (y + dn(dc, f, tt) <= S * 0.19) { break; }
        }
        if (done && tt.equals(t0)) { var h = inkH(dc, f) + 6; pill(dc, c, y, dc.getTextWidthInPixels(tt, f) + S * 0.08, h, P.acc); txt(dc, c, y, f, tt, P.ink); return y + h / 2; }
        put(dc, c, y, f, tt, (S * 0.7).toNumber(), lap ? P.acc : P.fg, false, R0);
        return y + dn(dc, f, tt);
    }
    // 1.12. (the owner: big numbers, at most 4-5 values a page): a header line (5 fields), then the rows of bigRows between separators: the
    // first row about half again as high (its number as big as it fits), a widget lower; a cell = its label on top, the value with its unit
    // under it (valIn). The lap page (lapNo) shows the lap just finished for LAP_SECS after a lap (Flow.lapView).
    function bigPage(dc as Dc, F as Flow, S as Number, P as Palette, ids as Array<String>, R as Rec, now as Number) as Void {
        var c = S / 2, G = gap(S), Rv = ids.indexOf("lapNo") >= 0 ? F.lapView(R, now) : R, five = ids.size() > 4;
        var top = five ? bigHead(dc, S, P, ids[0], Rv, now) + G : S * 0.08, bot = S * 0.91, rows = bigRows(five ? ids.slice(1, null) : ids);
        var sw = 0.0, wt = [] as Array<Float>;
        for (var i = 0; i < rows.size(); i++) { var x = (Fields.isWidget(rows[i][0]) ? 0.8 : (i == 0 ? 1.45 : 1)).toFloat(); wt.add(x); sw += x; }
        var y0 = top;
        dc.setColor(P.line, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.006 > 2 ? S * 0.006 : 2));
        for (var i = 0; i < rows.size() - 1; i++) {
            y0 += (bot - top) * wt[i] / sw;
            var q = 0.25 - (y0 / S - 0.5) * (y0 / S - 0.5), hw = Math.sqrt(q > 0 ? q : 0.0) * S - S * 0.05;
            dc.drawLine(c - hw, y0, c + hw, y0);
        }
        dc.setPenWidth(1); y0 = top;
        for (var i = 0; i < rows.size(); i++) {
            var r = rows[i], y1 = y0 + (bot - top) * wt[i] / sw, a = y0 + G, b = y1 - G;
            if (Fields.isWidget(r[0])) { if (r[0].equals("hrBar")) { hrBarW(dc, F, S, P, Rv, a, b); } else { elevW(dc, S, P, Rv, a, b); } }
            else if (r.size() == 1) { var mw = (S * 0.8).toNumber(), q1 = cellPrep(dc, F, S, P, r[0], Rv, c, mw, a, b, i == 0 ? 0.3 : 0.2, null, true); valIn(dc, c, q1[0], q1[1] as String, q1[2] as String, q1[3] as Array, mw, q1[4], b, P, true); }
            else { bigPair(dc, F, S, P, r, Rv, now, a, b); }
            y0 = y1;
        }
    }
    // two numbers side by side (the separator between them) with their labels; where the labels do not fit (font size setting) without
    // them, where the numbers do not either one under the other as "2345 m" lines, the last resort only the first
    function bigPair(dc as Dc, F as Flow, S as Number, P as Palette, r as Array<String>, R as Rec, now as Number, a, b) as Void {
        var c = S / 2, G = gap(S), hw = half(S, a, a + (b - a) * 0.7, R0), w = (hw - 2 * G).toNumber(), sp = F.sp;
        var v = [Fields.text(r[0], R), Fields.text(r[1], R)] as Array<String>, xs = [c - hw / 2, c + hw / 2] as Array<Float>, lb = [] as Array<String>;
        for (var j = 0; j < 2; j++) { lb.add(pickC(dc, Fields.label(r[j]).toUpper() + "|" + shortLab(r[j]), XT, w - (r[j].equals("hr") ? (S * 0.05).toNumber() : 0))); }
        var ly = a + up(dc, XT), lt = ly + dn(dc, XT, "L") + G;
        var side = pairOk(dc, xs[0], v[0], w, b, b - a) && pairOk(dc, xs[1], v[1], w, b, b - a);
        var labs = side && pairLab(dc, xs[0], ly, lb[0], w) && pairLab(dc, xs[1], ly, lb[1], w) && pairOk(dc, xs[0], v[0], w, b, b - lt) && pairOk(dc, xs[1], v[1], w, b, b - lt);
        if (side) {
            dc.setColor(P.line, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.006 > 2 ? S * 0.006 : 2)); dc.drawLine(c, a, c, b); dc.setPenWidth(1);
            // 1.12.1 (the owner: "152 bpm" was much smaller than the distance beside it): both numbers in one size, the smaller of the fonts
            // each number alone would take; its unit small beside it where it fits, else it goes (valIn's second pass; the label says it)
            var fs = [] as Array;
            for (var j = 0; j < 2; j++) {
                var vf = valFonts(0.15, isNum(v[j]));
                vf.addAll([LA, ME, SM, XT]);
                if (labs) { var q0 = cellPrep(dc, F, S, P, r[j], R, xs[j], w, a, b, 0.15, null, false); fs.add(valIn(dc, xs[j], q0[0], q0[1] as String, q0[2] as String, q0[3] as Array, w, q0[4], b, P, false)); }
                else { fs.add(valIn(dc, xs[j], (a + b) / 2, v[j], "", vf, w, a, b, P, false)); }
            }
            var f = fm(dc, fs[0])[3] <= fm(dc, fs[1])[3] ? fs[0] : fs[1], same = isNum(v[0]) == isNum(v[1]); // digits and letters: each its own (number fonts)
            for (var j = 0; j < 2; j++) {
                if (labs) { var q2 = cellPrep(dc, F, S, P, r[j], R, xs[j], w, a, b, 0.15, same ? [f] as Array : null, true); valIn(dc, xs[j], q2[0], q2[1] as String, q2[2] as String, q2[3] as Array, w, q2[4], b, P, true); }
                else { valIn(dc, xs[j], (a + b) / 2, v[j], Fields.unit(sp, r[j]), [same ? f : fs[j]] as Array, w, a, b, P, true); }
            }
            return;
        }
        var ln = [] as Array<String>;
        for (var j = 0; j < 2; j++) { var u = Fields.unit(sp, r[j]); ln.add(v[j] + (u.length() > 0 ? " " + u : "")); }
        var lh = inkH(dc, XT) + G, k = 2 * lh - G <= b - a ? 2 : 1;
        for (var j = 0; j < k; j++) { var y = (a + b) / 2 - (k - 1) * lh / 2 + j * lh + (up(dc, XT) - dn(dc, XT, "g")) / 2; put(dc, c, y, XT, ln[j], (S * 0.8).toNumber(), P.fg, false, R0); }
    }
    // bigPair: the number t centred on x fits w, the circle and the height h above b (js vOk)
    // (1.13.3: kept by its shape, gMx)
    function pairOk(dc as Dc, x, t as String, w as Number, b, h) as Boolean {
        var key = "o#" + shape(t) + "#" + x.toString() + "#" + w.toString() + "#" + b.toString() + "#" + h.toString(), q = $.gMx[key];
        if (q != null) { return q as Boolean; }
        var y = b - h / 2, m = roomC(dc, x, y, XT, t, R0), ok = up(dc, XT) + dn(dc, XT, t) <= h && dc.getTextWidthInPixels(t, XT) <= (w < m ? w : m);
        mxPut(key, ok);
        return ok;
    }
    // bigPair: the label t centred on x at ly fits w and the circle (js pairLab; 1.13.3: kept, gMx)
    function pairLab(dc as Dc, x, ly, t as String, w as Number) as Boolean {
        var key = "l#" + t + "#" + x.toString() + "#" + ly.toString() + "#" + w.toString(), q = $.gMx[key];
        if (q != null) { return q as Boolean; }
        var tw = dc.getTextWidthInPixels(t, XT), ok = tw <= w && tw <= roomC(dc, x, ly, XT, t, R0);
        mxPut(key, ok);
        return ok;
    }
    // one number of bigPage: the label (short where the long does not fit; the heart rate with the heart) drawn, and what valIn needs for
    // the value in a..b returned: [y, value, unit, fonts, top]. 1.12.1: the Mac's simulator ran out of stack in drawRec > bigPage > bigPair >
    // bigCell > valIn > up, so the js bigCell is split here: cellPrep returns before valIn is called (fl = the fonts for the value, null =
    // valUnit's for px; draw false = nothing drawn, measured without the unit)
    function cellPrep(dc as Dc, F as Flow, S as Number, P as Palette, id as String, R as Rec, x, mw as Number, a, b, px as Float, fl, draw as Boolean) as Array {
        var hrt = id.equals("hr"), hs = hrt ? (S * 0.05).toNumber() : 0, ly = a + up(dc, XT);
        var lm = roomC(dc, x, ly, XT, "A", R0) - hs, lw = mw - hs < lm ? mw - hs : lm, lab = pf(dc, Fields.label(id).toUpper() + "|" + shortLab(id), XT, lw, false);
        if (draw) { txt(dc, x + (hrt ? S * 0.022 : 0), ly, XT, lab, P.lbl); }
        if (draw && hrt) { heart(dc, x + S * 0.022 - twC(dc, lab, XT) / 2.0 - S * 0.035, ly, S * 0.034, P.hr); }
        var v = Fields.text(id, R), vt = ly + dn(dc, XT, lab) + gap(S), fonts = [] as Array;
        if (fl instanceof Array) { fonts = fl as Array; } else { fonts = valFonts(px, isNum(v)); fonts.addAll([LA, ME, SM, XT]); }
        return [(vt + b) / 2, v, px < 0.2 && v.length() > 4 || !draw ? "" : Fields.unit(F.sp, id), fonts, vt] as Array;
    }
    // the heart rate zone bar: the heart rate and its zone (the zone's colour) on top, the five zones as a bar under it, the zone now full
    // height, the others thin, a marker over the heart rate's place (the profile's zones F.hrZ, else 50..100 % of the max)
    function hrBarW(dc as Dc, F as Flow, S as Number, P as Palette, R as Rec, a, b) as Void {
        var c = S / 2, G = gap(S), hr = R.hr > 0 ? R.hr : 0, mx = R.hrMax > 0 ? R.hrMax : 190, hz = F.hrZ;
        var z = [(mx * 0.5).toNumber(), (mx * 0.6).toNumber(), (mx * 0.7).toNumber(), (mx * 0.8).toNumber(), (mx * 0.9).toNumber(), mx] as Array<Number>;
        if (hz != null) { if (hz.size() >= 6) { z = hz; } }
        var zc = [P.dim, P.wCool, P.good, P.wWarm, P.bad] as Array<Number>, zi = -1;
        for (var i = 0; i < 5; i++) { if (hr >= z[i]) { zi = i; } }
        var bh = S * 0.035 > 5 ? S * 0.035 : 5.0, mk = S * 0.022, by = b - bh, t = hr > 0 ? "Z" + (zi + 1).toString() + "  " + hr.toString() : "ZONE --|--", tb = by - mk * 2 - G;
        var t0 = first(t), f = fontIn(dc, t0, [SM, XT], (S * 0.6).toNumber(), tb - a), ty = (a + tb) / 2 + (up(dc, f) - dn(dc, f, t)) / 2;
        if (ty - up(dc, f) >= a - G) {
            var tw = dc.getTextWidthInPixels(t0, f), hs = S * 0.045, hx = c - (tw + hs + G) / 2;
            heart(dc, hx + hs / 2, ty, hs, hr > 0 ? P.hr : P.dim); txtL(dc, hx + hs + G, ty, f, t0, hr > 0 && zi >= 0 ? zc[zi] : P.fg);
        }
        var hw = half(S, by - mk * 2, b, R0) - S * 0.06, x0 = c - hw, sw = 2 * hw / 5;
        for (var i = 0; i < 5; i++) { var on = i == zi, h = on ? bh : bh / 2; dc.setColor(zc[i], Graphics.COLOR_TRANSPARENT); dc.fillRectangle(x0 + i * sw + 1, by + (bh - h) / 2, sw - 2, h); }
        if (zi >= 0) {
            var lo = z[zi], hi = zi < 4 ? z[zi + 1] : z[5], p = hi > lo ? (hr - lo).toFloat() / (hi - lo) : 0.0;
            tri(dc, x0 + zi * sw + sw * (p < 0 ? 0 : (p > 1 ? 1 : p)), by - mk, mk, false, P.fg);
        }
    }
    // the elevation profile of the ride so far (R.el, a point every R.elDm metres) as grey columns, the last (now) orange, the altitude above it
    function elevW(dc as Dc, S as Number, P as Palette, R as Rec, a, b) as Void {
        var c = S / 2, G = gap(S), al = R.alt, t = "ELEVATION --|ALT --", ly = a + up(dc, XT);
        if (al != null) { var am = rnd(al).toString(); t = "ELEVATION " + am + " M|ALT " + am + " M"; }
        put(dc, c, ly, XT, t, (S * 0.7).toNumber(), P.lbl, false, R0);
        var top = ly + dn(dc, XT, "L") + G, el = R.el, n = el.size();
        if (n < 2 || b - top < S * 0.04) { return; }
        var hw = half(S, top, b, R0) - S * 0.05, x0 = c - hw, cw = 2 * hw / n, lo = el[0].toFloat(), hi = el[0].toFloat();
        for (var i = 1; i < n; i++) { if (el[i] < lo) { lo = el[i].toFloat(); } if (el[i] > hi) { hi = el[i].toFloat(); } }
        if (hi - lo < 20) { var md = (hi + lo) / 2; lo = md - 10; hi = md + 10; }
        for (var i = 0; i < n; i++) {
            var h = 2 + (b - top - 2) * (el[i] - lo) / (hi - lo);
            dc.setColor(i == n - 1 ? P.acc : P.dim, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(x0 + i * cw, b - h, cw > 2 ? cw - 1 : cw, h);
        }
    }
    // 1.12.: DRINK / EAT over the page for FUEL_S seconds (a tap or BACK closes it): an orange band with the word and when the next one is
    // due, "BACK: ok" under it. 1.13.5: flat (see prFlash): no header line any more (the page's bigHead under it was the deepest path), the
    // layout measured once per reminder and minute (fuelLay, gFb), the frame only fills and writes
    function fuelBanner(dc as Dc, F as Flow, S as Number, P as Palette, R as Rec) as Void {
        var fu = F.fuel;
        if (fu == null) { return; }
        var k = fu["k"], kc = "eat".equals(k) ? 1 : ("both".equals(k) ? 2 : 0), nx = kc == 0 ? R.drk - R.t : R.eak - R.t, mins = (nx + 59) / 60;
        var q = $.gFb;
        if (q == null || (q[0] as Number) != kc || (q[1] as Number) != mins || (q[2] as Number) != S) { q = fuelLay(dc, S, kc, mins); $.gFb = q; }
        var c = S / 2;
        pill(dc, c, S * 0.5, q[3], S * 0.34, P.acc); // clear of the page dots
        txt(dc, c, q[5], q[4], q[6], P.ink); txt(dc, c, q[8], XT, q[7], P.ink);
        if ((q[9] as Float) > 0) { txt(dc, c, q[9], XT, q[10], P.lbl); }
    }
    // the band's layout: [kind, minutes, S, band width, word font, word y, word, next text, its y, "BACK: ok" y (0 none), its text]
    function fuelLay(dc as Dc, S as Number, kc as Number, mins as Number) as Array {
        var c = S / 2, G = gap(S), w = kc == 1 ? "EAT" : (kc == 2 ? "EAT & DRINK|EAT + DRINK|FUEL" : "DRINK"), w0 = first(w);
        var by = S * 0.5, bh = S * 0.34, bw = 2 * half(S, by - bh / 2, by + bh / 2, R0) - S * 0.12, mw = (bw - S * 0.08).toNumber();
        var nt = "Next in " + mins.toString() + " min", ny = by + bh / 2 - 3 * G - dn(dc, XT, nt); // clear of the pill's round ends
        var wf = fontIn(dc, w0, [LA, ME, SM], mw, ny - up(dc, XT) - G - (by - bh / 2 + G)), wy = (by - bh / 2 + G + ny - up(dc, XT) - G) / 2 + (up(dc, wf) - dn(dc, wf, "D")) / 2;
        var wm = roomC(dc, c, wy, wf, w0, R0), nm = roomC(dc, c, ny, XT, nt, R0), hy = below(dc, by + bh / 2, XT, 0), hm = roomC(dc, c, hy, XT, "BACK: ok", R0);
        return [kc, mins, S, bw, wf, wy, pf(dc, w, wf, mw < wm ? mw : wm, false), pf(dc, nt, XT, mw < nm ? mw : nm, false), ny, hy + dn(dc, XT, "B") <= S * 0.9 ? hy : 0.0, pf(dc, "BACK: ok", XT, hm, false)] as Array;
    }
    /* ---- 1.13.0 (js 1.12.2, the configurator): the 6-field screen, a graphic alone, the map screen without a route ---- */
    // six numbers: one in the narrow top, two pairs in the wide middle (the separator between), one in the narrow bottom; a single as
    // bigPage's single row (cellPrep, valIn), a pair as bigPair draws it (both numbers in one size, the labels where they fit)
    function gridPage(dc as Dc, F as Flow, S as Number, P as Palette, ids as Array<String>, R as Rec, now as Number) as Void {
        var c = S / 2, G = gap(S), top = S * 0.08, bot = S * 0.92, wt = [0.95, 1.05, 1.05, 0.95] as Array<Float>;
        var y0 = top;
        dc.setColor(P.line, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.006 > 2 ? S * 0.006 : 2));
        for (var i = 0; i < 3; i++) {
            y0 += (bot - top) * wt[i] / 4.0;
            var q = 0.25 - (y0 / S - 0.5) * (y0 / S - 0.5), hw = Math.sqrt(q > 0 ? q : 0.0) * S - S * 0.05;
            dc.drawLine(c - hw, y0, c + hw, y0);
        }
        dc.setPenWidth(1); y0 = top;
        var mw = (S * 0.62).toNumber();
        for (var i = 0; i < 4; i++) {
            var y1 = y0 + (bot - top) * wt[i] / 4.0, a = y0 + G, b = y1 - 2 * G;
            if (i == 0 || i == 3) { var id = ids[i == 0 ? 0 : 5], q1 = cellPrep(dc, F, S, P, id, R, c, mw, a, b, 0.2, null, true); valIn(dc, c, q1[0], q1[1] as String, q1[2] as String, q1[3] as Array, mw, q1[4], b, P, true); }
            else { bigPair(dc, F, S, P, [ids[2 * i - 1], ids[2 * i]] as Array<String>, R, now, a, b); }
            y0 = y1;
        }
    }
    // a graphic alone: the heart rate zone bar or the elevation profile in the middle of the screen (clear of the narrow top and bottom)
    function widgetPage(dc as Dc, F as Flow, S as Number, P as Palette, id as String, R as Rec) as Void {
        var a = S * 0.22, b = S * 0.72;
        if (id.equals("hrBar")) { hrBarW(dc, F, S, P, R, a, b); } else { elevW(dc, S, P, R, a, b); }
    }
    // the scale bar's length: the largest of 1-2-5 steps (m) that is at most mx metres
    function niceM(mx) as Number {
        var m = 10, ks = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000] as Array<Number>;
        for (var i = 0; i < ks.size(); i++) { if (ks[i] <= mx) { m = ks[i]; } }
        return m;
    }
    function mTxt(m as Number) as String { return m >= 1000 ? (m / 1000).toString() + " km" : m.toString() + " m"; }
    // the track so far (R.trX / R.trY in metres east / north, a point every TRK_M), north up, fitted into the box x, y, w, h (at least 200 m
    // across): grey line, the start a white square, now the orange dot; returns the metres a pixel stands for (0: no track yet)
    function trackIn(dc as Dc, S as Number, P as Palette, R as Rec, x, y, w, h) as Float {
        var tx = R.trX, ty = R.trY, n = tx.size();
        if (n < 2 || ty.size() != n) { return 0.0; }
        var x0 = tx[0], x1 = x0, y0 = ty[0], y1 = y0;
        for (var i = 1; i < n; i++) { if (tx[i] < x0) { x0 = tx[i]; } if (tx[i] > x1) { x1 = tx[i]; } if (ty[i] < y0) { y0 = ty[i]; } if (ty[i] > y1) { y1 = ty[i]; } }
        var ex = x1 - x0 > 200 ? x1 - x0 : 200, ey = y1 - y0 > 200 ? y1 - y0 : 200, kx = w.toFloat() / ex, ky = h.toFloat() / ey, k = kx < ky ? kx : ky;
        var ox = x + (w - (x1 - x0) * k) / 2.0, oy = y + (h - (y1 - y0) * k) / 2.0;
        dc.setColor(P.path, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.014));
        for (var i = 1; i < n; i++) { dc.drawLine(ox + (tx[i - 1] - x0) * k, oy + (y1 - ty[i - 1]) * k, ox + (tx[i] - x0) * k, oy + (y1 - ty[i]) * k); }
        dc.setPenWidth(1);
        var sx = ox + (tx[0] - x0) * k, sy = oy + (y1 - ty[0]) * k, ex2 = ox + (tx[n - 1] - x0) * k, ey2 = oy + (y1 - ty[n - 1]) * k;
        dc.setColor(P.fg, Graphics.COLOR_TRANSPARENT); dc.fillRectangle(sx - S * 0.016, sy - S * 0.016, S * 0.032, S * 0.032);
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillCircle(ex2, ey2, S * 0.034);
        dc.setColor(P.fg, Graphics.COLOR_TRANSPARENT); dc.fillCircle(ex2, ey2, S * 0.019);
        return 1.0 / k;
    }
    // the north mark: an orange triangle pointing up with N under it, centred on x, its top at y; returns its ink bottom
    function northMark(dc as Dc, S as Number, P as Palette, x, y) as Float {
        var s = S * 0.03;
        dc.setColor(P.acc, Graphics.COLOR_TRANSPARENT); dc.fillPolygon([[x, y], [x + s, y + s * 1.6], [x - s, y + s * 1.6]]);
        var ty = y + s * 1.6 + gap(S) + up(dc, XT); txt(dc, x, ty, XT, "N", P.fg);
        return ty + dn(dc, XT, "N");
    }
    // the scale bar centred on x at y (a line with end ticks, its length under it): the 1-2-5 step that fits mw px at mpp metres a pixel
    function scaleBar(dc as Dc, S as Number, P as Palette, x, y, mw, mpp as Float) as Float {
        var m = niceM(mw * mpp), w = m / mpp, tk = S * 0.02;
        dc.setColor(P.fg, Graphics.COLOR_TRANSPARENT); dc.setPenWidth(pw(S * 0.008 > 2 ? S * 0.008 : 2));
        dc.drawLine(x - w / 2, y, x + w / 2, y); dc.drawLine(x - w / 2, y - tk, x - w / 2, y); dc.drawLine(x + w / 2, y - tk, x + w / 2, y); dc.setPenWidth(1);
        var ly = y + gap(S) + up(dc, XT); txt(dc, x, ly, XT, mTxt(m), P.lbl);
        return ly + dn(dc, XT, "m");
    }
    // the map screen of a ride without a route: the north mark on top, the track in the middle, the scale bar at the bottom
    function trackPage(dc as Dc, S as Number, P as Palette, R as Rec) as Void {
        var c = S / 2, G = gap(S), nb = northMark(dc, S, P, c, S * 0.08), sy = S * 0.8, by = nb + G, bh = sy - S * 0.03 - by, bw = S * 0.7;
        var mpp = trackIn(dc, S, P, R, c - bw / 2, by, bw, bh);
        if (mpp > 0.0) { scaleBar(dc, S, P, c, sy, S * 0.3, mpp); }
        else { put(dc, c, S * 0.5, SM, "NO TRACK YET|NO TRACK", (S * 0.8).toNumber(), P.lbl, false, R0); }
    }

    /* ---- 1.14.0 (Nav.mc: the lists are the firmware's own, WatchUi.CustomMenu): what a list screen shows, built here once for its native
     *      menu (Nav.mc RowItem / MenuHead) and for FlowView's own list (the draw* functions above call these too) ---- */
    const SEARCHING = "Searching, START connects|Searching";
    // the list screen's title: [long, short] ("long|short" variants in long; short null: a name, cut where it does not fit)
    function titleOf(F as Flow, now as Number) as Array {
        var s = F.scr;
        if (s == S_HOME) { return ["RIDEFRAME", "RIDEFRAME"]; }
        if (s == S_PICK) { return pickTitle(F); } // 1.14.3
        if (s == S_SMODE) { return ["STRENGTH", "STRENGTH"]; }
        if (s == S_END) { return F.endConf ? ["DISCARD?", "DISCARD?"] : ["END WORKOUT?", "END?"]; }
        if (s == S_SAVEQ) { return ["SAVE AS WORKOUT?", "SAVE?"]; }
        if (s == S_MORE) { return ["MORE SPORTS", "MORE"]; }
        if (s == S_MENU) { return F.start != 0 ? ["MENU", "MENU"] : ["HISTORY & SETTINGS|SETTINGS", "SETTINGS"]; } // 1.14.0: the version is in the footer
        if (s == S_PAUSE) {
            var t = clock(F.pausedTime()), sp = (F.rec != null ? sportName(F) : (F.tr != null ? "Trainer" : "Strength")).toUpper();
            return F.pzOn && F.pzConf ? ["DISCARD " + sp + "?", "DISCARD?"] : [sp + " " + t, t];
        }
        if (s == S_RPICK) { return ["ROUTE", "ROUTE"]; }
        if (s == S_HIST) { return ["HISTORY", "HISTORY"]; }
        if (s == S_TSCAN) { return ["INDOOR TRAINER", "TRAINER"]; }
        if (s == S_PSCAN) { return ["POWER METER", "POWER"]; }
        if (s == S_SUPP) { return ["SUPPORT", "SUPPORT"]; } // 1.15.0
        if (s == S_TPICK) { if (F.tlev == T_RT) { return ["ROUTE", "ROUTE"]; } if (F.tlev == 1) { return ["TRAINING", "TRAINING"]; } if (F.tlev == 2) { var cn = F.catName(F.tcat).toUpper(); return [cn, cn]; } return ["INDOOR TRAINER", "TRAINER"]; }
        if (s == S_TODAY) { var st = F.homeLabel(F.dsp).toUpper(); return [st, st]; } // 1.14.0: the sport's choice
        if (s == S_AREAS) { return [AREA_Q, null]; } // 1.14.0: Menu2's :title (the fallback list only)
        return ["", ""];
    }
    // row i's label (Flow.listItems; the menu: Flow.menu)
    function labelOf(F as Flow, i as Number) as String {
        var s = F.scr;
        if (s == S_HOME) { var k = F.homeItems(); return i >= 0 && i < k.size() ? F.homeLabel(k[i] as String) : ""; }
        var r = s == S_MENU ? F.menu : F.listItems();
        return i >= 0 && i < r.size() ? r[i] as String : "";
    }
    // row i's sub line ("long|short" variants) or null; dc / S only for the exercise list (pickSub)
    function subOf(dc as Dc, F as Flow, S as Number, i as Number, now as Number) as String or Null {
        var s = F.scr;
        if (s == S_PICK) { return pickSub(dc, F, S, i); }
        if (s == S_SMODE) {
            var ws = F.workouts();
            if (i == 0) { return "Time and heart rate, no sets|Timed, no sets|Timed"; } // 1.14.0: Free session
            if (i == 1 || i - 2 >= ws.size()) { return "Choose exercises|Exercises"; }
            var it = arrOf(ws[i - 2]["it"]), n = 0;
            for (var j = 0; j < it.size(); j++) { var x = arrOf(it[j]); if (x.size() > 1) { n += numOf(x[1]); } }
            var ne = plural(it.size(), "exercise", "exercises");
            if (ws[i - 2]["std"] == true) { return "Standard, " + ne + "|Standard"; } // 23.11.7: built into the watch
            return ne + ", " + n.toString() + " sets|" + ne + "|" + n.toString() + " sets";
        }
        if (s == S_MORE) { var m = F.moreList(); if (i >= 0 && i < m.size()) { var y = arrOf(m[i]); if (y.size() > 0) { return Sports.group(strOf(y[0])); } } return null; }
        if (s == S_RPICK) {
            var l = F.routes;
            if (l == null || i <= 0 || i - 1 >= l.size()) { return i <= 0 ? "Data pages only" : null; }
            var r = l[i - 1], cl = rnd(fltOf(r["climb"])), km = kmTxt(fltOf(r["dist"])) + " km";
            return km + (cl > 0 ? ", " + cl.toString() + " m up|" + km : "");
        }
        if (s == S_HIST) { var h = F.hist; return i >= 0 && i < h.size() ? F.histSub(h[i] as Array) : null; }
        if (s == S_TSCAN) { return tscanSub(F, i); }
        if (s == S_PSCAN) { return i >= F.pm.list.size() ? "Ride without power|No power" : (F.pm.want.equals(F.pm.list[i]["name"]) ? "Last used, START connects|Last used" : "Power meter, START connects|Power meter"); }
        if (s == S_TPICK) { return F.tSub(i); }
        if (s == S_SUPP) { // 1.15.0
            var Q = F.rr;
            if (Q == null || i <= 0) { return null; }
            var B = Q.P.eb;
            if (B == null) { return null; }
            return i > B.pct.size() ? "Lasts to the finish" : rnd(B.pct[i - 1]).toString() + " %";
        }
        if (s == S_MENU) { // 1.14.0: the account's name; 1.14.5: Round cues' setting
            if (i < 0 || i >= F.menu.size()) { return null; }
            if (M_CONN.equals(F.menu[i]) && F.acct.length() > 0) { return F.acct; }
            return M_CUES.equals(F.menu[i]) ? RC_LABS[F.rcm] : null;
        }
        if (s == S_TODAY) { var e = F.todayOf(F.dsp); return e != null && i == 0 ? F.daySub(e) : null; } // 1.14.0: a name
        if (s == S_HOME) { var k = F.homeItems(); return i >= 0 && i < k.size() ? F.homeSub(k[i] as String) : null; } // 1.14.0: today's entry / Pair with phone
        return null;
    }
    // js: btSub(n) (1.15.1): a Bluetooth name as a sub line: a long one also as its last words, up to 16 characters (its number tells two of
    // a kind apart)
    function btSub(n as String) as String {
        var m = n.length();
        if (m <= 17) { return n; }
        var t = n.substring(m - 16, m) as String, i = t.find(" ");
        return n + "|" + (i != null && i < 15 ? t.substring(i + 1, 16) as String : t);
    }
    // js: tscanSub(F, i) (1.15.1): a trainer's row: with a name of the account's its Bluetooth name, the one used last marked, else what it can do
    function tscanSub(F as Flow, i as Number) as String {
        var L = F.link;
        if (i < 0 || i >= L.list.size()) { return "Ride without a trainer|No trainer"; }
        var x = L.list[i], n = strOf(x["name"]), u = n.equals(L.want), f = x["ftms"] == true;
        if (!F.nickOf(n).equals(n)) { return u ? "Last used, " + n + "|" + btSub(n) : btSub(n); }
        if (u) { return f ? "Last used, ERG|Last used" : "Last used, no ERG|Last used"; }
        return f ? "Smart trainer, ERG|Smart trainer" : "Power only, no ERG|Power only";
    }
    // row i's sport icon (Draw.icon's keys) or null
    function iconOf(F as Flow, i as Number) as String or Null {
        var s = F.scr;
        if (s == S_HOME) { var k = F.homeItems(); return i >= 0 && i < k.size() ? k[i] as String : null; } // the settings row: "set", the gear
        if (s == S_TODAY) { return F.dsp; }
        if (s == S_MENU) { return i >= 0 && i < F.menu.size() && M_HIST.equals(F.menu[i]) ? "hist" : null; }
        if (s == S_HIST) { var h = F.hist; return i >= 0 && i < h.size() ? strOf((h[i] as Array)[H_K]) : null; }
        if (s == S_MORE) { return "more"; }
        if (s == S_TSCAN) { return i < F.link.list.size() ? "trainer" : null; }
        return null;
    }
    // 1.14.0 (js navSubU, navSet, navHot): the sub line is a name (cut at its end, no variants); the start list's settings row (set apart:
    // grey, smaller, a line above); the highlighted row (today's workout on its sport's choice)
    function subU(F as Flow, i as Number) as Boolean {
        var s = F.scr;
        if (s == S_HOME) { var k = F.homeItems(); return i >= 0 && i < k.size() && !SET_ROW.equals(k[i]); }
        return (s == S_TODAY && i == 0) || s == S_MENU || hotOf(F, i);
    }
    function setRow(F as Flow, i as Number) as Boolean { if (F.scr != S_HOME) { return false; } var k = F.homeItems(); return i >= 0 && i < k.size() && SET_ROW.equals(k[i]); }
    function hotOf(F as Flow, i as Number) as Boolean {
        return i == 0 && ((F.scr == S_TODAY && F.todayOf(F.dsp) != null) || (F.scr == S_TPICK && F.tlev == 0 && F.todayOf("trainer") != null));
    }
    // js navOff (1.15.0): a row that cannot be chosen: a route without heights
    function offOf(F as Flow, i as Number) as Boolean {
        var l = F.routes;
        return F.scr == S_TPICK && F.tlev == T_RT && l != null && i >= 0 && i < l.size() && !F.flagOn(l[i]["h"]);
    }
    // row i's value on the right, or null: a history entry's state (SENT once it went to RIDEFRAME, else SAVED on the watch)
    function rightOf(F as Flow, i as Number) as String or Null {
        if (F.scr == S_HIST) { var h = F.hist; if (i >= 0 && i < h.size()) { return numOf((h[i] as Array)[H_UP]) == 1 ? "SENT" : "SAVED"; } }
        return null;
    }
    // the lines under the list ([text ("long|short"), colour, a name]); none of them follows the selection
    function footOf(F as Flow, P as Palette, now as Number, sum) as Array {
        var s = F.scr;
        if (s == S_END) { var ns = plural(F.sets.size(), "set", "sets"); return [[ns + ", " + clock(now - F.start - F.pauseT) + "|" + ns, P.lbl, false]] as Array; }
        if (s == S_RPICK) { var l = F.routes; if (l != null) { if (l.size() == 0) { return [["Send routes from the phone|Send from the phone|From the phone|From phone", P.lbl, false]] as Array; } } return [] as Array; }
        if (s == S_TSCAN || s == S_PSCAN) { return [[SEARCHING, P.lbl, false]] as Array; }
        if (s == S_PICK) { var k = F.sets.size(); return k > 0 ? [[plural(k, "set", "sets") + " done", P.lbl, false]] as Array : [] as Array; }
        if (s == S_SAVEQ) {
            var q = F.saveq;
            if (q == null) { return [] as Array; }
            var it = q["it"] as Array, n = 0;
            for (var i = 0; i < it.size(); i++) { n += numOf((it[i] as Array)[1]); }
            var ne = plural(it.size(), "exercise", "exercises");
            return [[strOf(q["n"]), P.fg, true], [ne + ", " + n.toString() + " sets|" + ne + "|" + n.toString() + " sets", P.lbl, false]] as Array;
        }
        if (s == S_MENU) { return [["v" + RF_VERSION, P.dim, false]] as Array; } // 1.14.0: the version at the bottom (the owner 03.12. / 09.12.: no ms number, it means nothing to a rider)
        if (s == S_HOME && sum instanceof Dictionary) { var d = sum as Dictionary; if (d["pts"] != null) { return [[rnd(fltOf(d["pts"])).toString() + " pts", P.fg, false]] as Array; } }
        return [] as Array;
    }

}
