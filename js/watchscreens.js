// 23.11.8: garmin/source/Draw.mc in JavaScript, line by line (same function names, same numbers, same Garmin font ids, same fallback
// lists), on js/watchflow.js's state. The preview (js/watchsim.js) draws every screen with it on a js/watchdc.js Dc that measures like the
// device, and tools/watch-layout.mjs checks every screen on all five watches with it. A change of the layout is made here AND in Draw.mc;
// tools/watch-layout-test.mjs compares the numbers of both files function by function.
import { G } from './watchdc.js';
import { SCR, HOME, MENU, curEx, setNo, restLeft, clock, homeItems, homeTop, listItems, workouts, planItem, pickRows, doneOf, prefillOf, lastSet, lastTxt, recPages, routeInfo,
  pausedTime, HOME_FIT, SET_LAB, VERSION, nickOf, loading, rides, hrOn, tPages, tsPages, dragRow, tCats, catOf, catName, tRows,
  homeLabel, homeSub, todayOf, dayLab, daySub, SET_ROW, lapView, spwOn, tSub, pcalShown, histSub, histLab, histWhen, H_K, H_N, H_LT, H_T, H_D, H_HR, H_HX, H_PW, H_NP, H_KC, H_LAPS, H_SETS, H_UP, AREAS, AREA_Q, wheelVals, wheelAt, wheelTitle, GROUPS, PG_RECENT, RECENT_LAB, rowsOf, T_ROUTE, T_RT, tSkipOn, RC_LABS, roundCard, cardOn, markOn, RK_WORK, RK_LAST } from './watchflow.js';
import { RM_OFF, RM_AUTO, rrName, rrLeft, rrUpLeft, rrPct, rrNeed, rrEmpty, profCols } from './watchroute.js'; // 1.15.0: the route ride
import { FIELDS, fieldText, km as kmField, labelOf, isWidget } from './watchfields.js';
import { shown, live as tLive, hasCad, wkLeft, wkTotLeft, wkShown, wkNextW, wkAdj, wkRamp, wkPlat, newWk, REC_NONE, calOn, wkPos, wkCount, wkLastRep, WK_COOL } from './watchtrainer.js';
import { groupOf } from './sports.js';

const VC = G.TEXT_JUSTIFY_CENTER | G.TEXT_JUSTIFY_VCENTER, VL = G.TEXT_JUSTIFY_LEFT | G.TEXT_JUSTIFY_VCENTER;
const { FONT_XTINY: XT, FONT_TINY: TI, FONT_SMALL: SM, FONT_MEDIUM: ME, FONT_LARGE: LA, FONT_NUMBER_MILD: NMI, FONT_NUMBER_MEDIUM: NME, FONT_NUMBER_HOT: NHO, FONT_NUMBER_THAI_HOT: NTH } = G;
const T = v => Math.trunc(v); // Monkey C toNumber()
// Flow.mc HOME_Y0 / HOME_DY (js HOME_LAY)
const HOME_Y0 = .27, HOME_DY = .155;
const GROUP = { walk: 'Walk & hike', skate: 'Skating', ski: 'Snow sports', water: 'Water sports', fit: 'Workout & yoga', ball: 'Ball & racket' };
const GPS_OUT = ['Walk', 'Hike', 'Wheelchair', 'InlineSkate', 'Skateboard', 'NordicSki', 'AlpineSki', 'BackcountrySki', 'Snowboard', 'Snowshoe', 'RollerSki',
  'Rowing', 'Kayaking', 'Canoeing', 'StandUpPaddling', 'Surfing', 'Kitesurf', 'Windsurf', 'Sail', 'Soccer', 'Golf'];

/** Draw.mc Palette: AMOLED (fr265: the RIDEFRAME tones) or MIP (fenix: the 64-colour palette) */
export function palette(amoled) {
  const P = amoled ? { fg: 0xF4F4EF, dim: 0x8B8B85, faint: 0x2C2C2A, ink: 0x0B0B0B, hr: 0xFF5A5A, lbl: 0xA3A39C, line: 0x3A3A37, good: 0x3DDC84, bad: 0xFF5A5A, path: 0x6A6A66, o: 0xFF5A1F }
    : { fg: 0xFFFFFF, dim: 0xAAAAAA, faint: 0x555555, ink: 0x000000, hr: 0xFF5555, lbl: 0xFFFFFF, line: 0x555555, good: 0x55FF55, bad: 0xFF5555, path: 0xAAAAAA, o: 0xFF5500 };
  P.far = amoled ? P.faint : P.dim; P.cRun = P.cRide = P.cKraft = P.cOther = P.o; P.acc = P.o; P.mip = !amoled;
  // 28.11.: the workout builder's step colours (js/myworkouts.js STEP_TYPES: warm-up #f2b630, recover #2fb36b, cool-down #2f8fe0; work = the
  // accent); MIP: the nearest of the 64 colours (channels 00 / 55 / AA / FF)
  // 1.14.0: the watt dial's quarters (-5, +5, -1, +1) and their labels; MIP has only 0x555555 and 0xAAAAAA between black and white
  P.wq = amoled ? [0x2E2E2B, 0x63635E, 0x232321, 0x52524E] : [0x555555, 0xAAAAAA, 0x555555, 0xAAAAAA];
  P.wqt = amoled ? [P.fg, P.fg, P.fg, P.fg] : [0xFFFFFF, 0x000000, 0xFFFFFF, 0x000000];
  P.wWarm = amoled ? 0xF2B630 : 0xFFAA00; P.wRec = amoled ? 0x2FB36B : 0x00AA55; P.wCool = amoled ? 0x2F8FE0 : 0x00AAFF;
  return P;
}

// ---- the helpers (Draw.mc) ----
export function kgTxt(kg) { const r = T(kg * 10 + .5); return r % 10 === 0 ? String(T(r / 10)) : T(r / 10) + '.' + (r % 10); }
function volTxt(v) { return v >= 10000 ? kgTxt(v / 1000) + ' t' : String(T(v)); }
const kmTxt = m => (m / 1000).toFixed(m >= 10000 ? 1 : 2);
const pace = (sec, m) => fieldText('avgPace', { t: sec, d: m }, 0);
/** text cut to fit max px (with a dot); u = user content (a name), which may be cut; the layout check flags any other cut */
export function fit(dc, t, font, max, u = false) {
  t = String(t); if (dc.getTextWidthInPixels(t, font) <= max) return t;
  let s = t; while (s.length > 1 && dc.getTextWidthInPixels(s + '.', font) > max) s = s.slice(0, -1);
  while (s.length > 1 && (s[s.length - 1] === ' ' || s[s.length - 1] === ',')) s = s.slice(0, -1);
  // 1.12.1 (the owner: "Harbour Road." for "Harbour Road North" read like a sentence): cut after a whole word, no dot
  const w = t[s.length] === ' ' || t[s.length] === ',', r = w ? s : s + '.';
  (u ? dc.user : dc.cut).add(r); return r;
}
/** the first font of the list that fits (big numbers shrink instead of being cut) */
export function fontFor(dc, t, fonts, max) { for (const f of fonts) if (dc.getTextWidthInPixels(t, f) <= max) return f; return fonts[fonts.length - 1]; }
const txt = (dc, x, y, font, t, col) => { dc.setColor(col); dc.drawText(x, y, font, String(t), VC); };
const txtL = (dc, x, y, font, t, col) => { dc.setColor(col); dc.drawText(x, y, font, String(t), VL); };
const pill = (dc, cx, cy, w, h, col) => { dc.setColor(col); dc.fillRoundedRectangle(cx - w / 2, cy - h / 2, w, h, h / 2); };
const pw = n => { const p = T(n); return p < 1 ? 1 : p; };
function startHint(dc, S, P) { dc.setColor(P.acc); dc.setPenWidth(pw(S * .03)); dc.drawArc(S / 2, S / 2, S / 2 - T(S * .02), G.ARC_CLOCKWISE, 42, 18); dc.setPenWidth(1); }
/** 1.13.3 (the owner's fenix 8: the runner on the start menu had no head): every icon on whole pixels (Draw.mc ri, the watch truncates a
 *  Float), a dot's or a ring's radius at least 2 px (rr: s * 0.1 of a 15 px icon was 1.5, drawn as 1 or nothing) */
export const ri = v => T(v + .5);
export const rr = v => { const r = T(v + .5); return r < 2 ? 2 : r; };
/** a line on whole pixels (an icon's stroke) */
function ln(dc, x0, y0, x1, y1) { dc.drawLine(ri(x0), ri(y0), ri(x1), ri(y1)); }
function tri(dc, x, y, s, up, col) { dc.setColor(col); const a = up ? y + s * .6 : y - s * .6, b = up ? y - s * .6 : y + s * .6; dc.fillPolygon([[ri(x - s), ri(a)], [ri(x + s), ri(a)], [ri(x), ri(b)]]); }
function dumbbell(dc, x, y, s, col) {
  dc.setColor(col); dc.setPenWidth(pw(s * .13 + 1)); const k = s / 24;
  for (const l of [[3, 9, 3, 15], [6, 7, 6, 17], [18, 7, 18, 17], [21, 9, 21, 15], [6, 12, 18, 12]]) ln(dc, x + (l[0] - 12) * k, y + (l[1] - 12) * k, x + (l[2] - 12) * k, y + (l[3] - 12) * k);
  dc.setPenWidth(1);
}
export function heart(dc, x, y, s, col) {
  dc.setColor(col); const r = s * .32, d = rr(r);
  dc.fillCircle(ri(x - r), ri(y - r * .4), d); dc.fillCircle(ri(x + r), ri(y - r * .4), d); dc.fillPolygon([[ri(x - 2 * r), ri(y - r * .2)], [ri(x + 2 * r), ri(y - r * .2)], [ri(x), ri(y + s * .55)]]);
}
/** the preview only (on the watch the firmware draws ToggleMenuItem's own toggle): a box, filled when ticked (chk1) */
function chkBox(dc, k, x, y, s, col) {
  const h = s * .8; dc.setColor(col);
  if (k === 'chk1') dc.fillRoundedRectangle(x - h / 2, y - h / 2, h, h, h * .2); else { dc.setPenWidth(pw(s * .1)); dc.drawRoundedRectangle(x - h / 2, y - h / 2, h, h, h * .2); dc.setPenWidth(1); }
}
export function icon(dc, k, x, y, s, col) {
  if (k === 'kraft') { dumbbell(dc, x, y, s, col); return; }
  dc.setColor(col); dc.setPenWidth(pw(s * .11 + 1));
  if (k === 'run') {
    dc.fillCircle(ri(x + s * .12), ri(y - s * .36), rr(s * .1));
    ln(dc, x + s * .04, y - s * .2, x - s * .08, y + s * .1); ln(dc, x - s * .08, y + s * .1, x + s * .14, y + s * .42); ln(dc, x - s * .08, y + s * .1, x - s * .3, y + s * .38);
    ln(dc, x - s * .26, y - s * .08, x + s * .02, y - s * .16); ln(dc, x + s * .02, y - s * .16, x + s * .3, y - s * .02);
  } else if (k === 'ride') {
    const r = rr(s * .2); dc.drawCircle(ri(x - s * .27), ri(y + s * .16), r); dc.drawCircle(ri(x + s * .27), ri(y + s * .16), r);
    ln(dc, x - s * .27, y + s * .16, x - s * .05, y - s * .16); ln(dc, x - s * .05, y - s * .16, x + s * .27, y + s * .16); ln(dc, x - s * .05, y - s * .16, x - s * .14, y - s * .3);
  } else if (k === 'trainer') {
    const q = s / 24; dc.drawCircle(ri(x), ri(y - q * 2), rr(q * 7)); ln(dc, x, y - q * 6, x, y - q * 2); ln(dc, x, y - q * 2, x + q * 3, y); ln(dc, x - q * 8, y + q * 8, x + q * 8, y + q * 8);
  } else if (k === 'hist') { // 1.13.6: History: a clock
    dc.drawCircle(ri(x), ri(y), rr(s * .32)); ln(dc, x, y, x, y - s * .2); ln(dc, x, y, x + s * .15, y);
  } else if (k === 'menu') { // 1.13.6: Menu: three bars
    for (let j = -1; j <= 1; j++) ln(dc, x - s * .3, y + j * s * .2, x + s * .3, y + j * s * .2);
  } else if (k === 'set') { // 1.14.0: History & settings: a gear (a ring, eight teeth, the hole)
    dc.drawCircle(ri(x), ri(y), rr(s * .24)); dc.drawCircle(ri(x), ri(y), rr(s * .07));
    for (const [u, v] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { ln(dc, x + u * s * .24, y + v * s * .24, x + u * s * .4, y + v * s * .4); ln(dc, x + (u - v) * s * .17, y + (u + v) * s * .17, x + (u - v) * s * .28, y + (u + v) * s * .28); }
  } else { const r = rr(s * .09); dc.fillCircle(ri(x - s * .3), ri(y), r); dc.fillCircle(ri(x), ri(y), r); dc.fillCircle(ri(x + s * .3), ri(y), r); }
  dc.setPenWidth(1);
}
export function isNum(t) { return t.length > 0 && [...t].every(c => '0123456789:.-'.includes(c)); }
function valFonts(px, num) {
  if (num) {
    if (px >= .28) return [NTH, NHO, NME, NMI];
    if (px >= .18) return [NHO, NME, NMI];
    if (px >= .15) return [NME, NMI, ME];
    return [NMI, ME, SM];
  }
  if (px >= .18) return [LA, ME, SM];
  return [ME, SM, TI];
}
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const exT = e => e && typeof e.t === 'string' ? e.t : 'w';
const sportName = F => F.sp === 'other' ? labelOf(F.type) : HOME[F.sp];

const ARC_CW = G.ARC_CLOCKWISE, ARC_COUNTER_CW = G.ARC_COUNTER_CLOCKWISE;

// ---- 23.11.8: the layout from the watch's own fonts. Every text gets its rows from the font's real box (dc.getFontHeight, the ascent):
// up = the ink above the y of a VCENTER text (caps), dn = below it (descenders, else the baseline); lines are stacked from those, a font
// falls back to the next smaller one when it does not fit its room (width, rows, the round screen), and a line that has no room left is
// left out (in the order given per screen), so the fenix 8's font size setting (up to 1.45) never makes texts overlap. ----
const R0 = .47;     // texts stay inside this circle (fraction of S: 0.5 - the 0.03 S margin)
export function gap(S) { return S * .008 > 2 ? S * .008 : 2; }
/** 1.13.3: one letter (the layout's 'g', '0', 'G' ...) without the walk over the letters (Draw.mc: no char array a call) */
export function hasDesc(t) { if (t.length === 1) return 'gjpqy,;()Q'.indexOf(t) >= 0; for (let i = 0; i < t.length; i++) { if ('gjpqy,;()Q'.indexOf(t[i]) >= 0) return true; } return false; }
const asc = (dc, f) => dc.getFontAscent(f); // Monkey C: Graphics.getFontAscent(f)
/** 1.13.3 (Draw.mc fmk): a font's metrics: [up, dn without descenders, dn with them, the box height, the ascent] */
function fmk(dc, f) { const h = dc.getFontHeight(f), a = asc(dc, f); return [h / 2 - .16 * a, a - h / 2 + 1, a - h / 2 + 1.1 * (h - a), h, a]; }
/** the metrics of font f, kept (FM; the js twin checks the watch on every call: the phone's editor and the Edges draw without screen()) */
function fm(dc, f) { if (FM.k !== dcKey(dc)) cacheFor(dc); let m = FM.m[f]; if (!m) m = FM.m[f] = fmk(dc, f); return m; }
export function up(dc, f) { return fm(dc, f)[0]; }
export function dn(dc, f, t) { const m = fm(dc, f); return hasDesc(t) ? m[2] : m[1]; }
/** the ink height of a line with descenders */
export function inkH(dc, f) { return up(dc, f) + dn(dc, f, 'g'); }
/** the first font whose ink is at most h px (else the last) */
export function byInk(dc, fonts, h) { for (let i = 0; i < fonts.length; i++) { if (inkH(dc, fonts[i]) <= h) return fonts[i]; } return fonts[fonts.length - 1]; }
/** the first font in which t is at most w wide and whose ink is at most h (else the last) */
export function fontIn(dc, t, fonts, w, h) { for (let i = 0; i < fonts.length; i++) { if (up(dc, fonts[i]) + dn(dc, fonts[i], t) <= h && dc.getTextWidthInPixels(t, fonts[i]) <= w) return fonts[i]; } return fonts[fonts.length - 1]; }
/** the first font whose t sits inside a pill of height ph centred on its y (else the last) */
export function inPill(dc, t, fonts, w, ph) { for (let i = 0; i < fonts.length; i++) { if (up(dc, fonts[i]) <= ph / 2 - 1 && dn(dc, fonts[i], t) <= ph / 2 - 1 && dc.getTextWidthInPixels(t, fonts[i]) <= w) return fonts[i]; } return fonts[fonts.length - 1]; }
/** half the width inside the circle of radius r (fraction of S) on the rows y0 .. y1 */
export function half(S, y0, y1, r) { const c = S / 2, R = S * r, a = y0 - c < 0 ? c - y0 : y0 - c, b = y1 - c < 0 ? c - y1 : y1 - c, d = a > b ? a : b; return d >= R ? 0 : Math.sqrt(R * R - d * d); }
/** the width a text centred on x in font f may take inside that circle */
export function roomC(dc, x, y, f, t, r) { const S = dc.getWidth(), h = half(S, y - up(dc, f), y + dn(dc, f, t), r) - (x > S / 2 ? x - S / 2 : S / 2 - x); return h > 0 ? T(2 * h) : 0; }
/** the first of the variants "long|shorter|short" of t at most w wide in font f (else the last); a name (u) is never split */
export function pick(dc, t, f, w, u) {
  t = String(t); if (u) return t;
  let i = t.indexOf('|');
  while (i >= 0) { const a = t.slice(0, i); if (dc.getTextWidthInPixels(a, f) <= w) return a; t = t.slice(i + 1); i = t.indexOf('|'); }
  return t;
}
/** t centred on (x, y) in font f, the variant that fits w and the circle r, cut to it (u: a name the user gave, may be cut) */
function put(dc, x, y, f, t, w, col, u, r) { const m = roomC(dc, x, y, f, String(t).split('|')[0], r), mm = w < m ? w : m; txt(dc, x, y, f, pf(dc, String(t), f, mm, u), col); }
/** t from x on, the variant that fits w and the circle r, cut to it */
function putL(dc, x, y, f, t, w, col, u, r) { const S = dc.getWidth(), m = T(S / 2 + half(S, y - up(dc, f), y + dn(dc, f, String(t)), r) - x), mm = w < m ? w : m; txtL(dc, x, y, f, pf(dc, String(t), f, mm, u), col); }
/** 1.13.3 (Draw.mc pf, gPf): fit(pick(t)), kept by text, font and width (PF): a text that stays (a label, a row, a hint) is measured once,
 *  not every frame; the layout check's cut / name marks go with it (u: a name, may be cut) */
function pf(dc, t, f, w, u) {
  if (FM.k !== dcKey(dc)) cacheFor(dc);
  const k = t + '#' + f + '#' + w + (u ? '#1' : ''); let v = PF.m.get(k);
  if (!v) { const p = pick(dc, t, f, w, u), r = fit(dc, p, f, w, u); v = [r, r !== p ? (u ? 'user' : 'cut') : null]; if (PF.m.size >= PF_MAX) PF.m = new Map(); PF.m.set(k, v); }
  else remark(dc, v[0], v[1]);
  return v[0];
}
/** the y (at least y0) from which a line t in font f, centred, fits inside the circle r on its upper half */
export function downTo(dc, f, t, y0, r) {
  const S = dc.getWidth(), R = S * r, hw = twC(dc, t, f) / 2; if (hw >= R) return S / 2;
  const y = S / 2 - Math.sqrt(R * R - hw * hw) + up(dc, f); return y > y0 ? y : y0;
}
/** the first font in which t, as the line below ink bottom yb (and not above y0), is at most w wide inside the circle and its ink at most h */
export function topFont(dc, t, fonts, w, h, yb, y0) {
  for (let i = 0; i < fonts.length; i++) { const f = fonts[i], y = below(dc, yb, f, y0), m = roomC(dc, dc.getWidth() / 2, y, f, t, R0);
    if (up(dc, f) + dn(dc, f, t) <= h && dc.getTextWidthInPixels(t, f) <= (w < m ? w : m)) return f; }
  return fonts[fonts.length - 1];
}
/** a pill's height: h, or more where XTINY with descenders would not fit (font size setting) */
export function pillH(dc, h) { const k = inkH(dc, XT) + 4; return k > h ? k : h; }
/** a, or b when a is wider than w in font f */
/** 27.11.6: the last (shortest) variant of "long|short" */
function lastV(t) { t = String(t); let i = t.indexOf('|'); while (i >= 0) { t = t.slice(i + 1); i = t.indexOf('|'); } return t; }
function alt(dc, a, b, f, w) { return twC(dc, a, f) <= w ? a : b; }
/** the y of a line in font f below ink bottom yb (and not above y0) */
function below(dc, yb, f, y0) { const y = yb + gap(dc.getWidth()) + up(dc, f); return y > y0 ? y : y0; }
/** the y of a line t in font f above ink top yt (and not below y0) */
function above(dc, yt, f, t, y0) { const y = yt - gap(dc.getWidth()) - dn(dc, f, t); return y < y0 ? y : y0; }
/** the rows of the list drawn last, [offset, y / S], the route line of the ready screen (y / S, 0 = none) and the trainer's target
 *  zone (t0 .. t1, y / S): FlowDelegate.onTap / dragModeAt (gRows, gRouteY, gT0, gT1) and js/watchsim.js tapAt take them as drawn */
export const LAY = { rows: [], route: 0, t0: 0, t1: 0, k0: 0, k1: 0, kw: 0 }; // 1.13.1: k0 .. k1, kw: the trainer's SKIP pill (Draw.mc gK0, gK1, gKw)
/** 1.13.1 (Draw.mc gLt, gLc, gLf, gFit): what list() measured once and keeps per list: the title, the counter, the lines at the bottom, the
 *  rows' cut texts. The keys hold the watch and its font size (the layout check draws many watches in a row); a cut text is marked cut
 *  again on every Dc it is drawn on (the layout check reads the marks) */
export const LC = { t: null, c: null, f: null, ps: null, fb: null, fl: null }; // 1.13.5: fb the fuel banner's layout (fuelLay), fl the lap / PR flash's (flashLay)
/** 1.13.3 (the owner on the fenix 8: "much slower than Garmin's own apps"; Draw.mc gFm, gPf, gMx, cacheFor): what a frame measured is kept
 *  for the next: the fonts' metrics (FM: up, dn; two watch calls per up / dn, hundreds a frame before), the fitted texts (PF: fit of pick
 *  by text, font, width), valIn's and colDx's choices (MX: by the values' shape, their digits as 0: the watch fonts' digits are one width,
 *  js/watchfontdata.js). All of it belongs to one watch at one font size: another (the layout check draws many; the watch: its font size
 *  setting) empties them */
export const FM = { k: '', m: {} }, PF = { m: new Map() }, MX = { m: new Map() };
export const PF_MAX = 48, MX_MAX = 48;
export function cacheFor(dc) { const k = dcKey(dc); if (FM.k === k) return; FM.k = k; FM.m = {}; PF.m = new Map(); MX.m = new Map(); LC.t = null; LC.c = null; LC.f = null; LC.ps = null; LC.fb = null; LC.fl = null; }
/** the shape of a value: its digits as 0 (a clock that ticks keeps its shape) */
export function shape(t) { let r = ''; for (let i = 0; i < t.length; i++) { const c = t[i]; r += c >= '1' && c <= '9' ? '0' : c; } return r; }
const dcKey = dc => '@' + dc.dev + '@' + dc.k;
const remark = (dc, t, k) => { if (k) dc[k].add(t); };
const markOf = (dc, t) => dc.cut.has(t) ? 'cut' : (dc.user.has(t) ? 'user' : null);

/** one screen: Draw.mc screen(dc, F, P, now, sum); ui = { hasTouch } */
export function screen(dc, F, P, now, sum, ui = {}) {
  const S = dc.getWidth(), s = F.scr; dc.clear(); cacheFor(dc);
  P.acc = P.cKraft; ui.now = now; LAY.rows = []; LAY.route = 0; LAY.t0 = 0; LAY.t1 = 0; LAY.k0 = 0; LAY.k1 = 0; LAY.kw = 0;
  const f = F.flash;
  if (f) { if (f.k === 'lap') lapFlash(dc, F, S, P, f); else if (f.k === 'stage' || f.k === 'fin' || f.k === 'batt') routeFlash(dc, S, P, f); else prFlash(dc, S, P, f); return; }
  if (ui.design) { const d = ui.design; list(dc, F, S, P, d.items, d.title, d.tshort, false, d.sub, null, []); return; } // design scenes only (tools/watch-scenes.mjs)
  if (navOn(F, now)) { navList(dc, F, S, P, now, sum); return; } // 1.14.0: the firmware's own list on the watch (Nav.mc), emulated
  if (s === SCR.SET && ui.wheel >= 0) { wheelStandIn(dc, F, S, P, ui.wheel); return; } // 1.14.2: the set screen's wheel open (preview pictures only)
  if (s === SCR.HOME) drawHome(dc, F, S, P, sum);
  else if (s === SCR.PICK) drawPick(dc, F, S, P);
  else if (s === SCR.SMODE) drawSmode(dc, F, S, P);
  else if (s === SCR.MORE) drawMore(dc, F, S, P);
  else if (s === SCR.MENU) { const mt = navTitle(F); list(dc, F, S, P, F.menu, mt[0], mt[1], true, null, null, F.menu[F.sel] === MENU.CONN && F.acct ? [[F.acct, P.lbl, true]] : navFoot(F, P, sum)); } // 1.14.0: the Connected row's account, else the version (Draw.subOf / footOf)
  else if (s === SCR.END) drawEnd(dc, F, S, P, now);
  else if (s === SCR.SAVEQ) drawSaveq(dc, F, S, P);
  else if (s === SCR.SET) drawSet(dc, F, S, P, now, ui);
  else if (s === SCR.REST) drawRest(dc, F, S, P, now);
  else if (s === SCR.SUM) drawSum(dc, F, S, P);
  else if (s === SCR.KREC) drawKrec(dc, F, S, P, now); // 1.14.0: the free strength session
  else if (s === SCR.AREAS) { const t = navTitle(F); list(dc, F, S, P, listItems(F), t[0], t[1], true, null, null, []); } // a native list on the watch (Nav.mc: Menu2)
  else if (s === SCR.PAIR) drawPair(dc, F, S, P);
  else if (s === SCR.READY) drawReady(dc, F, S, P);
  else if (s === SCR.REC) drawRec(dc, F, S, P, now);
  else if (s === SCR.PAUSE) drawPause(dc, F, S, P);
  else if (s === SCR.RSUM) drawRsum(dc, F, S, P);
  else if (s === SCR.RPICK) drawRpick(dc, F, S, P);
  else if (s === SCR.TSCAN) drawTScan(dc, F, S, P);
  else if (s === SCR.TREC) drawTRec(dc, F, S, P, now, ui);
  else if (s === SCR.TSUM) drawTSum(dc, F, S, P);
  else if (s === SCR.TPICK) drawTPick(dc, F, S, P);
  else if (s === SCR.SUPP) { const t = navTitle(F); list(dc, F, S, P, listItems(F), t[0], t[1], true, null, null, []); } // 1.15.0: a list (native on the watch)
  else if (s === SCR.THR) drawTHr(dc, F, S, P, now);
  else if (s === SCR.GLANCE) drawGlance(dc, S, P, sum);
  else if (s === SCR.TODAY) { const t = navTitle(F); list(dc, F, S, P, listItems(F), t[0], t[1], true, null, null, []); } // 1.14.0: a list (native on the watch)
  else if (s === SCR.PSCAN) pscanScr(dc, F, S, P, now);
  else if (s === SCR.HIST) drawHist(dc, F, S, P); // 1.13.5
  else if (s === SCR.HDET) drawHdet(dc, F, S, P);
  else drawHome(dc, F, S, P, sum);
}
/* 1.14.2: the set screen's wheel, column c (0 the weight, 1 the reps / seconds). FIRMWARE DRAWS THIS ON THE WATCH: there it is a
 * WatchUi.Picker (garmin/source/Wheel.mc) whose look is Garmin's; this is only a stand-in for the preview pictures (ui.wheel), with the
 * same values (wheelVals), start (wheelAt), title (wheelTitle) and row colours (white selected, grey the others): the title on top, the
 * value before, the value now big and white, the value after. Not in Draw.mc on purpose (no 'draw' name: the layout test pairs those). */
function wheelStandIn(dc, F, S, P, c) {
  const l = wheelVals(F, c), i = wheelAt(l, c === 0 ? F.kg : F.reps), e = curEx(F), c2 = S / 2;
  const lab = v => c === 0 ? (e.t === 'bw' && v === 0 ? 'BW' : kgTxt(v)) : (e.t === 'time' ? clock(v) : String(v)); // Wheel.mc wheelTxt
  put(dc, c2, S * .18, XT, wheelTitle(F, c), T(S * .7), P.acc, true, R0);
  dc.setColor(P.faint); dc.fillRectangle(S * .25, S * .5 - S * .13, S * .5, 1); dc.fillRectangle(S * .25, S * .5 + S * .13, S * .5, 1);
  if (i > 0) txt(dc, c2, S * .5 - S * .21, lab(l[i - 1]) === 'BW' ? SM : ME, lab(l[i - 1]), P.dim);
  txt(dc, c2, S * .5, lab(l[i]) === 'BW' ? LA : NME, lab(l[i]), P.fg);
  if (i < l.length - 1) txt(dc, c2, S * .5 + S * .21, lab(l[i + 1]) === 'BW' ? SM : ME, lab(l[i + 1]), P.dim);
}
function logo(dc, S, y, col, P) {
  const c = S / 2, wR = twC(dc, 'RIDE', XT), wF = twC(dc, 'FRAME', XT), x0 = c - (wR + wF) / 2;
  y = downTo(dc, XT, 'RIDEFRAME', y, R0); txtL(dc, x0, y, XT, 'RIDE', P.fg); txtL(dc, x0 + wR, y, XT, 'FRAME', col);
}
/** the start menu's label: "Indoor trainer" is "Trainer" where it does not fit */
function homeLab(dc, k, f, w) { return k === 'trainer' ? alt(dc, HOME[k], 'Trainer', f, w) : HOME[k] || SET_LAB; }
// the start menu: Run, Ride, Indoor trainer, Strength, More (the last used on top) on the wheel (27.11.6, wheelRows): the row at the
// centre in the orange pill (MEDIUM, else the next font that fits it), the others smaller and dimmer towards the edge; the week points
// below; the rows as drawn go to the tap table ([offset to the selection, y / S], FlowDelegate.onTap)
function drawHome(dc, F, S, P, sum) {
  const items = homeItems(F), n = items.length, c = S / 2, G = gap(S), ph = S * .14, w = T(S * .52), pos = F.sel;
  logo(dc, S, S * .12, P.cKraft, P);
  const tb = downTo(dc, XT, 'RIDEFRAME', S * .12, R0) + dn(dc, XT, 'R'), pts = !!sum && sum.pts != null, et = pts ? S * .86 - up(dc, SM) : S * (.5 + R0);
  for (const [i, d, y] of wheelRows(S, pos, n, HOME_DY, 0)) {
    const k = items[i], b = wheelBand(d), on = b === 0;
    const f = b > 1 ? XT : (b > 0 ? byInk(dc, [TI, XT], S * HOME_DY - 2 * G - S * .01) : inPill(dc, 'Ag', [ME, SM, XT], S, ph)), lab = homeLab(dc, k, f, w);
    if (y - up(dc, f) < tb + G || y + dn(dc, f, lab) > et) continue;
    if (on) { dc.setColor(P.acc); dc.fillRectangle(S * .17, y - S * .04, S * .012 + 1, S * .08); } // 1.14.1: the marker goes with the centre row (no pill)
    icon(dc, k, S * .25, y, S * (b > 1 ? .06 : (b > 0 ? .075 : .085)), on ? P.acc : (b > 1 ? P.far : P.dim));
    putL(dc, S * .33, y, f, lab, w, on ? P.fg : (b > 1 ? P.far : P.dim), false, R0);
    LAY.rows.push([i - F.sel, y / S]);
  }
  if (pts) points(dc, S, P, sum, 0);
  if (n > HOME_FIT) scrollArc(dc, S, P, pos, n);
  startHint(dc, S, P);
}
// "245 pts" and the change against last week below yb (SMALL, else XTINY; the change goes first when there is no room)
function points(g, S, P, sum, yb) {
  const t = Math.round(sum.pts) + ' pts', d = Math.round(sum.delta || 0), ad = d < 0 ? -d : d, fonts = [SM, XT];
  for (let i = 0; i < 2; i++) {
    const f = fonts[i], y = below(g, yb, f, S * .86), tw = g.getTextWidthInPixels(t, f), dw = d !== 0 ? S * .06 + g.getTextWidthInPixels(String(ad), XT) : 0;
    const m = roomC(g, S / 2, y, f, t, R0);
    if (y + dn(g, f, t) > S * (.5 + R0) || (i === 0 && tw + dw > m)) continue;
    const show = tw + dw <= m, x = S / 2 - (tw + (show ? dw : 0)) / 2;
    txtL(g, x, y, f, fit(g, t, f, m, false), P.fg);
    if (show && d !== 0) { tri(g, x + tw + S * .025, y, S * .018, d > 0, P.good); txtL(g, x + tw + S * .05, y, XT, String(ad), P.good); }
    return;
  }
}
// the scroll position on the left edge (150..210 degrees)
function scrollArc(dc, S, P, sel, n) {
  if (n < 2) return; const c = S / 2;
  dc.setPenWidth(pw(S * .012 + 1)); dc.setColor(P.faint); dc.drawArc(c, c, c - S * .03, ARC_COUNTER_CW, 150, 210);
  const p = sel < 0 ? 0 : (sel > n - 1 ? 1 : sel / (n - 1)), a = 150 + T(p * 51); dc.setColor(P.acc); dc.drawArc(c, c, c - S * .03, ARC_COUNTER_CW, a, a + 9); dc.setPenWidth(1);
}
/** setShort without spaces and units ("102.5x10", "+10x8", "12", "1:30") */
export function setMini(t, kg, r) {
  if (t === 'time') return clock(r);
  if (t === 'bw') return kg > 0 ? '+' + kgTxt(kg) + 'x' + r : String(r);
  return kgTxt(kg) + 'x' + r;
}
export function setShort(t, kg, r) {
  if (t === 'time') return clock(r);
  if (t === 'bw') return kg > 0 ? '+' + kgTxt(kg) + ' x ' + r : r + ' reps';
  return kgTxt(kg) + ' kg x ' + r;
}
// the exercise list's sub line of row k: a workout item's progress, else this session's sets, else all of last time's (as many whole sets as fit)
function pickSub(dc, F, S, k) {
  const rows = pickRows(F); if (k < 0 || k >= rows.length) return '';
  if (rows[k][0] < 0) return grpSub(F, -1 - rows[k][0]); // 1.14.3: a group's row
  const e = F.setup.ex[rows[k][0]], j = rows[k][1]; if (!e) return '';
  const t = exT(e), mine = F.sets.filter(x => x.ex === e.id), n = mine.length;
  if (j >= 0) {
    const it = workouts(F)[F.plan.w].it[j], d = doneOf(F, j); if (!it) return '';
    if (d >= it[1]) return 'Done, ' + plural(d, 'set', 'sets') + '|Done';
    if (F.plan.skip.includes(j)) return 'Skipped';
    return d + '/' + it[1] + ' sets, ' + (t === 'time' ? clock(it[2]) : it[2] + ' reps') + '|' + d + '/' + it[1] + ' sets';
  }
  if (n > 0) return n + ' done, ' + setShort(t, mine[n - 1].kg, mine[n - 1].reps) + '|' + n + ' done, ' + setMini(t, mine[n - 1].kg, mine[n - 1].reps) + '|' + n + ' done';
  const s = Array.isArray(e.s) ? e.s : []; if (!s.length) return 'New';
  // last time: all sets (at most 4), then fewer: the list takes the first variant that fits
  let lt = ''; for (let k2 = s.length < 4 ? s.length : 4; k2 >= 1; k2--) lt = lt + lastTxtMc(t, s, k2) + '|';
  return lt + setMini(t, +s[0][0], +s[0][1]);
}
/** 1.14.3 (Draw.mc grpSub): a group row's sub line: its exercises' count; Recent: the names, newest first (as many as fit) */
function grpSub(F, g) {
  const r = rowsOf(F, g);
  if (g !== PG_RECENT) return plural(r.length, 'exercise', 'exercises');
  let t = '', v = ''; for (let i = 0; i < r.length && i < 3; i++) { t = t + (i > 0 ? ', ' : '') + ((F.setup.ex[r[i][0]] || {}).n || ''); v = t + (i < r.length - 1 ? ', ...' : '') + (v ? '|' + v : ''); }
  return v;
}
/** 1.14.3 (Draw.mc pickTitle): the exercise list's title: a group's (Recent's) name in its step, else the workout's, else EXERCISES */
export function pickTitle(F) {
  if (F.pgrp >= 0) { const t = (F.pgrp === PG_RECENT ? RECENT_LAB : GROUPS[F.pgrp]).toUpperCase(); return [t, t]; }
  const w = F.plan ? workouts(F)[F.plan.w] : null; return w ? [String(w.n).toUpperCase(), null] : ['EXERCISES', 'EXERCISES'];
}
/** Draw.mc lastTxt (", " and "x" for js's " · " and "×": the system fonts) */
export function lastTxtMc(t, s, k) {
  let n = Math.min(k, s.length), r = 'Last ', pk = -1, bwOnly = true; if (n < 1) n = 1;
  for (let i = 0; i < n; i++) {
    const p = s[i]; if (!Array.isArray(p) || p.length < 2) continue;
    const kg = +p[0], x = +p[1]; let one = '';
    if (t === 'time') one = clock(x); else if (t === 'bw') { if (kg > 0) { one = '+' + kgTxt(kg) + 'x' + x; bwOnly = false; } else one = String(x); }
    else one = i > 0 && kg === pk ? String(x) : kgTxt(kg) + 'x' + x;
    pk = kg; r = r + (i > 0 ? ', ' : '') + one;
  }
  if (n < s.length) return r + ' ...';
  return t === 'bw' && bwOnly ? r + ' reps' : r;
}
function drawPick(dc, F, S, P) {
  const items = listItems(F), n = items.length, k = F.sets.length; let title = 'EXERCISES', tshort = 'EXERCISES';
  if (n === 0 && loading(F)) { // 24.11.: the setup is on its way
    const c = S / 2, f = byInk(dc, [SM, XT], S * .13), t = 'Loading exercises|Loading';
    put(dc, c, downTo(dc, XT, 'EXERCISES', S * .12, R0), XT, 'EXERCISES', S, P.dim, false, R0); put(dc, c, c, f, t, T(S * .8), P.fg, false, R0);
    put(dc, c, below(dc, c + dn(dc, f, t), XT, 0), XT, 'from the phone', T(S * .8), P.lbl, false, R0);
    return;
  }
  [title, tshort] = pickTitle(F); // 1.14.3: a group's name in its step
  const cnt = (F.sel + 1) + '/' + n + (k > 0 ? ', ' + plural(k, 'set', 'sets') + ' done' : '');
  // 1.13.3 (Draw.mc gPs): the sub line kept with the list model (listItems: made again after a set, a skip, new data) and the selection
  let ps = LC.ps; if (!ps || ps[0] !== items || ps[1] !== F.sel) { ps = [items, F.sel, pickSub(dc, F, S, F.sel)]; LC.ps = ps; }
  list(dc, F, S, P, items, title, tshort, false, ps[2], cnt + '|' + (F.sel + 1) + '/' + n, []);
}
// Free or a workout (the phone's, those saved on the watch, then the standard ones)
function drawSmode(dc, F, S, P) {
  let sub = F.sel === 0 ? 'Time and heart rate, no sets|Timed, no sets|Timed' : 'Choose exercises|Exercises'; const ws = workouts(F); // 1.14.0: Free session first
  if (F.sel > 1 && F.sel - 2 < ws.length) {
    const w = ws[F.sel - 2], it = w.it; let n = 0; for (let i = 0; i < it.length; i++) n += it[i][1] | 0;
    sub = plural(it.length, 'exercise', 'exercises') + ', ' + n + ' sets|' + plural(it.length, 'exercise', 'exercises') + '|' + n + ' sets';
    if (w.std) sub = 'Standard, ' + plural(it.length, 'exercise', 'exercises') + '|Standard';
  }
  list(dc, F, S, P, listItems(F), 'STRENGTH', 'STRENGTH', false, sub, null, []);
}
// BACK on the exercise list with sets logged
function drawEnd(dc, F, S, P, now) {
  list(dc, F, S, P, listItems(F), F.endConf ? 'DISCARD?' : 'END WORKOUT?', F.endConf ? 'DISCARD?' : 'END?', true, null, null, [[plural(F.sets.length, 'set', 'sets') + ', ' + clock(now - F.start - F.pauseT) + '|' + plural(F.sets.length, 'set', 'sets'), P.lbl, false]]);
}
// after the summary: save the session as a workout (its name and size under the rows)
function drawSaveq(dc, F, S, P) {
  const q = F.saveq; if (!q) return;
  const rows = q.rows, it = q.it, ex = [];
  if (F.sel < rows.length - 1) {
    let n = 0; for (let i = 0; i < it.length; i++) n += it[i][1] | 0;
    ex.push([q.w && F.sel === 0 ? q.w.n : q.n, P.fg, true]); ex.push([plural(it.length, 'exercise', 'exercises') + ', ' + n + ' sets|' + plural(it.length, 'exercise', 'exercises') + '|' + n + ' sets', P.lbl, false]);
  }
  list(dc, F, S, P, rows, 'SAVE AS WORKOUT?', 'SAVE?', true, null, null, ex);
}
function drawMore(dc, F, S, P) {
  const m = F.cfg.more; let sub = null;
  if (F.sel < m.length) sub = GROUP[groupOf(m[F.sel][0])] || 'Other sports';
  list(dc, F, S, P, listItems(F), 'MORE SPORTS', 'MORE', false, sub, null, m.length ? [] : [['Choose sports in the app:|Choose in the app:|In the app:', P.fg, false], ['Settings > Watch > More|Watch > More|Watch', P.fg, false]]);
}
/** 27.11.6, the wheel (the owner: "a bit iPhone-like, 3D"): every list is a drum seen from the front. Row i at the distance d = i - pos
 *  (rows, pos = listPos: it follows the finger) from the centre sits at y = S (0.5 + 0.42 sin(a d)), a chosen so that the next row is
 *  pitch away (the finger's row distance, dragRow), so the rows close up towards the round edge; rows below the centre leave gb more
 *  (the centre row's sub line). Returns [[i, d, y]] for |d| < 2.5 (Draw.mc wheelRows) */
export function wheelRows(S, pos, n, pitch, gb) {
  const a = Math.asin(pitch / .42), out = [], p = T(pos), i0 = p - 3 > 0 ? p - 3 : 0, i1 = p + 3 < n - 1 ? p + 3 : n - 1; // 1.13.3: only the rows near pos (no walk over a long list)
  for (let i = i0; i <= i1; i++) {
    const d = i - pos; if (d <= -2.5 || d >= 2.5) continue;
    const x = a * d > 1.5 ? 1.5 : (a * d < -1.5 ? -1.5 : a * d);
    out.push([i, d, S * .5 + S * .42 * Math.sin(x) + (d > 0 ? gb * (d < 1 ? d : 1) : 0)]);
  }
  return out;
}
/** the wheel's bands by |d| (Draw.mc wheelBand): 0 (< 0.5) the centre: MEDIUM (else SMALL; a menu: the pill's font), white, the marker or
 *  the pill; 1 (< 1.5) TINY (else XTINY), grey (dim); 2 (< 2.5) XTINY, dark grey (far). Monkey C cannot scale a font, so the size
 *  and the grey step change where a row crosses a band, its place moves smoothly */
export function wheelBand(d) { const m = d < 0 ? -d : d; return m < .5 ? 0 : (m < 1.5 ? 1 : 2); }
/** the y of the line k of ne lines at the bottom of a list (the last at 0.845 S), lifted by lf, lh apart */
function footY(S, k, ne, lf, lh) { return S * .845 - lf - (ne - 1 - k) * lh; }
// every list on the wheel (wheelRows, wheelBand): the centre row big and white in the pill (a menu) or beside the orange marker, its
// sub line under it while it is centred, the counter under the title where there is room; title: a fixed one with its short form
// tshort, or a name (tshort null); count: the counter ("long|short", null: n/N); extra = lines at the bottom ([text ("long|short"),
// colour, a name]), as many as fit from the first. The rows drawn go to LAY.rows ([offset to the selection, y / S], the tap table)
function list(dc, F, S, P, items, title, tshort, isMenu, sub, count, extra) {
  const n = items.length, c = S / 2, sel = F.sel, G = gap(S), pos = F.sel;
  // the title: a fixed one moves down until its short form fits the circle, a name is cut (1.13.1: measured once per title, LC.t)
  const tv = tshort != null ? title + '|' + tshort : title, tk = tv + dcKey(dc);
  let lt = LC.t;
  if (!lt || lt[0] !== tk || lt[1] !== S) { lt = listTitle(dc, S, tv, tshort); lt[0] = tk; lt[5] = markOf(dc, lt[3]); LC.t = lt; }
  remark(dc, lt[3], lt[5]); txt(dc, c, lt[2], XT, lt[3], P.dim); // the mark before the text: drawText reads it
  const tb = lt[4];
  // the lines at the bottom (listFoot, kept in LC.f while they stay)
  const ft = listFoot(dc, S, extra), ne = ft[2], et = ft[4], lines = ft[5];
  for (let k = 0; k < ne; k++) { remark(dc, lines[k], ft[6][k]); txt(dc, c, footY(S, k, ne, ft[3], inkH(dc, XT) + G), XT, lines[k], extra[k][1]); }
  if (n === 0) { const f = byInk(dc, [SM, XT], S * .12); put(dc, c, c, f, 'Nothing yet', T(S * .74), P.dim, false, R0); startHint(dc, S, P); return; }
  const ph = S * .14, side = byInk(dc, [TI, XT], S * .11), gb = !isMenu && typeof sub === 'string' ? inkH(dc, XT) + G : 0;
  let st = et, k0 = -1, ky = 0, kf = XT, nt = et;
  for (const [i, d, y] of wheelRows(S, pos, n, dragRow(F.scr), gb)) {
    const b = wheelBand(d), t = items[i], on = isMenu && b === 0;
    const f = b > 1 ? XT : (b > 0 ? side : (isMenu ? inPill(dc, 'Ag', [ME, SM, XT], S, ph) : fontIn(dc, t, [ME, SM], T(S * .74), S * .15)));
    if (y - up(dc, f) < tb + G || y + dn(dc, f, t) > et || (b > 0 && roomC(dc, c, y, f, t, R0) < S * .3)) continue;
    if (b === 0) { dc.setColor(P.acc); dc.fillRectangle(S * .1, y - S * .055, S * .012 + 1, S * .11); } // 1.14.1: the marker goes with the centre row (no pill, also on a menu)
    putC(dc, c, y, f, t, T(S * (b > 1 ? .55 : (on ? .7 : (b > 0 ? .66 : .74)))), b > 1 ? P.far : (b > 0 ? P.dim : P.fg));
    LAY.rows.push([i - sel, y / S]);
    if (on && y - ph / 2 < st) st = y - ph / 2; else if (y - up(dc, f) < st) st = y - up(dc, f);
    if (b === 0) { k0 = i; ky = y; kf = f; } else if (k0 >= 0 && i === k0 + 1) nt = y - up(dc, f);
  }
  // the centre row's sub line (while it is the selection and centred)
  if (gb > 0 && k0 === sel && Math.abs(k0 - pos) < .3) { const y = below(dc, ky + dn(dc, kf, items[k0]), XT, 0); if (y + dn(dc, XT, sub) + G <= nt) put(dc, c, y, XT, sub, T(S * .7), P.acc, false, R0); }
  if (!isMenu) {
    const lc = listCount(dc, S, count != null ? count : (sel + 1) + '/' + n, tb);
    if (lc[1] + dn(dc, XT, lc[2]) <= st - G) { remark(dc, lc[3], lc[4]); txt(dc, c, lc[1], XT, lc[3], P.dim); }
  }
  scrollArc(dc, S, P, pos, n);
  startHint(dc, S, P);
}
/** 1.13.1 (Draw.mc listTitle): the list's title as put() draws it, measured once per title: [key, S, y, text, its ink bottom] */
function listTitle(dc, S, tv, tshort) {
  const c = S / 2, fixed = tshort != null, ty = fixed ? downTo(dc, XT, tshort, S * .12, R0) : S * .12;
  const trm = roomC(dc, c, ty, XT, 'A', R0), tt = pick(dc, tv, XT, trm < T(S * .62) ? trm : T(S * .62), !fixed);
  const m = roomC(dc, c, ty, XT, String(tt).split('|')[0], R0), w = T(S * .62), mm = w < m ? w : m;
  return [tv, S, ty, fit(dc, pick(dc, tt, XT, mm, !fixed), XT, mm, !fixed), ty + dn(dc, XT, tt)];
}
/** 1.13.1 (Draw.mc listCount): the counter under the title ("long|short") as put() draws it, kept while it and the title stay: [key, y,
 *  the variant, the text] */
function listCount(dc, S, cs, tb) {
  const k = cs + '|' + tb + dcKey(dc), l = LC.c;
  if (l && l[0] === k) return l;
  const c = S / 2, ct = pick(dc, cs, XT, T(S * .62), false), yc = below(dc, tb, XT, S * .19);
  const m = roomC(dc, c, yc, XT, String(ct).split('|')[0], R0), w = T(S * .62), mm = w < m ? w : m, t = fit(dc, pick(dc, ct, XT, mm, false), XT, mm, false);
  return (LC.c = [k, yc, ct, t, markOf(dc, t)]);
}
/** 1.13.1 (Draw.mc listFoot): the lines at the bottom: the last one at 0.845 S, the others above it, lifted until their shortest variants
 *  fit the circle (the block stays below 0.6 S); one without room goes (from the last). Kept while the lines stay: [key, S, lines, lift,
 *  the rows' bottom (et), the texts as put() draws them] */
function listFoot(dc, S, extra) {
  let key = '';
  for (let q = 0; q < extra.length; q++) key = key + extra[q][0] + (extra[q][2] === true ? '#1' : '#0');
  key += dcKey(dc);
  const l = LC.f; if (l && l[0] === key && l[1] === S) return l;
  const c = S / 2, G = gap(S), lh = inkH(dc, XT) + G;
  let ne = extra.length, lf = 0, et = S * (.5 + R0);
  while (ne > 0) {
    let ok = true;
    for (let k = 0; k < ne && ok; k++) { const m = roomC(dc, c, footY(S, k, ne, lf, lh), XT, 'g', R0), e = extra[k]; if (m < S * .3 || (e[2] !== true && dc.getTextWidthInPixels(lastV(e[0]), XT) > m)) ok = false; }
    if (ok) break;
    if (footY(S, 0, ne, lf, lh) - up(dc, XT) - G >= S * .6) lf += G; else { ne--; lf = 0; }
  }
  const tx = [], mk = [];
  for (let k = 0; k < ne; k++) {
    const y = footY(S, k, ne, lf, lh), m2 = roomC(dc, c, y, XT, 'g', R0), e = extra[k], u = e[2] === true, w = T(S * .7);
    const t2 = pick(dc, e[0], XT, m2 < w ? m2 : w, u), m3 = roomC(dc, c, y, XT, String(t2).split('|')[0], R0), mm = w < m3 ? w : m3, t = fit(dc, pick(dc, t2, XT, mm, u), XT, mm, u);
    tx.push(t); mk.push(markOf(dc, t));
    if (k === 0) et = y - up(dc, XT) - G;
  }
  return (LC.f = [key, S, ne, lf, et, tx, mk]);
}
/** 1.13.1 (Draw.mc putC): put() for a list row (a name: never split into variants), its cut text kept (1.13.3: in PF, pf; a cut name
 *  measured letter by letter every frame was the most expensive part of a list's frame) */
function putC(dc, x, y, f, t, w, col) { const m = roomC(dc, x, y, f, String(t).split('|')[0], R0), mm = w < m ? w : m; txt(dc, x, y, f, pf(dc, String(t), f, mm, true), col); }
// the heart rate (and the session clock) on one line, centred at y; the clock goes where there is no room for both
function hrClock(dc, F, S, P, y, now, f, withClock) {
  const c = S / 2, h = F.hr > 0 ? String(F.hr) : '--', ck = clock(now - F.start - F.pauseT), hs = S * .045, G = gap(S);
  const wh = dc.getTextWidthInPixels(h, f), wc = withClock ? dc.getTextWidthInPixels(ck, XT) + S * .06 : 0, m = roomC(dc, c, y, f, h, R0);
  const both = withClock && hs + G + wh + wc <= m, x0 = c - (hs + G + wh + (both ? wc : 0)) / 2;
  heart(dc, x0 + hs / 2, y, hs, P.hr); txtL(dc, x0 + hs + G, y, f, h, P.fg);
  if (both) txtL(dc, x0 + hs + G + wh + S * .06, y, XT, ck, P.dim);
}
// the set screen: heart rate and clock, the exercise, SET n OF m with last time's numbers left and right (pushed out, never touching it),
// kg x reps big (one font for both, the largest that fits the room between), the bar under the focused one and the units, DONE
function drawSet(dc, F, S, P, now, ui) {
  const e = curEx(F), c = S / 2, t = exT(e), it = planItem(F), G = gap(S), timed = t === 'time', bw = t === 'bw';
  startHint(dc, S, P);
  const hf = byInk(dc, [XT], S), hy = S * .12;
  hrClock(dc, F, S, P, hy, now, hf, true);
  let yb = hy + dn(dc, XT, '0');
  const nf = byInk(dc, [SM, XT], S * .11), ny = below(dc, yb, nf, S * .22);
  const mk = markOn(F, now); // 1.14.5: after the rest the changed lines on an orange band for CARD_S s (the set, the exercise when it is another one)
  if (mk && F.sfN) markTxt(dc, c, ny, nf, e.n, T(S * .74), P, true); else put(dc, c, ny, nf, e.n, T(S * .74), P.fg, true, R0);
  yb = ny + dn(dc, nf, e.n);
  // SET n OF m (short: SET n/m) with last time's numbers beside it; the numbers go where there is no room
  const sy = below(dc, yb, XT, S * .315), lp = lastSet(F, e), xs = [S * .285, S * .735];
  const ls = lp ? (timed ? ['', clock(lp[1])] : [bw && +lp[0] === 0 ? 'BW' : kgTxt(+lp[0]), String(lp[1] | 0)]) : ['', ''];
  const m = roomC(dc, c, sy, XT, 'SET', R0), lw = [dc.getTextWidthInPixels(ls[0], XT), dc.getTextWidthInPixels(ls[1], XT)];
  let no = 'SET ' + setNo(F) + (it ? ' OF ' + it[1] : ''), side = lw[0] > lw[1] ? lw[0] : lw[1];
  if (dc.getTextWidthInPixels(no, XT) + 2 * (side + S * .06) > m) no = 'SET ' + setNo(F) + (it ? '/' + it[1] : '');
  const nw = dc.getTextWidthInPixels(no, XT), lastOn = lp != null && nw + 2 * (side + S * .06) <= m;
  if (mk) markTxt(dc, c, sy, XT, no, S, P, false); else txt(dc, c, sy, XT, no, P.acc);
  if (lastOn) {
    for (let i = 0; i < 2; i++) {
      if (ls[i].length === 0) continue;
      let x = xs[i]; const w = lw[i] / 2, hw = nw / 2 + S * .04;
      if (i === 0 && x + w > c - hw) x = c - hw - w;
      if (i === 1 && x - w < c + hw) x = c + hw + w;
      if (i === 0 && x - w < c - m / 2) x = c - m / 2 + w;
      if (i === 1 && x + w > c + m / 2) x = c + m / 2 - w;
      txt(dc, x, sy, XT, ls[i], P.lbl);
    }
  }
  yb = sy + dn(dc, XT, no);
  // DONE at the bottom, the units (timed: hold / of 10:00) and the focus bar above it
  const py = S * .815, ph = S * .12, lab = timed && !(F.holdAt > 0) ? 'GO' : 'DONE', pf = inPill(dc, lab, [SM, XT], S * .36, ph);
  pill(dc, c, py, S * .4, ph, P.acc); put(dc, c, py, pf, lab, T(S * .36), P.ink, false, R0);
  const uy = above(dc, py - ph / 2, XT, 'reps', S * .665), bh = S * .016 + 1, by = uy - up(dc, XT) - G - bh;
  const top = yb + G, bot = by - G; // 1.14.0: no wheel (its neighbours took room here)
  if (timed) {
    const held = F.holdAt > 0, v = held ? clock(now - F.holdAt) : clock(F.reps), bf = numIn(dc, [v], [NHO, NME, NMI, ME], [T(S * .6)], [c], top, bot, R0);
    const y = numY(dc, bf, top, bot);
    txt(dc, c, y, bf, v, P.acc);
    dc.setColor(P.acc); dc.fillRectangle(S * .36, by, S * .28, bh); put(dc, c, uy, XT, held ? 'of ' + clock(F.reps) : 'hold', T(S * .5), P.fg, false, R0);
  } else {
    const val = [bw && F.kg === 0 ? 'BW' : kgTxt(F.kg), String(F.reps)], unit = [bw ? '+kg' : 'kg', 'reps'], mx = [T(S * .34), T(S * .28)];
    // one number font for both (BW: a text font, the number fonts have digits only)
    const nfn = numIn(dc, val[0] === 'BW' ? [val[1]] : val, [NHO, NME, NMI, LA, ME, SM], val[0] === 'BW' ? [mx[1]] : mx, val[0] === 'BW' ? [xs[1]] : xs, top, bot, R0);
    const bwf = fontIn(dc, 'BW', [LA, ME, SM], mx[0], bot - top), y = numY(dc, nfn, top, bot);
    txt(dc, S * .515, y, XT, 'x', P.dim);
    for (let i = 0; i < 2; i++) {
      const on = F.focus === i, f = val[i] === 'BW' ? bwf : nfn;
      txt(dc, xs[i], y, f, val[i], on ? P.acc : P.fg);
      if (on) { dc.setColor(P.acc); dc.fillRectangle(xs[i] - S * .12, by, S * .24, bh); }
      put(dc, xs[i], uy, XT, unit[i], T(S * .3), on ? P.fg : P.lbl, false, R0);
    }
  }
}
/** the first number font in which every v[i] (centred on x[i]) is at most w[i] wide (and inside the circle r) and whose digits fit the rows top..bot */
function numIn(dc, v, fonts, w, x, top, bot, r) {
  let key = 'n#' + fonts[0] + '#' + fonts.length + '#' + top + '#' + bot + '#' + r; // 1.13.3: kept by the numbers' shape (MX)
  for (let k = 0; k < v.length; k++) key = key + '#' + shape(v[k]) + '#' + w[k] + '#' + x[k];
  const q = MX.m.get(key); if (q != null) return q;
  const f = numPick(dc, v, fonts, w, x, top, bot, r); if (MX.m.size >= MX_MAX) MX.m = new Map(); MX.m.set(key, f); return f;
}
function numPick(dc, v, fonts, w, x, top, bot, r) {
  for (let i = 0; i < fonts.length; i++) {
    const f = fonts[i], y = numY(dc, f, top, bot); let ok = up(dc, f) + dn(dc, f, '0') <= bot - top;
    for (let k = 0; k < v.length && ok; k++) { const m = roomC(dc, x[k], y, f, '0', r), ww = w[k] < m ? w[k] : m; if (dc.getTextWidthInPixels(v[k], f) > ww) ok = false; }
    if (ok) return f;
  }
  return fonts[fonts.length - 1];
}
/** the y that centres the digits of font f in the rows top..bot */
function numY(dc, f, top, bot) { return (top + bot) / 2 + (up(dc, f) - dn(dc, f, '0')) / 2; }
// the rest: the ring, heart rate, the clock, the exercise, its last sets (as many as fit, at most 3), what comes next, SKIP; all inside the ring
function drawRest(dc, F, S, P, now) {
  const left = restLeft(F, now), c = S / 2, r = c - T(S * .04), e = curEx(F), t = exT(e), G = gap(S), ri = .5 - .04 - .025 - .015;
  const part = F.restLen > 0 ? left / F.restLen : 0;
  dc.setPenWidth(pw(S * .05)); dc.setColor(P.faint); dc.drawCircle(c, c, r);
  if (part > 0) { dc.setColor(P.acc); if (part >= .999) dc.drawCircle(c, c, r); else dc.drawArc(c, c, r, ARC_CW, 90, 90 - T(part * 360)); }
  dc.setPenWidth(1);
  // from the bottom: SKIP, the next set, NEXT (1.14.4: a name too long after "NEXT: " goes alone before it is cut: OA LOCK-OFF LEFT, the other arm)
  const it = planItem(F); let nx = e;
  if (it) nx = F.setup.ex.find(x => x.id === it[0]) || { id: it[0], n: it[0], t: 'w' };
  const v = prefillOf(F, nx), vt = setShort(exT(nx), v[0], v[1]), no = String(setNo(F)); let lab = '', val = vt;
  if (nx.id === e.id) { lab = 'NEXT: SET ' + no + (it ? ' OF ' + it[1] : '') + '|NEXT: SET ' + no + (it ? '/' + it[1] : ''); val = vt + '|' + setMini(exT(nx), v[0], v[1]); }
  else { lab = 'NEXT: ' + nx.n.toUpperCase(); val = 'Set ' + no + (it ? '/' + it[1] : '') + ', ' + vt + '|' + vt + '|' + setMini(exT(nx), v[0], v[1]); }
  const ky = S * .85; put(dc, c, ky, XT, 'SKIP', S, P.acc, false, ri);
  const vy = above(dc, ky - up(dc, XT), XT, val, S * .758); put(dc, c, vy, XT, val, T(S * .7), P.fg, false, ri);
  const ly = above(dc, vy - up(dc, XT), XT, lab, S * .7), lr = roomC(dc, c, ly, XT, lab, ri), lm = T(S * .7);
  if (nx.id !== e.id && dc.getTextWidthInPixels(lab, XT) > (lr < lm ? lr : lm)) lab = nx.n.toUpperCase(); // 1.14.4: the name alone
  put(dc, c, ly, XT, lab, lm, P.lbl, nx.id !== e.id, ri);
  // from the top: heart rate, the clock (NUMBER_MEDIUM, smaller where it does not fit), the exercise
  const hf = byInk(dc, [SM, XT], S * .1), hy = S * .15 > up(dc, hf) + S * .1 ? S * .15 : up(dc, hf) + S * .1;
  hrClock(dc, F, S, P, hy, now, hf, false);
  const lt = ly - up(dc, XT) - G, ct = clock(left), nm = e.n.toUpperCase();
  const cf = fontIn(dc, ct, [NME, NMI, ME], T(S * .6), (lt - (hy + dn(dc, hf, '0')) - 2 * G) * .62), cy = below(dc, hy + dn(dc, hf, '0'), cf, S * .3);
  txt(dc, c, cy, cf, ct, left <= 5 ? P.acc : P.fg);
  const ny = below(dc, cy + dn(dc, cf, ct), XT, S * .425); put(dc, c, ny, XT, nm, T(S * .62), P.acc, true, ri);
  // the sets between: the last k that fit
  const mine = F.sets.filter(x => x.ex === e.id), dy = up(dc, XT) + dn(dc, XT, 'g') + G;
  let k = T((lt - (ny + dn(dc, XT, nm)) - G) / dy); if (k > 3) k = 3; if (k > mine.length) k = mine.length;
  for (let j = 0; j < k; j++) {
    const s = mine[mine.length - k + j], ln = (mine.length - k + j + 1) + '   ' + setShort(t, s.kg, s.reps) + '|' + (mine.length - k + j + 1) + '  ' + setMini(t, s.kg, s.reps);
    put(dc, c, ny + dn(dc, XT, nm) + G + up(dc, XT) + j * dy, XT, ln, T(S * .64), P.fg, false, ri);
  }
}
/* ---- 1.13.5 (the owner's fenix 8 closed the app 30 min into a ride: a stack overflow is the suspect): the banners over a recording are
 *      flat. Their texts, fonts and lines are measured once per banner (flashLay, fuelLay: kept in LC.fl / LC.fb, Draw.mc gFl / gFb) and
 *      every frame draws them with plain calls (fill, txt): no put / pf / numIn per frame, one level under the screen. ---- */
function prFlash(dc, S, P, f) {
  let q = LC.fl; if (!q || q[0] !== f.until || q[1] !== S || q[2] !== 0) { q = flashLay(dc, null, S, f, 0); LC.fl = q; }
  const c = S / 2; dc.setColor(P.acc); dc.fillCircle(c, c, c);
  txt(dc, c, q[4], q[3], q[5], P.ink); txt(dc, c, q[7], q[6], q[8], P.ink); txt(dc, c, q[10], q[9], q[11], P.ink);
}
function lapFlash(dc, F, S, P, f) {
  let q = LC.fl; if (!q || q[0] !== f.until || q[1] !== S || q[2] !== 1) { q = flashLay(dc, F, S, f, 1); LC.fl = q; }
  const c = S / 2; dc.setColor(P.acc); dc.fillCircle(c, c, c);
  txt(dc, c, q[4], q[3], q[5], P.ink); txt(dc, c, q[7], q[6], q[8], P.ink); txt(dc, c, q[10], q[9], q[11], P.ink);
}
// 1.15.0: the route ride's banner: a stage ended (its km and climb), the finish (the route's), the e-bike's battery empty; orange like a lap
function routeFlash(dc, S, P, f) {
  const c = S / 2, k = f.k, a = k === 'stage' ? 'STAGE ' + f.n + ' DONE|STAGE ' + f.n : (k === 'fin' ? 'FINISH' : 'BATTERY'), b = k === 'batt' ? 'EMPTY' : rkTxt(f.d) + ' km', u = Math.round(f.up) + ' m up', d = k === 'batt' ? 'Motor off' : (k === 'fin' ? u + ', ' + clock(f.t) + '|' + u : u);
  dc.setColor(P.acc); dc.fillCircle(c, c, c);
  const af = byInk(dc, [ME, SM, XT], S * .13), bf = fontIn(dc, b, [LA, ME, SM], T(S * .84), S * .2), df = fontIn(dc, d.split('|')[0], [ME, SM, XT], T(S * .74), S * .13);
  put(dc, c, S * .27, af, a, S, P.ink, false, R0); put(dc, c, S * .5, bf, b, S, P.ink, false, R0); put(dc, c, S * .71, df, d, S, P.ink, false, R0);
}
/** the flash's three lines, measured once (lap 1: "LAP n", the lap's time, its speed / pace / km; lap 0: NEW RECORD, PR, the set):
 *  [until, S, lap, font, y, text] x 3 from index 3 */
function flashLay(dc, F, S, f, lap) {
  const c = S / 2;
  if (lap === 0) {
    const t = f.t, kg = f.kg, r = f.reps, v = t === 'bw' ? r + ' reps' : (t === 'time' ? clock(r) : kgTxt(kg) + ' x ' + r);
    const a = byInk(dc, [SM, XT], S * .12), b = fontIn(dc, 'PR', [LA, ME, SM], S, S * .2), d = fontIn(dc, v, [ME, SM, XT], T(S * .74), S * .14);
    const am = roomC(dc, c, S * .27, a, 'NEW RECORD', R0), dm = roomC(dc, c, S * .72, d, v, R0), dw = T(S * .74) < dm ? T(S * .74) : dm;
    return [f.until, S, 0, a, S * .27, pf(dc, 'NEW RECORD', a, am, false), b, S * .5, 'PR', d, S * .72, pf(dc, v, d, dw, false)];
  }
  const t = f.t, d = f.d; let l = '';
  if (F.sp === 'ride') l = (t > 0 ? d / t * 3.6 : 0).toFixed(1) + ' km/h'; else if (F.sp === 'run') l = pace(t, d) + ' /km'; else l = kmTxt(d) + ' km';
  const a = byInk(dc, [ME, SM, XT], S * .13), ay = S * .26, ct = clock(t), lt = 'LAP ' + f.n, am = roomC(dc, c, ay, a, lt, R0);
  const lf = fontIn(dc, l, [ME, SM, XT], T(S * .8), S * .13), ly = S * .69, lm = roomC(dc, c, ly, lf, l, R0);
  const top = ay + dn(dc, a, 'LAP') + gap(S), bot = ly - up(dc, lf) - gap(S), nf = numPick(dc, [ct], [NHO, NME, NMI], [T(S * .84)], [c], top, bot, R0);
  return [f.until, S, 1, a, ay, pf(dc, lt, a, am, false), nf, numY(dc, nf, top, bot), ct, lf, ly, pf(dc, l, lf, T(S * .8) < lm ? T(S * .8) : lm, false)];
}
// the summary: page 0 the totals, then one page per exercise with every set (as many as fit, then "+ n more")
// 1.14.0: the free strength session (Free session): FREE SESSION on top, the time without the pauses large, the heart rate under it,
// the recording arc; START (the only key) opens the pause list
function drawKrec(dc, F, S, P, now) {
  const c = S / 2, G = gap(S), t = clock(Math.max(0, now - F.start - F.pauseT));
  recRing(dc, S, P, true);
  const tf = byInk(dc, [SM, XT], S * .1), ty = S * .22; put(dc, c, ty, tf, 'FREE SESSION|STRENGTH', S, P.acc, false, R0);
  const hf = byInk(dc, [ME, SM, XT], S * .12), hy = S * .74; hrClock(dc, F, S, P, hy, now, hf, false);
  const top = ty + dn(dc, tf, 'S') + G, bot = hy - up(dc, hf) - 2 * G;
  const nf = numIn(dc, [t], [NTH, NHO, NME, NMI], [T(S * .8)], [c], top, bot, R0);
  txt(dc, c, numY(dc, nf, top, bot), nf, t, P.fg);
}
// 1.14.0: a free session's summary: its state, the time, the areas ticked (or "No areas"), the heart rate, DONE
function drawFsum(dc, F, S, P) {
  const s = F.sum, c = S / 2, G = gap(S), st = s.st, a = s.areas || [], n = a.length;
  const sf = byInk(dc, [SM, XT], S * .1), sy = S * .15 > up(dc, sf) + S * .1 ? S * .15 : up(dc, sf) + S * .1;
  let stt = 'Sends when the phone is near|Waiting for the phone|Not sent yet', sc = P.fg, f = XT;
  if (st === 'saved') { stt = 'SAVED'; sc = P.acc; f = sf; } else if (st === 'sending') { stt = 'SENDING'; sc = P.dim; f = sf; } else if (st === 'failed') { stt = 'NOT SAVED'; sc = P.acc; f = sf; }
  put(dc, c, sy, f, stt, S, sc, false, R0);
  put(dc, c, S * .87, XT, 'DONE', S, P.lbl, false, R0);
  const hy = S * .73, ay = S * .62, at = n ? a.join(', ') + '|' + (n > 2 ? a.slice(0, 2).join(', ') + ' +' + (n - 2) + '|' : '') + plural(n, 'area', 'areas') : 'No areas';
  put(dc, c, ay, XT, at, T(S * .8), n ? P.acc : P.lbl, false, R0);
  const ht = s.hr ? s.hr.avg + ' avg, ' + s.hr.max + ' max|' + s.hr.avg + ' avg' : 'no heart rate|no HR';
  const hm = roomC(dc, c, hy, XT, 'g', R0) - S * .07 - 2, h2 = pick(dc, ht, XT, hm, false), hw = twC(dc, h2, XT), x0 = c - (hw + S * .07) / 2;
  heart(dc, x0 + S * .02, hy, S * .042, P.hr); putL(dc, x0 + S * .07, hy, XT, h2, S, P.fg, false, R0);
  const top = sy + dn(dc, f, 'S') + G, bot = ay - up(dc, XT) - 2 * G, ct = clock(s.dur);
  const nf = numIn(dc, [ct], [NHO, NME, NMI], [T(S * .7)], [c], top, bot, R0);
  txt(dc, c, numY(dc, nf, top, bot), nf, ct, P.fg);
}
function drawSum(dc, F, S, P) {
  const s = F.sum, c = S / 2, G = gap(S); if (!s) return;
  if (s.free) { drawFsum(dc, F, S, P); return; }
  const exs = s.ex, pg = F.sel;
  pageDots(dc, S, P, exs.length + 1, pg);
  const dy0 = S * .87, bt = dy0 - up(dc, XT) - G;
  if (pg > 0 && pg <= exs.length) {
    put(dc, c, dy0, XT, 'DONE', S, P.lbl, false, R0);
    const ex1 = exs[pg - 1], t = ex1.t, ss = ex1.s; let vol = 0;
    for (let i = 0; i < ss.length; i++) vol += ss[i][0] * ss[i][1];
    const nf = byInk(dc, [SM, XT], S * .11), ny = S * .2 > up(dc, nf) + S * .12 ? S * .2 : up(dc, nf) + S * .12;
    put(dc, c, ny, nf, ex1.n, T(S * .7), P.acc, true, R0);
    const info = plural(ss.length, 'set', 'sets') + (t !== 'time' && vol > 0 ? ', ' + volTxt(vol) + ' kg|' + plural(ss.length, 'set', 'sets') : ''), iy = below(dc, ny + dn(dc, nf, ex1.n), XT, S * .285);
    put(dc, c, iy, XT, info, T(S * .7), P.lbl, false, R0);
    const dy = up(dc, XT) + dn(dc, XT, 'g') + G > S * .08 ? up(dc, XT) + dn(dc, XT, 'g') + G : S * .08, y0 = below(dc, iy + dn(dc, XT, info), XT, S * .38);
    let k = T((bt - (y0 - up(dc, XT))) / dy); if (k >= ss.length) k = ss.length; else k = k - 1;
    if (k < 0) k = 0;
    for (let i = 0; i < k; i++) {
      const y1 = ss[i], pr = y1[2] === 1, ln = (i + 1) + '   ' + setShort(t, y1[0], y1[1]) + (pr ? '  PR' : '') + '|' + (i + 1) + '  ' + setMini(t, y1[0], y1[1]) + (pr ? ' PR' : '');
      put(dc, c, y0 + i * dy, XT, ln, T(S * .7), pr ? P.acc : P.fg, false, R0);
    }
    if (k < ss.length) put(dc, c, y0 + k * dy, XT, '+ ' + (ss.length - k) + ' more', S, P.lbl, false, R0);
    return;
  }
  const st = s.st, sf = byInk(dc, [SM, XT], S * .1), sy = S * .15 > up(dc, sf) + S * .1 ? S * .15 : up(dc, sf) + S * .1;
  let stt = '', sc = P.acc;
  if (st === 'saved') stt = 'SAVED'; else if (st === 'sending') { stt = 'SENDING'; sc = P.dim; } else if (st === 'failed') stt = 'NOT SAVED';
  if (stt.length > 0) put(dc, c, sy, sf, stt, S, sc, false, R0);
  else { put(dc, c, sy, XT, 'Sends when the phone is near|Waiting for the phone|Not sent yet', S, P.fg, false, R0); }
  const yb = sy + dn(dc, stt.length > 0 ? sf : XT, 'S');
  // the time, TIME, the three numbers with labels, the heart rate, the records, DONE; TIME, the records, DONE and the heart rate go
  // (in this order) when there is no room
  const v = [String(s.sets), volTxt(s.vol), String(s.exs)], l = ['SETS', 'KG', 'LIFTS'], ht = s.hr ? s.hr.avg + ' avg, ' + s.hr.max + ' max|' + s.hr.avg + ' avg' : 'no heart rate|no HR';
  const tf = topFont(dc, clock(s.dur), [NMI, ME, SM], T(S * .8), S * .16, yb, S * .3);
  for (let lvl = 0; lvl < 5; lvl++) {
    const ty = below(dc, yb, tf, S * .3), tl = lvl < 1, py = lvl < 2 && s.prs > 0, dOn = lvl < 3, hOn = lvl < 4, b0 = dOn ? bt : S * (.5 + R0);
    const ly = below(dc, ty + dn(dc, tf, '0'), XT, S * .395), cb = cols(dc, S, P, v, l, tl ? ly + dn(dc, XT, 'T') : ty + dn(dc, tf, '0'), S * .52, b0, [ME, SM, XT], false);
    const hy = below(dc, cb, XT, S * .69), pry = below(dc, hOn ? hy + dn(dc, XT, 'g') : cb, XT, S * .77);
    if ((cb < 0 || (py ? pry + dn(dc, XT, 'P') : (hOn ? hy + dn(dc, XT, 'g') : cb)) > b0) && lvl < 4) continue;
    txt(dc, c, ty, tf, clock(s.dur), P.fg);
    if (tl) put(dc, c, ly, XT, 'TIME', S, P.lbl, false, R0);
    if (dOn) put(dc, c, dy0, XT, 'DONE', S, P.lbl, false, R0);
    cols(dc, S, P, v, l, tl ? ly + dn(dc, XT, 'T') : ty + dn(dc, tf, '0'), S * .52, b0, [ME, SM, XT], true);
    if (py) put(dc, c, pry, XT, s.prs + ' PR', S, P.acc, false, R0);
    if (!hOn) return;
    const hm = roomC(dc, c, hy, XT, 'g', R0) - S * .07 - 2, h2 = pick(dc, ht, XT, hm, false), hw = dc.getTextWidthInPixels(h2, XT), x0 = c - (hw + S * .07) / 2;
    heart(dc, x0 + S * .02, hy, S * .042, P.hr); putL(dc, x0 + S * .07, hy, XT, h2, S, P.fg, false, R0);
    return;
  }
}
// pairing: the six digits of the code from the phone (UP / DOWN, START or a tap on a digit)
function drawPair(dc, F, S, P) {
  const Q = F.pair, c = S / 2, bw = S * .1, bh = S * .14, gp = S * .018, x0 = c - (6 * bw + 5 * gp) / 2 + bw / 2, G = gap(S);
  const tf = byInk(dc, [SM, XT], S * .1), ty = S * .19; put(dc, c, ty, tf, 'PAIR', S, P.acc, false, R0);
  const hy = below(dc, ty + dn(dc, tf, 'P'), XT, S * .28), m = roomC(dc, c, hy, XT, 'p', R0);
  put(dc, c, hy, XT, alt(dc, 'Code from the phone', 'Phone code', XT, m), S, P.fg, false, R0);
  const df = inPill(dc, '0', [ME, SM, XT], bw - 2, bh);
  for (let i = 0; i < 6; i++) {
    const x = x0 + i * (bw + gp), on = i === Q.i;
    if (on) { dc.setColor(P.acc); dc.fillRoundedRectangle(x - bw / 2, S * .5 - bh / 2, bw, bh, S * .015); }
    else { dc.setColor(P.faint); dc.setPenWidth(2); dc.drawRoundedRectangle(x - bw / 2, S * .5 - bh / 2, bw, bh, S * .015); dc.setPenWidth(1); }
    txt(dc, x, S * .5, df, Q.d[i], on ? P.ink : (i < Q.i ? P.fg : P.dim));
    if (on) { tri(dc, x, S * .5 - bh / 2 - S * .03, S * .022, true, P.acc); tri(dc, x, S * .5 + bh / 2 + S * .03, S * .022, false, P.acc); }
  }
  const st = Q.st === 'sending' ? 'Pairing' : (Q.st === 'fail' ? 'Wrong code' : (Q.i === 5 ? 'START: pair' : 'START: next'));
  const sy = below(dc, S * .5 + bh / 2 + S * .045, XT, S * .72); put(dc, c, sy, XT, st, S, Q.st === 'fail' ? P.acc : P.dim, false, R0);
  const py = below(dc, sy + dn(dc, XT, st), XT, S * .82), pm = roomC(dc, c, py, XT, 'p', R0), pt = alt(dc, 'Phone: Settings > Devices', 'Settings > Devices', XT, pm);
  if (py + dn(dc, XT, pt) <= S * (.5 + R0) && dc.getTextWidthInPixels(pt, XT) <= pm) put(dc, c, py, XT, pt, S, P.dim, false, R0);
}
// 1.13.2: the pause screen (every mode, js/watchflow.js pause): a menu list Resume / Save / Discard (the pills of list(): its model and
// its title are kept, so it costs no more than any menu), the title the sport and the time; Discard asks once: Keep / Discard
function drawPause(dc, F, S, P) {
  const t = clock(pausedTime(F)), sp = (F.rec ? sportName(F) : (F.tr ? 'Trainer' : 'Strength')).toUpperCase(), conf = !!(F.pz && F.pz.conf);
  list(dc, F, S, P, listItems(F), conf ? 'DISCARD ' + sp + '?' : sp + ' ' + t, conf ? 'DISCARD?' : t, true, null, null, []);
}
// run / ride / more: the sport, GPS (or the heart rate), the pages, the route line (UP / DOWN or a tap: RPICK), START
function drawReady(dc, F, S, P) {
  const c = S / 2, G = gap(S), other = F.sp === 'other';
  startHint(dc, S, P);
  dc.setColor(P.acc); dc.fillCircle(c, S * .25, S * .1);
  icon(dc, other ? 'more' : F.sp, c, S * .25, S * .12, P.ink);
  const py = S * .81, ph = S * .13; pill(dc, c, py, S * .42, ph, P.acc); put(dc, c, py, inPill(dc, 'START', [SM, XT], S * .38, ph), 'START', S, P.ink, false, R0);
  const bt = py - ph / 2 - G, nm = sportName(F), nf = fontIn(dc, nm, [LA, ME, SM, XT], T(S * .8), S * .13);
  const ny = below(dc, S * .35, nf, S * .445); put(dc, c, ny, nf, nm, T(S * .8), P.fg, true, R0);
  let yb = ny + dn(dc, nf, nm);
  const gf = byInk(dc, [SM, XT], S * .1), gy = below(dc, yb, gf, S * .565);
  if (other && !GPS_OUT.includes(F.type)) {
    const t = F.hr > 0 ? F.hr + ' bpm' : 'Heart rate', w = S * .07 + dc.getTextWidthInPixels(t, gf), x0 = c - w / 2;
    heart(dc, x0 + S * .025, gy, S * .045, P.hr); putL(dc, x0 + S * .07, gy, gf, t, S, P.fg, false, R0);
  } else {
    const q = F.gps ?? 2, col = q >= 2 ? P.good : (q === 1 ? P.acc : P.lbl), t = q >= 2 ? 'GPS ready' : (q === 1 ? 'GPS weak' : 'GPS search');
    const w = S * .055 + dc.getTextWidthInPixels(t, gf), x0 = c - w / 2;
    dc.setColor(col); dc.fillCircle(x0 + S * .02, gy, S * .02); putL(dc, x0 + S * .055, gy, gf, t, S, col, false, R0);
  }
  yb = gy + dn(dc, gf, 'p');
  const pg = recPages(F), n = pg.filter(p => p !== 'route' && p !== 'map').length, route = pg.includes('route') || pg.includes('map') && !!F.route, mp = !route && pg.includes('map');
  const np = n + (n === 1 ? ' page' : ' pages') + (route ? ' + route' : (mp ? ' + map' : '')), lines = [];
  if (!other) {
    const r = F.routeId && F.routes ? F.routes.find(x => x.id === F.routeId) : null;
    const rt = r ? (F.route ? 'Route: ' + r.name : 'Loading route') : 'No route';
    // the route line first (it can be tapped), the pages line where there is room
    const ry = below(dc, yb, XT, S * .64);
    if (ry + dn(dc, XT, rt) <= bt) {
      const y2 = below(dc, ry + dn(dc, XT, rt), XT, S * .705), m = roomC(dc, c, y2, XT, 'p', R0);
      const pt = dc.getTextWidthInPixels(np + ', edit on phone', XT) <= m ? np + ', edit on phone' : (dc.getTextWidthInPixels(np + ', on phone', XT) <= m ? np + ', on phone' : np);
      const two = y2 + dn(dc, XT, pt) <= bt;
      const y1 = two ? ry : below(dc, yb, XT, S * .67);
      if (two) put(dc, c, y1, XT, pt, T(S * .62), P.lbl, false, R0);
      const yr = two ? y2 : y1; put(dc, c, yr, XT, rt, T(S * .6), r ? P.acc : P.fg, true, R0); LAY.route = yr / S;
    }
  } else {
    const y = below(dc, yb, XT, S * .655), t = n + (n === 1 ? ' data page' : ' data pages');
    if (y + dn(dc, XT, t) <= bt) put(dc, c, y, XT, t, T(S * .62), P.lbl, false, R0);
  }
}
function drawRpick(dc, F, S, P) {
  const l = F.routes; let sub = 'Data pages only';
  if (l && F.sel > 0 && F.sel - 1 < l.length) { const r = l[F.sel - 1], cl = Math.round(r.climb || 0); sub = kmTxt(r.dist || 0) + ' km' + (cl > 0 ? ', ' + cl + ' m up|' + kmTxt(r.dist || 0) + ' km' : ''); }
  list(dc, F, S, P, listItems(F), 'ROUTE', 'ROUTE', false, sub, null, l && !l.length ? [['Send routes from the phone|Send from the phone|From the phone|From phone', P.lbl, false]] : []);
}
function drawRec(dc, F, S, P, now) {
  const R = F.rec; if (!R) return;
  const g = F.seg; if (g && !g.hide) { segScreen(dc, F, S, P, g); return; }
  const pages = recPages(F), n = pages.length, i = R.pg % n;
  // 1.12.: the fuel banner over the page; a page with 5 fields or a widget = the big-number page (bigPage)
  if (F.fuel && now < F.fuel.until) fuelBanner(dc, F, S, P, R);
  else dataPage(dc, F, S, P, pages[i], R, now);
  recRing(dc, S, P, !R.auto); pageDots(dc, S, P, n, i);
}
/** 1.12.2: one screen of the recording (the phone's editor draws its previews with it too): the route page ('route', an older config's
 *  "map"), the map screen ('map': with a route the route page, else the track so far), 6 fields (gridPage), a 5-field one or one with a
 *  graphic (bigPage; a graphic alone: widgetPage), else 1 to 4 fields (drawPage) */
export function dataPage(dc, F, S, P, ids, R, now) {
  if (ids === 'route' || ids === 'map' && F.route) routePage(dc, F, S, P);
  else if (ids === 'map') trackPage(dc, S, P, R);
  else if (ids.length === 6) gridPage(dc, F, S, P, ids, R, now);
  else if (ids.length === 1 && isWidget(ids[0])) widgetPage(dc, F, S, P, ids[0], R);
  else if (bigOn(ids)) bigPage(dc, F, S, P, ids, R, now); else drawPage(dc, S, P, F.sp, ids, R, now);
}
// a data page: [x, value y, label y, value size, max width] per field for 1 to 4 fields between the separators (h rows, v the middle
// line); in each cell the label on top, the value with its unit as big as the cell's room allows (auto pause: the first label says so)
export function drawPage(dc, S, P, sp, ids, R, now) {
  let k = ids.length; const c = S / 2, G = gap(S); if (k === 0) return; if (k > 4) k = 4;
  let L = [[.5, .53, .32, .3, .84]], h = [], v = [], cb = [1];
  if (k === 2) { L = [[.5, .34, .2, .2, .74], [.5, .72, .58, .2, .7]]; h = [.5]; cb = [.5, 1]; }
  else if (k === 3) { L = [[.5, .33, .18, .2, .7], [.29, .7, .575, .14, .37], [.71, .7, .575, .14, .37]]; h = [.48]; v = [.48, .9]; cb = [.48, 1, 1]; }
  else if (k === 4) { L = [[.5, .255, .13, .16, .6], [.29, .5, .405, .13, .37], [.71, .5, .405, .13, .37], [.5, .765, .67, .13, .5]]; h = [.355, .615]; v = [.355, .615]; cb = [.355, .615, .615, 1]; }
  dc.setColor(P.line); dc.setPenWidth(pw(S * .006 > 2 ? S * .006 : 2));
  for (let j = 0; j < h.length; j++) { const y = h[j], q = .25 - (y - .5) * (y - .5), hw = Math.sqrt(q > 0 ? q : 0) * S - S * .05; dc.drawLine(c - hw, y * S, c + hw, y * S); }
  if (v.length === 2) dc.drawLine(c, v[0] * S, c, v[1] * S);
  dc.setPenWidth(1);
  const FS = FIELDS[sp] || FIELDS.other;
  for (let i = 0; i < k; i++) {
    const row = L[i], id = ids[i], x = row[0] * S, px = row[3], mw = T(row[4] * S), small = px < .15, hrt = id === 'hr' && !small, fd = FS[id] || { l: id, u: '' };
    const ct = (i === 0 ? 0 : (k === 4 && i === 3 ? .615 : (k === 4 ? .355 : (k === 1 ? 0 : (k === 2 ? .5 : .48))))) * S, cbt = cb[i] * S;
    const auto = R && R.auto && i === 0, lt = auto ? 'AUTO PAUSE|PAUSED' : fd.l.toUpperCase() + '|' + shortLab(id);
    const ly = row[2] * S > ct + G + up(dc, XT) + (ct === 0 ? S * .06 : 0) ? row[2] * S : ct + G + up(dc, XT) + (ct === 0 ? S * .06 : 0);
    const lm = roomC(dc, x, ly, XT, 'A', R0) - (hrt ? T(S * .05) : 0), lw = mw - (hrt ? T(S * .05) : 0) < lm ? mw - (hrt ? T(S * .05) : 0) : lm, lab = pf(dc, lt, XT, lw, false), lx = x + (hrt ? S * .022 : 0);
    if (auto) { pill(dc, lx, ly, twC(dc, lab, XT) + S * .06, inkH(dc, XT) + 4, P.acc); txt(dc, lx, ly, XT, lab, P.ink); }
    else txt(dc, lx, ly, XT, lab, P.lbl);
    if (hrt) heart(dc, lx - twC(dc, lab, XT) / 2 - S * .035, ly, S * .034, P.hr);
    const top = ly + dn(dc, XT, lab) + G, bot = cbt - G - (cb[i] === 1 ? S * .06 : 0);
    valUnit(dc, x, row[1] * S, R ? fieldText(id, R, now) : FS[id] ? FS[id].demo : '--', small && k > 1 ? '' : fd.u, px, mw, top, bot, P);
  }
}
/** a data field's short label (where the long one does not fit) */
export function shortLab(id) {
  const k = ['lapPace', 'avgPace', 'dist', 'lapDist', 'lapTime', 'hr', 'hrZone', 'cadence', 'power3s', 'power', 'avgPower', 'speed', 'avgSpeed', 'lapPower', 'lapHrMax', 'lapHr', 'lapNo', 'grade', 'batt', 'pmBatt', 'fuel', 'kcal', 'climb',
    'lengths', 'swDist', 'pace100', 'strokeRate', 'restT'],
    v = ['LAP', 'AVG', 'DIST', 'LAP', 'LAP', 'HR', 'ZONE', 'CAD', '3S', 'PWR', 'AVG', 'SPD', 'AVG', 'LAP W', 'MAX HR', 'AVG HR', 'LAP', 'GRADE', 'BATT', 'PM', 'FUEL', 'KCAL', 'UP',
    'LEN', 'DIST', 'PACE', 'SPM', 'REST'];
  const i = k.indexOf(id); return i >= 0 ? v[i] : (FIELDS.run[id] || FIELDS.ride[id] || FIELDS.swim[id] || FIELDS.other[id] || { l: id }).l.toUpperCase();
}
// a value with its unit after it, centred on x, its digits in the rows top..bot (near y), kept inside max and the circle: the value
// shrinks, the unit goes first; the unit on the value's baseline
function valUnit(dc, x, y, v, u, px, max, top, bot, P) { valIn(dc, x, y, v, u, valFonts(px, isNum(v)).concat([LA, ME, SM, XT]), max, top, bot, P, true); }
/** 1.12.1: valUnit with the fonts given (big to small); draw false = only the font it would take (bigPair: two numbers in one size) */
/** 1.13.3 (Draw.mc gMx): the choice (font, line, the unit's room, the value's width) kept by the value's shape, the unit, the fonts and
 *  the room (MX): a value whose digits change costs one measurement (its width in the font kept: another width = chosen again) */
function valIn(dc, x, y, v, u, fonts, max, top, bot, P, draw) {
  const uf = XT, key = 'v#' + shape(v) + '#' + u + '#' + fonts[0] + '#' + fonts.length + '#' + x + '#' + y + '#' + max + '#' + top + '#' + bot;
  if (FM.k !== dcKey(dc)) cacheFor(dc);
  let q = MX.m.get(key);
  if (q && dc.getTextWidthInPixels(v, q[0]) !== q[3]) q = null;
  if (q) { if (!draw) return q[0]; valDraw(dc, x, v, u, q, P); return q[0]; }
  let uw = u.length > 0 ? dc.getTextWidthInPixels(u, uf) + 4 : 0, f = fonts[fonts.length - 1], vw = 0, found = false, yy = y;
  for (let pass = 0; pass < 2 && !found; pass++) {
    if (pass === 1) uw = 0;
    for (let i = 0; i < fonts.length && !found; i++) {
      const g = fonts[i], vu = uw > 0 ? v + u : v, hi = up(dc, g) + dn(dc, g, vu); if (hi > bot - top) continue;
      let yi = y; if (yi - up(dc, g) < top) yi = top + up(dc, g); if (yi + dn(dc, g, vu) > bot) yi = bot - dn(dc, g, vu);
      const m = roomC(dc, x, yi, g, vu, R0); vw = dc.getTextWidthInPixels(v, g);
      if (vw + uw <= (max < m ? max : m)) { f = g; found = true; yy = yi; }
    }
  }
  if (!found) { uw = 0; f = fonts[fonts.length - 1]; vw = dc.getTextWidthInPixels(v, f); yy = (top + bot) / 2; }
  q = [f, yy, uw, vw]; if (MX.m.size >= MX_MAX) MX.m = new Map(); MX.m.set(key, q);
  if (draw) valDraw(dc, x, v, u, q, P);
  return f;
}
/** valIn's drawing: the value in q's font on its line ([font, y, the unit's room, the value's width]), the unit small on its baseline */
function valDraw(dc, x, v, u, q, P) {
  const f = q[0], yy = q[1], uw = q[2], vw = q[3], x0 = x - (vw + uw) / 2;
  txtL(dc, x0, yy, f, v, P.fg);
  if (uw > 0) { const m = fm(dc, f), n = fm(dc, XT), base = yy - m[3] / 2 + m[4]; txtL(dc, x0 + vw + 4, base - n[4] + n[3] / 2, XT, u, P.lbl); }
}
// page dots on the left edge, where the UP / DOWN buttons are, the first page on top
export function pageDots(dc, S, P, n, i) {
  if (n < 2) return; const r = S / 2 - S * .035, a0 = 180 + (n - 1) * 5;
  for (let k = 0; k < n; k++) { const a = (a0 - k * 10) * Math.PI / 180, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r; dc.setColor(k === i ? P.acc : P.dim); dc.fillCircle(x, y, S * (k === i ? .016 : .011)); }
}
export function recRing(dc, S, P, on) { dc.setColor(on ? P.acc : P.dim); dc.setPenWidth(pw(S * .024)); dc.drawArc(S / 2, S / 2, S / 2 - T(S * .012), ARC_CW, 120, 60); dc.setPenWidth(1); }
/** three numbers with labels in a row below yb (not above y0): one font for the three (the largest whose row fits the circle and the
 *  room to bot), the labels under them; where no font fits, one line per number; returns the ink bottom, or -1 when it does not fit */
function cols(dc, S, P, v, l, yb, y0, bot, fonts, draw) {
  const G = gap(S), c = S / 2;
  for (let i = 0; i < fonts.length; i++) {
    const f = fonts[i], y = below(dc, yb, f, y0), ly = below(dc, y + dn(dc, f, '0'), XT, 0), b = ly + dn(dc, XT, 'G');
    if (b > bot) continue;
    const dx = colDx(dc, S, v, l, f, y, ly, S * .03); if (dx < 0) continue;
    if (draw) for (let j = 0; j < 3; j++) { const x = c + (j - 1) * dx; txt(dc, x, y, f, v[j], P.fg); txt(dc, x, ly, XT, l[j], P.lbl); }
    return b;
  }
  // the last resort (font size setting): one line per number, "1250 AVG W"
  let y = below(dc, yb, XT, y0), b = -1;
  for (let j = 0; j < 3; j++) {
    if (v[j].length === 0 && l[j].length === 0) continue; // 27.11.4: an empty column (two numbers) is no line
    const wv = dc.getTextWidthInPixels(v[j], XT), sp = S * .025, wl = dc.getTextWidthInPixels(l[j], XT), bb = y + dn(dc, XT, 'G');
    if (bb > bot || wv + sp + wl > roomC(dc, c, y, XT, 'G', R0)) return -1;
    if (draw) { const x0 = c - (wv + sp + wl) / 2; txtL(dc, x0, y, XT, v[j], P.fg); txtL(dc, x0 + wv + sp, y, XT, l[j], P.lbl); }
    b = bb; y = below(dc, bb, XT, 0);
  }
  return b;
}
/** the distance of three columns (0.23 S, more where wide texts need it) with the values v in font f at y and the labels l at ly: the outer ones inside the
 *  circle, none touching the next; -1 when they do not fit */
export function colDx(dc, S, v, l, f, y, ly, pad) {
  const key = 'c#' + shape(v[0]) + '#' + shape(v[1]) + '#' + shape(v[2]) + '#' + l[0] + '#' + l[1] + '#' + l[2] + '#' + f + '#' + y + '#' + ly + '#' + pad, q = MX.m.get(key); // 1.13.3: kept (MX)
  if (q != null) return q;
  let w = 0;
  for (let j = 0; j < 3; j++) { const a = dc.getTextWidthInPixels(v[j], f), b = dc.getTextWidthInPixels(l[j], XT); if (a > w) w = a; if (b > w) w = b; }
  const h1 = half(S, y - up(dc, f), y + dn(dc, f, '0'), R0), h2 = half(S, ly - up(dc, XT), ly + dn(dc, XT, 'G'), R0), hw = h1 < h2 ? h1 : h2;
  const need = w + gap(S) + pad, want = S * .23 > need ? S * .23 : need; let dx = hw - w / 2; if (dx > want) dx = want;
  if (dx < need) dx = -1;
  if (MX.m.size >= MX_MAX) MX.m = new Map(); MX.m.set(key, dx);
  return dx;
}
function drawRsum(dc, F, S, P) {
  const s = F.rsum; if (!s) return;
  const sp = s.sp, t = s.t, d = s.d, kc = Math.round(s.kcal || 0);
  const v = [kmTxt(d), '', ''], l = ['KM', '', ''];
  if (sp === 'ride') { v[1] = (t > 0 ? d / t * 3.6 : 0).toFixed(1); l[1] = 'KM/H'; v[2] = String(Math.round(s.avgPw || 0)); l[2] = 'AVG W'; }
  else if (sp === 'run') { v[1] = pace(t, d); l[1] = '/KM'; v[2] = String(kc); l[2] = 'KCAL'; }
  else { v[1] = String(kc); l[1] = 'KCAL'; v[2] = String(s.laps | 0); l[2] = 'LAPS'; }
  sumBody(dc, S, P, 'SAVED', t, v, l, sp === 'other' ? labelOf(s.type) : HOME[sp], 'DONE');
}
/** 1.13.5 (Draw.mc sumBody): the run / ride summary's layout, also the history's entry: the head (orange), the time, three numbers with
 *  labels, the name (orange), the foot. TIME goes first, then the foot, then the time gets smaller, then the name goes */
function sumBody(dc, S, P, head, t, v, l, nm, foot) {
  const c = S / 2;
  const sf = byInk(dc, [SM, XT], S * .1), sy = S * .16 > up(dc, sf) + S * .1 ? S * .16 : up(dc, sf) + S * .1; put(dc, c, sy, sf, head, S, P.acc, false, R0);
  const dy = S * .87, bt = dy - up(dc, XT) - gap(S), ct = clock(t);
  for (let lvl = 0; lvl < 4; lvl++) {
    const tl = lvl < 1, dn0 = lvl < 2, nmOn = lvl < 3, tf = topFont(dc, ct, lvl < 2 ? [NME, NMI, ME] : [NMI, ME, SM], T(S * .8), lvl < 2 ? S * .2 : S * .12, sy + dn(dc, sf, 'S'), S * .33);
    const ty = below(dc, sy + dn(dc, sf, 'S'), tf, S * .33), ly = below(dc, ty + dn(dc, tf, '0'), XT, S * .435), lim = dn0 ? bt : S * (.5 + R0);
    const cy0 = tl ? ly + dn(dc, XT, 'T') : ty + dn(dc, tf, '0'), cb = cols(dc, S, P, v, l, cy0, S * .52, lim, [ME, SM, XT], false);
    const nf = byInk(dc, [SM, XT], S * .1), ny = below(dc, cb, nf, S * .76);
    if ((cb < 0 || (nmOn && ny + dn(dc, nf, nm) > lim)) && lvl < 3) continue;
    txt(dc, c, ty, tf, ct, P.fg);
    if (tl) put(dc, c, ly, XT, 'TIME', S, P.lbl, false, R0);
    cols(dc, S, P, v, l, cy0, S * .52, lim, [ME, SM, XT], true);
    if (!nmOn) return;
    put(dc, c, ny, nf, nm, T(S * .6), P.acc, true, R0);
    if (dn0) put(dc, c, dy, XT, foot, S, P.lbl, false, R0);
    return;
  }
}
/* ---- 1.13.5: the history (js/watchflow.js histAdd): the list (the sport, the day, time and distance / key number of the row in the
 *      centre) and one entry in the summary's layout (its day and time on top, SENT / SAVED at the foot) ---- */
function drawHist(dc, F, S, P) {
  const h = F.hist, n = h.length, sub = n > 0 ? histSub(h[F.sel < n ? F.sel : n - 1]) : null;
  list(dc, F, S, P, listItems(F), 'HISTORY', 'HISTORY', false, sub, null, []);
}
function drawHdet(dc, F, S, P) {
  const h = F.hist, n = h.length; if (n === 0) return;
  const e = h[F.hi < n ? F.hi : n - 1], k = e[H_K], hr = e[H_HR] > 0 ? String(e[H_HR]) : '--';
  const v = [hr, '', ''], l = ['AVG HR', '', ''];
  if (k === 'run') { v[0] = kmTxt(e[H_D]); l[0] = 'KM'; v[1] = pace(e[H_T], e[H_D]); l[1] = '/KM'; v[2] = hr; l[2] = 'AVG HR'; }
  else if (k === 'ride') { v[0] = kmTxt(e[H_D]); l[0] = 'KM'; v[1] = String(e[H_PW]); l[1] = 'AVG W'; v[2] = hr; l[2] = 'AVG HR'; }
  else if (k === 'trainer' && e[H_D] > 0) { v[0] = kmTxt(e[H_D]); l[0] = 'KM'; v[1] = String(e[H_PW]); l[1] = 'AVG W'; v[2] = hr; l[2] = 'AVG HR'; } // 1.15.0: a route ride; 1.15.2: every ride with power
  else if (k === 'trainer') { v[0] = String(e[H_PW]); l[0] = 'AVG W'; v[1] = e[H_NP] > 0 ? String(e[H_NP]) : '--'; l[1] = 'NP'; v[2] = hr; l[2] = 'AVG HR'; }
  else if (k === 'kraft') { v[0] = String(e[H_SETS]); l[0] = 'SETS'; v[1] = String(e[H_LAPS]); l[1] = 'EXERCISES'; v[2] = hr; l[2] = 'AVG HR'; }
  else { v[1] = e[H_HX] > 0 ? String(e[H_HX]) : '--'; l[1] = 'MAX HR'; v[2] = String(e[H_KC]); l[2] = 'KCAL'; }
  sumBody(dc, S, P, histWhen(e[H_LT]), e[H_T], v, l, k === 'trainer' && e[H_N].length > 0 ? e[H_N] : histLab(e), e[H_UP] === 1 ? 'SENT' : 'SAVED');
}
/* ---- 23.11.: the indoor trainer ---- */
// the trainers nearby (FTMS first) while searching, else the state of the one chosen with START to ride
function drawTScan(dc, F, S, P) {
  const L = F.link, v = shown(L), c = S / 2, G = gap(S);
  if (v === 'scan' || v === 'off') {
    const n = L.list.length;
    if (n > 0) { list(dc, F, S, P, listItems(F), 'INDOOR TRAINER', 'TRAINER', false, tscanSub(F, F.sel), 'Searching, START connects|Searching', []); return; }
    const tt = alt(dc, 'INDOOR TRAINER', 'TRAINER', XT, roomC(dc, c, S * .12, XT, 'I', R0)); put(dc, c, S * .12, XT, tt, S, P.dim, false, R0);
    dc.setColor(P.acc); dc.fillCircle(c, S * .3, S * .07); icon(dc, 'trainer', c, S * .3, S * .085, P.ink);
    const f = byInk(dc, [ME, SM, XT], S * .12), y = below(dc, S * .37, f, S * .45); put(dc, c, y, f, 'Searching', S, P.fg, false, R0);
    const y1 = below(dc, y + dn(dc, f, 'g'), XT, S * .56); put(dc, c, y1, XT, 'Pedal a few turns', S, P.lbl, false, R0);
    const y2 = below(dc, y1 + dn(dc, XT, 'P'), XT, S * .62), m = roomC(dc, c, y2, XT, 'k', R0);
    put(dc, c, y2, XT, alt(dc, 'to wake the trainer', 'to wake it up', XT, m), S, P.lbl, false, R0);
    if (tSkipOn(F)) skipPill(dc, S, P, 'SKIP'); // 1.12.: START = a ride without a trainer (1.15.0: not on a route)
    return;
  }
  dc.setColor(P.acc); dc.fillCircle(c, S * .24, S * .1); icon(dc, 'trainer', c, S * .24, S * .12, P.ink);
  let a = '', col = P.fg, b = '', d = '';
  if (v === 'conn') { a = 'Connecting'; b = 'Taking control'; }
  else if (v === 'ready') { a = 'Connected'; col = P.good; b = F.tw === T_ROUTE ? (L.ctl ? 'Gradient ready' : 'Power only, no gradient|Power only') : (L.ctl ? 'ERG ready' : 'Power only, no ERG|Power only'); }
  const tw = F.tw, nm = tw !== -1 && (v === 'conn' || v === 'ready'); // 27.11.: the choice made while connecting (TPICK), START rides it; 1.12.: today's workout
  if (nm) d = tw > 0 && tw <= rides(F).length ? rides(F)[tw - 1].n : (tw === T_ROUTE && F.prof ? F.prof.name : 'Free ride (ERG)');
  else if (v === 'refused') { a = 'Refuses control'; col = P.bad; b = 'Another app controls it.|Another app has it.|App in use'; d = 'Close it, or ride without ERG|Or ride without ERG|Or ride, no ERG'; }
  else if (v === 'lost') { a = 'Lost, reconnecting|Lost'; col = P.bad; b = 'Keeps trying'; }
  const start = v === 'ready' || v === 'refused', py = S * .81, ph = S * .13;
  let bt = 0;
  if (start) { startHint(dc, S, P); pill(dc, c, py, S * .42, ph, P.acc); put(dc, c, py, inPill(dc, 'START', [SM, XT], S * .38, ph), 'START', S, P.ink, false, R0); bt = py - ph / 2 - G; }
  else { const by = S * .82; put(dc, c, by, XT, 'BACK: the list', S, P.lbl, false, R0); bt = by - up(dc, XT) - G; }
  const ln = nickOf(F, L.name); // 1.15.1
  const nf = byInk(dc, [SM, XT], S * .1), ny = below(dc, S * .34, nf, S * .4); put(dc, c, ny, nf, ln, T(S * .74), P.fg, true, R0);
  const a0 = a.split('|')[0], af = topFont(dc, a0, [ME, SM, XT], T(S * .8), S * .13, ny + dn(dc, nf, ln), S * .52), ay = below(dc, ny + dn(dc, nf, ln), af, S * .52);
  put(dc, c, ay, af, a, T(S * .8), col, false, R0); let yb = ay + dn(dc, af, a0);
  const lines = [b, d];
  for (let i = 0; i < 2; i++) {
    if (lines[i].length === 0) continue;
    const y = below(dc, yb, XT, S * (i === 0 ? .61 : .675)), m = roomC(dc, c, y, XT, 'g', R0), t = pick(dc, lines[i], XT, m < T(S * .74) ? m : T(S * .74), false);
    if (y + dn(dc, XT, t) > bt) break;
    put(dc, c, y, XT, t, T(S * .74), i === 0 ? P.fg : (nm ? P.acc : P.lbl), i === 1 && nm, R0); yb = y + dn(dc, XT, t);
  }
}
// 27.11.2: the heart rate step: the heart, Searching (where a strap is paired) or Connected with the value, NEXT (27.11.7: the choice follows) / SKIP
function drawTHr(dc, F, S, P, now) {
  const c = S / 2, on = hrOn(F, now), w = T(S * .74);
  put(dc, c, S * .12, XT, 'HEART RATE|HR', S, P.dim, false, R0);
  dc.setColor(on ? P.hr : P.faint); dc.fillCircle(c, S * .3, S * .09); heart(dc, c, S * .3, S * .1, on ? P.ink : P.fg);
  const a = on ? 'Connected' : 'Searching', f = byInk(dc, [ME, SM, XT], S * .12), y = below(dc, S * .39, f, S * .47); put(dc, c, y, f, a, S, on ? P.good : P.fg, false, R0);
  const b = on ? F.hr + ' bpm' : 'Strap: watch menu, Sensors|Pair it in Sensors|In Sensors', y1 = below(dc, y + dn(dc, f, 'g'), XT, S * .58);
  put(dc, c, y1, XT, b, w, on ? P.fg : P.lbl, false, R0);
  if (!on) { const y2 = below(dc, y1 + dn(dc, XT, 'g'), XT, S * .65); put(dc, c, y2, XT, 'or ride without', w, P.lbl, false, R0); }
  const py = S * .81, ph = S * .13, t = on ? 'NEXT' : 'SKIP';
  startHint(dc, S, P); pill(dc, c, py, S * .42, ph, P.acc); put(dc, c, py, inPill(dc, t, [SM, XT], S * .38, ph), t, S, P.ink, false, R0);
}
// 27.11.2: two small marks at the very top of the ride: the trainer (green connected, white without control, red lost) and the heart
// (red while a heart rate comes, grey without)
function linkMarks(dc, F, S, P, now, y) { // 1.14.0: at y (a workout's first page: inside its rings)
  const v = shown(F.link);
  icon(dc, 'trainer', S / 2 - S * .04, y, S * .045, v === 'ready' ? P.good : (v === 'refused' ? P.fg : P.bad));
  heart(dc, S / 2 + S * .04, y, S * .036, hrOn(F, now) ? P.hr : P.dim);
}
const avgPw = R => R.t ? Math.round(R.pwSum / R.t) : 0;
// 28.11. (27.11.3): the ride's pages (tPages: the target page first, then the phone's choice of workout, body, stats), the edge ring, the dots
// and the trainer / heart marks on every page
function drawTRec(dc, F, S, P, now, ui) {
  const R = F.tr; if (!R) return;
  const pg = tPages(F), n = pg.length, id = pg[R.pg % n], W = F.wk, wn = id === 'target' && W != null && W.i < W.dur.length; // 1.14.0: a workout's first page: trNow
  if (cardOn(F, now)) { trCard(dc, F, S, P); return; } // 1.14.5: a round just started: what comes now, over every page
  if (id === 'watts') { trWatts(dc, F, S, P, now, n, R.pg % n); return; } // 1.14.0: the dial (its own dots and marks)
  if (!wn) trRing(dc, F, S, P, n, id === 'wk');
  pageDots(dc, S, P, n, R.pg % n); linkMarks(dc, F, S, P, now, wn ? S * .125 : S * .046);
  if (wn) trNow(dc, F, S, P, now, n);
  else if (id === 'wk' && F.wk) trWork(dc, F, S, P, now);
  else if (id === 'skip' && F.wk) trSkip(dc, F, S, P);
  else if (id === 'body') trBody(dc, F, S, P, now);
  else if (id === 'stats') trStats(dc, S, P, R, F.rr);
  else if (id === 'dist') trDist(dc, S, P, R); // 1.15.2
  else if (id === 'route') trRoute(dc, F, S, P, now); // 1.15.0
  else if (id === 'prof') trProf(dc, F, S, P);
  else if (id === 'supp') trSupp(dc, F, S, P);
  else trTarget(dc, F, S, P, now, ui);
}
// 28.11.: the step kinds' colours, the workout builder's (js/myworkouts.js STEP_TYPES): work = the accent (orange), warm-up yellow,
// cool-down blue, recovery / rest green (MIP: the 64-colour palette's nearest)
function kindCol(P, k) { return k === 1 ? P.acc : (k === 2 ? P.wWarm : (k === 3 ? P.wCool : P.wRec)); }
// a band on the bezel from p0 to p1 degrees clockwise from 12 o'clock, in pieces of at most 180 degrees (none under 1: an arc from a
// degree to itself would be a whole circle), the page dots' gap (ga degrees each side of 9 o'clock) left out
function arcP(dc, S, col, p0, p1, ga) { arcR(dc, S, col, p0, p1, ga, S / 2 - T(S * .01), pw(S * .02)); }
// 1.14.0: arcP at radius r with the pen p (the workout's first page: its bezel ring and the reps' segments)
function arcR(dc, S, col, p0, p1, ga, r, p) {
  const c = S / 2;
  dc.setColor(col); dc.setPenWidth(p);
  const cuts = ga > 0 ? [[p0, p1 < 270 - ga ? p1 : 270 - ga], [p0 > 270 + ga ? p0 : 270 + ga, p1]] : [[p0, p1]];
  for (let j = 0; j < cuts.length; j++) {
    let a = cuts[j][0]; const b = cuts[j][1];
    while (b - a >= 1) {
      const e = b - a > 180 ? a + 180 : b, d0 = T(90 - a + 720) % 360, d1 = T(90 - e + 720) % 360;
      if (d0 !== d1) dc.drawArc(c, c, r, ARC_CW, d0, d1);
      a = e;
    }
  }
  dc.setPenWidth(1);
}
// 28.11. (the owner: "a progress bar along the edge that runs down like a timer"): in a workout the time left as a band that ends at 12
// o'clock and shrinks from its front, in the step kinds' colours (grey while paused) over a faint track: whole = the whole workout (its
// steps still to come), else the step now. A free ride has nothing to count down: the short recording arc at the top, as on a run.
function trRing(dc, F, S, P, n, whole) {
  const R = F.tr, W = F.wk;
  if (!W || W.i >= W.dur.length) { recRing(dc, S, P, R.st === 'run'); return; }
  const ga = n > 1 ? (n - 1) * 5 + 6 : 0, run = R.st === 'run';
  arcP(dc, S, P.faint, 0, 360, ga);
  if (!whole) { const d = W.dur[W.i], lf = wkLeft(W, R.t); arcP(dc, S, run ? kindCol(P, W.kd[W.i]) : P.dim, 360 - 360.0 * lf / d, 360, ga); return; }
  const k0 = 360.0 / W.tot; let s = W.s0 + W.skp, from = (R.t + W.skp) * k0, col = -1; // 1.13.1: the workout's clock = the ride's + the seconds skipped
  for (let k = W.i; k < W.dur.length; k++) {
    const ck = run ? kindCol(P, W.kd[k]) : P.dim;
    if (ck !== col) { if (col >= 0) arcP(dc, S, col, from, s * k0, ga); col = ck; from = s * k0 > from ? s * k0 : from; }
    s += W.dur[k];
  }
  if (col >= 0) arcP(dc, S, col, from, 360, ga);
}
// 1.14.0 (the owner 08.12.: "no buttons, areas"): the watt page is a dial. The round screen is four quarters, the touch areas themselves
// (FlowDelegate.wattQ: by quadrant, nothing in the middle), filled out to the edge, a thin ink cross between them, in four greys (P.wq: the
// minus side darker, the plus side lighter, the 5 W quarter a little stronger than the 1 W one; a MIP watch has two greys between black and
// white, so there the two minus quarters share one grey and the two plus quarters the other, the labels ink on the light one, P.wqt).
// Each quarter is one filled polygon (an annulus sector: WQ_N points on the outer edge, WQ_N on the disc's edge); the label (-5 +5 -1 +1)
// big, towards the outer corner. The pressed quarter turns orange for that second. In the middle an ink disc (WQ_R of the screen) holds the
// trainer / heart marks, the watts ridden (largest) and TARGET; the page dots sit on an ink notch at 9 o'clock.
export const WQ_T = ['-5', '+5', '-1', '+1'], WQ_R = .28, WQ_N = 13, WQ_L = .275;
/** the outline of quarter q (0 top left, 1 top right, 2 bottom left, 3 bottom right): [[x, y]] whole pixels, the cross gap g px wide */
export function wqPoly(S, q, g) {
  const c = S / 2, sx = q % 2 === 1 ? 1 : -1, sy = q < 2 ? -1 : 1, ox = sx * g / 2, oy = sy * g / 2, a0 = [180, 270, 90, 0][q], ro = S / 2 + 2, rd = S * WQ_R + g, out = [], inn = [];
  for (let k = 0; k < WQ_N; k++) { const a = (a0 + k * 90.0 / (WQ_N - 1)) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
    out.push([ri(c + ox + cs * ro), ri(c + oy + sn * ro)]); inn.push([ri(c + ox + cs * rd), ri(c + oy + sn * rd)]); }
  return out.concat(inn.reverse());
}
function trWatts(dc, F, S, P, now, n, pg) {
  const R = F.tr, c = S / 2, G = gap(S), W = F.wk, g = pw(S * .016), lf = byInk(dc, [LA, ME, SM, XT], S * .1);
  for (let q = 0; q < 4; q++) {
    const on = R.wq === q && R.wqT === Math.floor(now), x = c + (q % 2 === 1 ? 1 : -1) * S * WQ_L, y = c + (q < 2 ? -1 : 1) * S * WQ_L;
    dc.setColor(on ? P.acc : P.wq[q]); dc.fillPolygon(wqPoly(S, q, g));
    txt(dc, x, y, lf, WQ_T[q], on ? P.ink : P.wqt[q]);
  }
  if (n > 1) { const h = S * ((n - 1) * .082 + .07); dc.setColor(P.ink); dc.fillRoundedRectangle(-S * .04, c - h / 2, S * .1, h, S * .03); pageDots(dc, S, P, n, pg); } // the notch for the dots
  linkMarks(dc, F, S, P, now, c - S * .19);
  const aj = W ? wkAdj(W) : 0, ajt = (aj > 0 ? '+' : '-') + Math.abs(aj) + ' W', tg = R.tgt + ' W';
  const tl = 'TARGET ' + tg + (aj !== 0 ? ', ' + ajt + '|TGT ' + tg + ' ' + ajt + '|' + tg + ' ' + ajt + '|' + tg : '|TGT ' + tg + '|' + tg), ty = c + S * .12;
  put(dc, c, ty, XT, tl, T(S * .5), P.lbl, false, WQ_R);
  const top = c - S * .19 + S * .03 + G, bot = ty - up(dc, XT) - 2 * G, pv = String(tLive(F.link, now).pw);
  const gf = numIn(dc, [pv], [NTH, NHO, NME, NMI], [T(S * .44)], [c], top, bot, WQ_R - .02);
  txt(dc, c, numY(dc, gf, top, bot), gf, pv, P.fg);
}
// 1.14.0 (the owner: "the time left in the interval and how many reps / sets are left, at one glance; the watts need not be huge"): a
// workout's first page. The bezel: the step now counting down (full at 12 o'clock, it empties clockwise; orange in a work step, grey in
// the others, grey while paused) over a dark track; inside it one segment per rep of the set now (done paper, now orange, to come dark
// grey; the rest between sets: the sets; outside repeats: the workout's entries, wkCount); the counter on top, the time left in the step
// the biggest number, the watts ridden with "/ target" (orange when more than 5 % off), heart rate left, cadence right, what comes next
// at the bottom. No buttons (the watt page has them). A free ride keeps trTarget
function trNow(dc, F, S, P, now, n) {
  const R = F.tr, W = F.wk, L = F.link, c = S / 2, G = gap(S), i = W.i, run = R.st === 'run', ga = n > 1 ? (n - 1) * 5 + 6 : 0, rn = .42;
  const bw = pw(S * .036), br = S / 2 - bw / 2, lf = wkLeft(W, R.t);
  arcR(dc, S, P.faint, 0, 360, ga, br, bw);
  arcR(dc, S, run && W.hard[i] ? P.acc : P.dim, 360 - 360.0 * lf / W.dur[i], 360, ga, br, bw);
  const p = wkPos(W, i), sw = pw(S * .016), sr = br - bw / 2 - G - sw / 2;
  let m = W.topN, k = W.top[i];
  if (p[0] >= 0) { m = p[1]; k = p[0]; } else if (p[2] >= 0) { m = p[3]; k = p[2]; }
  const sa = 360.0 / m, sg = sa > 6 ? 2.5 : 0;
  for (let j = 0; j < m; j++) arcR(dc, S, j < k ? P.fg : (j === k ? P.acc : P.faint), j * sa + sg, (j + 1) * sa - sg, ga, sr, sw);
  // the counter, the time left
  const cy = S * .235;
  put(dc, c, cy, XT, wkCount(W), T(S * .7), W.hard[i] ? P.acc : P.lbl, false, rn);
  // from the bottom up (a larger font size setting squeezes the time, never the lines under it): what comes next, heart rate and
  // cadence, the watts; the time left in the room above them
  const pv = tLive(L, now).pw, ps = String(pv), ts = ' / ' + R.tgt, off = run && R.tgt > 0 && Math.abs(pv - R.tgt) * 20 > R.tgt;
  const wf = fontIn(dc, ps, [ME, SM, XT], T(S * .4), S * .12), ny = S * .8, by = above(dc, ny - up(dc, XT), SM, '0', S), wy = above(dc, by - up(dc, SM), wf, '0', S);
  const tl = clock(lf), top = cy + dn(dc, XT, 'S') + G, bot = wy - up(dc, wf) - 2 * G;
  const tf = numIn(dc, [tl], [NTH, NHO, NME, NMI], [T(S * .7)], [c], top, bot, rn);
  txt(dc, c, numY(dc, tf, top, bot), tf, tl, P.fg);
  // the watts ridden and the target: one line, centred together
  const w1 = dc.getTextWidthInPixels(ps, wf), w2 = dc.getTextWidthInPixels(ts, XT), x0 = c - (w1 + w2) / 2;
  txtL(dc, x0, wy, wf, ps, off ? P.acc : P.fg); txtL(dc, x0 + w1, wy + dn(dc, wf, '0') - dn(dc, XT, '0'), XT, ts, P.lbl);
  // heart rate left, cadence right: each centred as a unit (the heart and its number; the number and RPM where it fits)
  const dx = S * .15, hs = F.hr > 0 ? String(F.hr) : '--', cs = hasCad(L, now) ? String(tLive(L, now).cad) : '--';
  const wl = S * .05 + dc.getTextWidthInPixels(hs, SM), xl = c - dx - wl / 2;
  heart(dc, xl + S * .018, by, S * .03, hrOn(F, now) ? P.hr : P.dim); txtL(dc, xl + S * .05, by, SM, hs, P.fg);
  const wc = dc.getTextWidthInPixels(cs, SM), wr = wc + S * .01 + dc.getTextWidthInPixels('RPM', XT), lim = c + half(S, by - up(dc, SM), by + dn(dc, SM, '0'), rn);
  if (c + dx + wr / 2 <= lim && c + dx - wr / 2 >= xl + wl + G) { const xr = c + dx - wr / 2; txtL(dc, xr, by, SM, cs, P.fg); txtL(dc, xr + wc + S * .01, by + dn(dc, SM, '0') - dn(dc, XT, '0'), XT, 'RPM', P.lbl); }
  else txt(dc, c + dx, by, SM, cs, P.fg);
  // what comes next
  const nw = i + 1 < W.dur.length;
  let nx = 'LAST STEP|LAST';
  if (wkLastRep(W)) nx = 'LAST REP|LAST';
  else if (nw) { const d = clock(W.dur[i + 1]), l = W.kd[i + 1] === WK_COOL ? 'COOL-DOWN' : (W.lab[i + 1].length > 0 ? W.lab[i + 1].toUpperCase() : (W.hard[i + 1] ? 'WORK' : 'EASY')); nx = 'NEXT ' + d + ' ' + l + '|' + d + ' ' + l + '|NEXT ' + d + '|' + d; }
  put(dc, c, ny, XT, nx, T(S * .7), P.lbl, false, rn);
}
// 1.14.5 (the owner 22.12.: at the start of a round he wants to know what comes): the round's card, CARD_S s from a step's start over the
// whole page (cardOn; any key, tap or swipe puts it away and still acts). The bezel: the step counting down as on trNow (orange in work,
// grey otherwise); the title (ROUND 7 OF 13, LAST ROUND, RECOVER, WARM-UP ...) orange in work; the step's time the biggest; its watts;
// under them what follows (then 0:15, 125 W / next: round 8 of 13) grey. The regular first page shows the round small and the target
// as "/ 370": the card says it in large type
function trCard(dc, F, S, P) {
  const R = F.tr, W = F.wk, i = W.i, c = S / 2, G = gap(S), q = roundCard(W, i), work = q[4] === RK_WORK || q[4] === RK_LAST, rn = .44;
  const bw = pw(S * .036), br = S / 2 - bw / 2;
  arcR(dc, S, P.faint, 0, 360, 0, br, bw);
  arcR(dc, S, work ? P.acc : P.dim, 360 - 360.0 * wkLeft(W, R.t) / W.dur[i], 360, 0, br, bw);
  const ty = S * .26, tf = fontIn(dc, q[0].split('|').at(-1), [LA, ME, SM, XT], roomC(dc, c, ty, ME, 'W', rn), S * .12); // the largest font for the shortest variant (put takes the longest that fits it)
  put(dc, c, ty, tf, q[0], T(S * .76), work ? P.acc : P.fg, false, rn);
  const uy = S * .79; put(dc, c, uy, XT, q[3], T(S * .66), P.lbl, false, rn);
  const wf = fontIn(dc, q[2], [LA, ME, SM, XT], T(S * .66), S * .11), wy = above(dc, uy - up(dc, XT), wf, 'W', S * .67);
  put(dc, c, wy, wf, q[2], T(S * .7), P.fg, false, rn);
  const top = ty + dn(dc, tf, 'W') + 2 * G, bot = wy - up(dc, wf) - 2 * G;
  const nf = numIn(dc, [q[1]], [NTH, NHO, NME, NMI], [T(S * .7)], [c], top, bot, rn);
  txt(dc, c, numY(dc, nf, top, bot), nf, q[1], P.fg);
}
// 1.14.5: a line marked for CARD_S s after the rest (markOn): its text in ink on an orange band, the band as wide as the text that fits
function markTxt(dc, x, y, f, t, w, P, u) {
  const S = dc.getWidth(), G = gap(S), m = roomC(dc, x, y, f, t, R0) - T(S * .06), v = pf(dc, t, f, w < m ? w : m, u), tw = dc.getTextWidthInPixels(v, f) + T(S * .05);
  dc.setColor(P.acc); dc.fillRoundedRectangle(x - tw / 2, y - up(dc, f) - G, tw, up(dc, f) + dn(dc, f, v) + 2 * G, S * .02);
  txt(dc, x, y, f, v, P.ink);
}
// the target page, the overview (the owner: "one sheet with everything"): the time left in the step (a free ride: the ride's time) with the
// ring, the step's label (a ramp: "WARM-UP 100 TO 180 W"), the target big (1.14.0: no - / + here, the watt page has them), the offset under it
// (only when there is one), the trainer's power, cadence and heart rate, the next step (a free ride: the average). gT0 .. gT1: the target's
// zone (the taps on - / + / the target, the wheel)
function trTarget(dc, F, S, P, now, ui) {
  const R = F.tr, L = F.link, v = shown(L), c = S / 2, G = gap(S), W = F.wk; // 1.13.3: never paused here (START opens the pause list)
  // 27.11.: in a workout the time left in the step (orange in a hard one), its label / counter, the offset, the next step and the time left
  const ct = clock(W ? wkLeft(W, R.t) : R.t), tf = fontIn(dc, ct, [NMI, ME, SM, XT], T(S * .5), S * .1), ty = S * .13 > up(dc, tf) + S * .075 ? S * .13 : up(dc, tf) + S * .075;
  put(dc, c, ty, tf, ct, S, W && W.hard[W.i] ? P.acc : P.fg, false, R0);
  const warn = v === 'lost' ? 'LOST, RECONNECTING|LOST' : (v === 'refused' ? 'NO CONTROL, OTHER APP|NO CONTROL' : (v === 'off' ? 'NO TRAINER, NO ERG|NO TRAINER' : (!L.ctl ? 'POWER ONLY, NO ERG|NO ERG' : '')));
  const done = !W && F.wkDone > now, lab = W ? wkShown(W) : (done ? 'WORKOUT DONE' : 'TARGET W');
  const wc = warn.length === 0 ? (done ? P.good : (W ? P.fg : P.lbl)) : P.bad;
  const ly = below(dc, ty + dn(dc, tf, '0'), XT, S * .205), lp = (warn.length > 0 ? warn : lab).split('|'), lm = roomC(dc, c, ly, XT, 'W', R0);
  put(dc, c, ly, XT, lp.length > 1 ? alt(dc, lp[0], lp[1], XT, lm) : lp[0], S, wc, warn.length === 0 && W != null, R0);
  // the bottom: AVG (a workout: the time left, the next step above it), the three numbers with labels, the separator
  const by = S * .85; let bt = 0;
  if (W) {
    const tl = clock(wkTotLeft(W, R.t)), nw = wkNextW(W), nx = nw < 0 ? 'LAST STEP' : 'NEXT ' + nw + ' W, ' + clock(W.dur[W.i + 1]) + '|' + nw + ' W, ' + clock(W.dur[W.i + 1]) + '|' + nw + ' W';
    // the time left goes where the font size setting leaves no room for two lines
    if (inkH(dc, XT) <= S * .08) { put(dc, c, by, XT, tl + ' LEFT|' + tl, S, P.lbl, false, R0); const ny = above(dc, by - up(dc, XT), XT, 'g', S); put(dc, c, ny, XT, nx, S, P.fg, false, R0); bt = ny - up(dc, XT) - G; }
    else { put(dc, c, by, XT, nx, S, P.fg, false, R0); bt = by - up(dc, XT) - G; }
  }
  else { const t = 'AVG ' + avgPw(R) + ' W, ' + Math.round(R.kj) + ' kJ'; put(dc, c, by, XT, t + '|AVG ' + avgPw(R) + ' W|AVG ' + avgPw(R), S, P.lbl, false, R0); bt = by - up(dc, XT) - G; }
  // the three numbers: the largest font whose row and labels fit 0.2 S and the circle (WATTS is W where it does not); 28.11.: no cadence
  // from the trainer = "--" (a 0 would say "not pedalling")
  const d = tLive(L, now), vals = [String(d.pw), hasCad(L, now) ? String(d.cad) : '--', F.hr > 0 ? String(F.hr) : '--'], vfs = [NMI, ME, SM, XT], vl = above(dc, bt, XT, 'G', S * .735);
  let labs = ['WATTS', 'RPM', 'BPM'], vf = XT, vy = 0, dx = -1, hOn = true;
  for (let pass = 0; pass < 3 && dx < 0; pass++) {
    if (pass === 1) labs = ['W', 'RPM', 'BPM'];
    if (pass === 2) hOn = false;
    for (let i = 0; i < vfs.length; i++) {
      vf = vfs[i]; vy = above(dc, vl - up(dc, XT), vf, '0', S * .655); dx = inkH(dc, vf) + G + inkH(dc, XT) <= S * .2 || i === vfs.length - 1 ? colDx(dc, S, vals, labs, vf, vy, vl, hOn ? S * .05 : 0) : -1;
      if (dx >= 0) break;
    }
  }
  if (dx < 0) dx = S * .18;
  const sep = vy - up(dc, vf) - G - 1;
  for (let i = 0; i < 3; i++) {
    const x = c + (i - 1) * dx;
    txt(dc, x, vy, vf, vals[i], P.fg);
    if (i === 2 && hOn) heart(dc, x - dc.getTextWidthInPixels('BPM', XT) / 2 - S * .02, vl, S * .03, P.hr);
    txt(dc, x + (i === 2 && hOn ? S * .015 : 0), vl, XT, labs[i], P.lbl);
  }
  dc.setColor(P.line); dc.setPenWidth(pw(S * .006 > 2 ? S * .006 : 2)); dc.drawLine(S * .12, sep, S * .88, sep); dc.setPenWidth(1);
  // the target between the label and the separator, the offset under it when there is one
  // 28.11.: a ramp says so under the target, plain: "WARM-UP" above it, "100 TO 180 W" (with the offset in it) under it, the offset after it
  const aj = W ? wkAdj(W) : 0, t = String(R.tgt), top = ly + dn(dc, XT, 'W') + G, sf = XT, rp = W ? wkRamp(W) : null;
  const ajt = (aj > 0 ? '+' : '-') + Math.abs(aj) + ' W', ut = rp ? rp[0] + ' TO ' + rp[1] + ' W' + (aj !== 0 ? ', ' + ajt + '|' + rp[0] + ' TO ' + rp[1] + ' W' : '') : (aj !== 0 ? ajt : '');
  const room = sep - G - top - (ut.length === 0 ? 0 : inkH(dc, sf) + G), gf = numIn(dc, [t], [NTH, NHO, NME, NMI], [T(S * .44)], [c], top, top + room, R0), gy = numY(dc, gf, top, top + room);
  txt(dc, c, gy, gf, t, P.acc); LAY.t0 = top / S; LAY.t1 = sep / S; // 1.14.0: no - / + here any more (the watt page)
  if (ut.length > 0) put(dc, c, below(dc, gy + dn(dc, gf, '0'), sf, 0), sf, ut, T(S * .8), P.fg, false, R0); // clear of the page dots
}
// 28.11.: the workout page (where am I, what comes next, how long is left): the repeat's counter (else the step's label), the target and
// the time left in the step, the workout as blocks under a magnifying glass (the step now wide in the middle with its progress and a
// marker, four steps each side narrower towards the edges; height = target watts, ramps as slopes, the step kinds' colours, done ones
// grey), NEXT with its watts and length, the time left of the whole workout (the ring: the whole workout)
function trWork(dc, F, S, P, now) {
  const R = F.tr, W = F.wk, c = S / 2, G = gap(S), i = W.i, n = W.dur.length, run = R.st === 'run';
  if (i >= n) return;
  const ly = S * .15 > up(dc, XT) + S * .1 ? S * .15 : up(dc, XT) + S * .1, cn = W.cnt[i], k = cn.indexOf(','), lm = roomC(dc, c, ly, XT, cn, R0);
  // the counter "5/13, SET 2/3", where it does not fit "5/13"; outside repeats the step's label
  const lab = cn.length === 0 ? wkShown(W) : (k > 0 && dc.getTextWidthInPixels(cn, XT) > (lm < T(S * .62) ? lm : T(S * .62)) ? cn.substring(0, k) : cn);
  put(dc, c, ly, XT, lab, T(S * .62), W.hard[i] ? P.acc : P.lbl, true, R0);
  // the target and the time left in the step: one line, one font
  const tw = R.tgt + ' W', tl = clock(wkLeft(W, R.t)), sp = S * .06, fs = [ME, SM, XT];
  let f2 = XT, y2 = 0;
  for (let j = 0; j < fs.length; j++) {
    f2 = fs[j]; y2 = below(dc, ly + dn(dc, XT, lab), f2, 0);
    if (dc.getTextWidthInPixels(tw, f2) + sp + dc.getTextWidthInPixels(tl, f2) <= roomC(dc, c, y2, f2, tw + tl, R0) && inkH(dc, f2) <= S * .12) break;
  }
  const w1 = dc.getTextWidthInPixels(tw, f2), x0 = c - (w1 + sp + dc.getTextWidthInPixels(tl, f2)) / 2;
  txtL(dc, x0, y2, f2, tw, run ? P.acc : P.dim); txtL(dc, x0 + w1 + sp, y2, f2, tl, P.fg);
  // the bottom: the time left of the workout (where two lines fit), NEXT above it
  const by = S * .84, nw = wkNextW(W), nx = nw < 0 ? 'LAST STEP' : 'NEXT ' + nw + ' W, ' + clock(W.dur[i + 1]) + '|' + nw + ' W, ' + clock(W.dur[i + 1]) + '|' + nw + ' W';
  const tot = clock(wkTotLeft(W, R.t));
  let ny = by;
  if (inkH(dc, XT) <= S * .08) { put(dc, c, by, XT, tot + ' LEFT|' + tot, S, P.lbl, false, R0); ny = above(dc, by - up(dc, XT), XT, 'g', S); }
  put(dc, c, ny, XT, nx, S, P.fg, false, R0);
  // the magnifying glass between them
  const top = y2 + dn(dc, f2, '0') + 3 * G, bot = ny - up(dc, XT) - 2 * G;
  if (bot - top < S * .06) return;
  const hw = half(S, top, bot, .44), mw = 2 * hw * .32, sw = (2 * hw - mw) / 2, g = pw(S * .008), fr = [.36, .27, .21, .16];
  let mx = 1;
  for (let k = i - 4; k <= i + 4; k++) { if (k < 0 || k >= n) continue; const a = wkPlat(W, k, 0), b = wkPlat(W, k, W.dur[k]); if (a > mx) mx = a; if (b > mx) mx = b; }
  for (let d = -4; d <= 4; d++) {
    const k = i + d, ad = d < 0 ? -d : d; if (k < 0 || k >= n) continue;
    let xa = c - mw / 2, xb = c + mw / 2;
    if (d !== 0) { let o = mw / 2; for (let j = 1; j < ad; j++) o += sw * fr[j - 1]; const wd = sw * fr[ad - 1]; xa = d < 0 ? c - o - wd : c + o; xb = xa + wd; }
    xa += g / 2; xb -= g / 2;
    const ha = trH(top, bot, wkPlat(W, k, 0), mx), hb = trH(top, bot, wkPlat(W, k, W.dur[k]), mx), col = kindCol(P, W.kd[k]);
    if (d !== 0) { dc.setColor(d < 0 ? P.faint : col); dc.fillPolygon([[xa, bot], [xa, bot - ha], [xb, bot - hb], [xb, bot]]); continue; }
    const into = R.t - W.s0, f = into <= 0 ? 0.0 : (into >= W.dur[k] ? 1.0 : into * 1.0 / W.dur[k]), xs = xa + (xb - xa) * f, hs = trH(top, bot, wkPlat(W, k, into), mx);
    if (xs - xa >= 1) { dc.setColor(P.faint); dc.fillPolygon([[xa, bot], [xa, bot - ha], [xs, bot - hs], [xs, bot]]); }
    if (xb - xs >= 1) { dc.setColor(run ? col : P.dim); dc.fillPolygon([[xs, bot], [xs, bot - hs], [xb, bot - hb], [xb, bot]]); }
    dc.setColor(P.fg); dc.setPenWidth(pw(S * .008)); dc.drawLine(xs, top, xs, bot); dc.setPenWidth(1);
    tri(dc, xs, top, S * .018, false, P.fg);
  }
}
// 1.13.1 (the owner: "a screen where I can skip a lap by tapping, when I am warmed up already, not on a button"): SKIP STEP, the step now
// (its name, the time left in it), the orange SKIP pill (touch only: watchsim tapAt / FlowDelegate.onTap -> 'item' 3, LAY.k0 .. k1), under
// it the next step with its watts; on the last step no pill, "Last step"
function trSkip(dc, F, S, P) {
  const R = F.tr, W = F.wk; if (!R || !W) return;
  const c = S / 2, G = gap(S), i = W.i, n = W.dur.length;
  if (i >= n) return;
  const ty = S * .15 > up(dc, XT) + S * .1 ? S * .15 : up(dc, XT) + S * .1;
  put(dc, c, ty, XT, 'SKIP STEP|SKIP', S, P.lbl, false, R0);
  // the step now and the time left in it, one line: the name is cut, the time never
  const nm = W.lab[i].length > 0 ? W.lab[i] : wkShown(W), tl = clock(wkLeft(W, R.t)), f2 = byInk(dc, [SM, XT], S * .1), y2 = below(dc, ty + dn(dc, XT, 'S'), f2, 0);
  const sp = S * .04, tw = dc.getTextWidthInPixels(tl, f2), rm = roomC(dc, c, y2, f2, 'Ag', R0), mx = T(S * .8);
  const nt = fit(dc, nm, f2, (rm < mx ? rm : mx) - tw - sp, true), w1 = dc.getTextWidthInPixels(nt, f2), x0 = c - (w1 + sp + tw) / 2.0;
  txtL(dc, x0, y2, f2, nt, P.fg); txtL(dc, x0 + w1 + sp, y2, f2, tl, P.fg);
  const cy = S * .52;
  if (i + 1 >= n) { const lf = byInk(dc, [ME, SM, XT], S * .12); put(dc, c, cy, lf, 'Last step', T(S * .8), P.fg, false, R0); return; }
  // the pill: a big touch target in the middle
  const ph = S * .17, pwd = S * .56;
  pill(dc, c, cy, pwd, ph, P.acc);
  put(dc, c, cy, inPill(dc, 'SKIP', [ME, SM, XT], pwd - S * .04, ph), 'SKIP', S, P.ink, false, R0);
  LAY.k0 = (cy - ph / 2.0) / S; LAY.k1 = (cy + ph / 2.0) / S; LAY.kw = pwd / 2.0 / S;
  // the next step: its name and watts
  const nl = W.lab[i + 1].length > 0 ? W.lab[i + 1] : (W.hard[i + 1] ? 'Hard' : 'Easy'), ws = wkNextW(W) + ' W';
  const ny = below(dc, cy + ph / 2.0, XT, 0) + G, nm2 = roomC(dc, c, ny, XT, 'Ng', R0), nw = dc.getTextWidthInPixels('Next: ' + ws, XT);
  const nx = fit(dc, nl, XT, (nm2 < mx ? nm2 : mx) - nw - dc.getTextWidthInPixels(', ', XT), true);
  put(dc, c, ny, XT, 'Next: ' + nx + ', ' + ws + '|' + nx + ', ' + ws + '|' + ws, S, P.lbl, false, R0);
}
// a block's height for w watts (the highest shown = the whole height top .. bot), at least 2 px
function trH(top, bot, w, mx) { const h = (bot - top) * w / mx; return h > 2 ? h : 2; }
// 28.11.: the body page (how is my body doing): the ride's time, the heart rate big with the heart, its average and max, then cadence,
// average power and kJ in a row
function trBody(dc, F, S, P, now) {
  const R = F.tr, L = F.link, c = S / 2, G = gap(S);
  const ct = clock(R.t), tf = fontIn(dc, ct, [NMI, ME, SM, XT], T(S * .44), S * .1), ty = S * .15 > up(dc, tf) + S * .085 ? S * .15 : up(dc, tf) + S * .085;
  put(dc, c, ty, tf, ct, S, P.fg, false, R0);
  const ly = below(dc, ty + dn(dc, tf, '0'), XT, 0); put(dc, c, ly, XT, 'RIDE TIME|TIME', S, P.lbl, false, R0);
  // the row at the bottom: the largest font whose numbers and labels fit the circle
  const v = [hasCad(L, now) ? String(tLive(L, now).cad) : '--', String(avgPw(R)), String(Math.round(R.kj))], fs = [ME, SM, XT];
  let l = ['RPM', 'AVG W', 'KJ'], vf = XT, vy = 0, vl = 0, dx = -1;
  for (let pass = 0; pass < 2 && dx < 0; pass++) {
    if (pass === 1) l = ['RPM', 'W', 'KJ'];
    for (let i = 0; i < fs.length && dx < 0; i++) {
      vf = fs[i]; vy = S * .68; vl = below(dc, vy + dn(dc, vf, '0'), XT, 0);
      if (vl + dn(dc, XT, 'G') > S * .9) { vy = vy - (vl + dn(dc, XT, 'G') - S * .9); vl = below(dc, vy + dn(dc, vf, '0'), XT, 0); }
      dx = colDx(dc, S, v, l, vf, vy, vl, S * .03);
    }
  }
  if (dx < 0) dx = S * .2;
  for (let j = 0; j < 3; j++) { txt(dc, c + (j - 1) * dx, vy, vf, v[j], P.fg); txt(dc, c + (j - 1) * dx, vl, XT, l[j], P.lbl); }
  // the average and max heart rate above the row, the heart rate big between
  const am = R.hrN ? Math.round(R.hrSum / R.hrN) : 0, at = 'AVG ' + orDash(am) + ', MAX ' + orDash(R.hrMax) + '|' + orDash(am) + ' / ' + orDash(R.hrMax);
  const ay = above(dc, vy - up(dc, vf) - G, XT, 'g', S); put(dc, c, ay, XT, at, S, P.lbl, false, R0);
  const top = ly + dn(dc, XT, 'T') + G, bt = ay - up(dc, XT) - G, h = F.hr > 0 ? String(F.hr) : '--', hx = c + S * .04;
  const hf = numIn(dc, [h], [NTH, NHO, NME, NMI], [T(S * .5)], [hx], top, bt, R0), hy = numY(dc, hf, top, bt), hs = S * .06;
  txt(dc, hx, hy, hf, h, P.fg);
  heart(dc, hx - dc.getTextWidthInPixels(h, hf) / 2 - G - hs * .7, hy, hs, F.hr > 0 ? P.hr : P.dim);
}
// 1.15.2 (the owner 28.12.: "somewhere the kilometres"): the distance page: the ride's time, the kilometres big (on the flat, from the power:
// js/watchtrainer.js rideRoll), the speed and the average power below
function trDist(dc, S, P, R) {
  const c = S / 2, G = gap(S);
  const ct = clock(R.t), tf = fontIn(dc, ct, [NMI, ME, SM, XT], T(S * .44), S * .1), ty = S * .15 > up(dc, tf) + S * .085 ? S * .15 : up(dc, tf) + S * .085;
  put(dc, c, ty, tf, ct, S, P.fg, false, R0);
  const ly = below(dc, ty + dn(dc, tf, '0'), XT, 0); put(dc, c, ly, XT, 'RIDE TIME|TIME', S, P.lbl, false, R0);
  // the row at the bottom: the largest font whose numbers and labels fit the circle
  const v = [(R.spd * 3.6).toFixed(1), '', String(avgPw(R))], fs = [ME, SM, XT]; let l = ['KM/H', '', 'AVG W'], vf = XT, vy = 0, vl = 0, dx = -1;
  for (let pass = 0; pass < 2 && dx < 0; pass++) {
    if (pass === 1) l = ['KM/H', '', 'W'];
    for (let i = 0; i < fs.length && dx < 0; i++) {
      vf = fs[i]; vy = S * .7; vl = below(dc, vy + dn(dc, vf, '0'), XT, 0);
      if (vl + dn(dc, XT, 'G') > S * .9) { vy = vy - (vl + dn(dc, XT, 'G') - S * .9); vl = below(dc, vy + dn(dc, vf, '0'), XT, 0); }
      dx = colDx(dc, S, v, l, vf, vy, vl, S * .03);
    }
  }
  if (dx < 0) dx = S * .2;
  for (let j = 0; j < 3; j += 2) { txt(dc, c + (j - 1) * dx, vy, vf, v[j], P.fg); txt(dc, c + (j - 1) * dx, vl, XT, l[j], P.lbl); }
  // KM above the row, the kilometres big between
  const uy = above(dc, vy - up(dc, vf) - G, XT, 'K', S); put(dc, c, uy, XT, 'KM', S, P.lbl, false, R0);
  const top = ly + dn(dc, XT, 'T') + G, bt = uy - up(dc, XT) - G, h = kmField(R.dst), hf = numIn(dc, [h], [NTH, NHO, NME, NMI], [T(S * .8)], [c], top, bt, R0);
  txt(dc, c, numY(dc, hf, top, bt), hf, h, P.fg);
}
/* ---- 1.15.0: the route ride's pages (js/watchroute.js, F.rr) ---- */
const rkTxt = m => (m / 1000).toFixed(1);
/** a number with its sign and unit beside it (the number fonts have no + and no %): the sign left, the unit right, the number centred on c */
function trGrade(dc, S, P, g, top, bot) {
  const c = S / 2, G = gap(S), k = Math.round(g * 10), a = k < 0 ? -k : k, t = T(a / 10) + '.' + a % 10, f = numIn(dc, [t], [NTH, NHO, NME, NMI], [T(S * .46)], [c], top, bot, R0), y = numY(dc, f, top, bot);
  const w = twC(dc, t, f) / 2, sf = byInk(dc, [LA, ME, SM, XT], S * .16), sg = k > 0 ? '+' : (k < 0 ? '-' : '');
  txt(dc, c, y, f, t, P.acc);
  if (sg.length > 0) txt(dc, c - w - G - twC(dc, sg, sf) / 2, y, sf, sg, P.acc);
  txt(dc, c + w + G + twC(dc, '%', sf) / 2, y, sf, '%', P.lbl);
}
/** what is wrong with the trainer, '' nothing */
function trWarn(L) { const v = shown(L); return v === 'lost' ? 'LOST, RECONNECTING|LOST' : (v === 'refused' ? 'NO CONTROL, OTHER APP|NO CONTROL' : (v === 'off' ? 'NO TRAINER' : (!L.ctl ? 'POWER ONLY, NO GRADIENT|POWER ONLY' : ''))); }
/** the support now: "AUTO 142 %", "TOUR", "OFF" */
function supTxt(Q) { const n = rrName(Q.P, Q.md).toUpperCase(); return Q.md === RM_AUTO ? n + ' ' + Math.round(Q.f) + ' %' : n; }
/** the battery: a bar with the percent beside it, centred on y */
function batBar(dc, S, P, y, pc) {
  const c = S / 2, w = S * .28, h = pw(S * .055), t = pc + '%', tw = twC(dc, '100%', XT), x0 = c - (w + S * .035 + tw) / 2, m = pw(S * .008), col = pc <= 10 ? P.bad : P.good;
  dc.setColor(P.dim); dc.fillRectangle(ri(x0), ri(y - h / 2), ri(w), h); dc.fillRectangle(ri(x0 + w), ri(y - h / 4), pw(S * .012), pw(h / 2));
  dc.setColor(P.ink); dc.fillRectangle(ri(x0) + m, ri(y - h / 2) + m, ri(w) - 2 * m, h - 2 * m);
  if (pc > 0) { dc.setColor(col); dc.fillRectangle(ri(x0) + 2 * m, ri(y - h / 2) + 2 * m, pw((ri(w) - 4 * m) * pc / 100), h - 4 * m); }
  txtL(dc, x0 + w + S * .035, y, XT, t, pc <= 10 ? P.bad : P.fg);
}
// the route now: the e-bike's battery and support (a plain bike: the ride's time, the route's name) on top, the road's gradient big, speed
// and power, what is left (after the finish: what was ridden)
function trRoute(dc, F, S, P, now) {
  const Q = F.rr, R = F.tr, c = S / 2, G = gap(S), E = Q.P.eb, wn = trWarn(F.link); let y = 0, t = '', col = P.lbl;
  if (E && !Q.done) { y = S * .135; batBar(dc, S, P, y, rrPct(Q)); y += S * .03; t = supTxt(Q); col = P.fg; }
  else { const ct = clock(R.t), tf = fontIn(dc, ct, [NMI, ME, SM, XT], T(S * .5), S * .1); y = S * .13 > up(dc, tf) + S * .075 ? S * .13 : up(dc, tf) + S * .075; put(dc, c, y, tf, ct, S, P.fg, false, R0); y += dn(dc, tf, '0'); t = Q.done ? 'FINISH' : Q.P.name; if (Q.done) col = P.good; }
  if (wn.length > 0) { t = wn; col = P.bad; }
  const ly = below(dc, y, XT, S * .2); put(dc, c, ly, XT, t, T(S * .76), col, wn.length === 0 && !E && !Q.done, R0);
  // speed and power; what is left (after the finish: what was ridden) in one line, its word under it where the font size setting leaves room
  const sep = S * .52, v = [(Q.v * 3.6).toFixed(1), '', String(tLive(F.link, now).pw)], l = ['KM/H', '', 'WATTS'], bf = byInk(dc, [SM, XT], S * .1);
  const a = rkTxt(Q.done ? Q.x : rrLeft(Q)) + ' km', b = Math.round(Q.done ? Q.up : rrUpLeft(Q)) + ' m', wy = S * .885, wf = up(dc, XT) + dn(dc, XT, 'L') < S * .075, by = wf ? above(dc, wy - up(dc, XT), bf, 'k', S * .8) : S * .83;
  if (wf) put(dc, c, wy, XT, Q.done ? 'RIDDEN' : 'LEFT', S, P.lbl, false, R0);
  put(dc, c, by, bf, a + '   ' + b + ' up|' + a + '  ' + b + '|' + a, S, P.fg, false, R0); cols(dc, S, P, v, l, sep, 0, by - up(dc, bf) - G, [ME, SM, XT], true);
  dc.setColor(P.line); dc.setPenWidth(pw(S * .006 > 2 ? S * .006 : 2)); dc.drawLine(S * .12, sep, S * .88, sep); dc.setPenWidth(1);
  trGrade(dc, S, P, Q.g, ly + dn(dc, XT, 'g') + G, sep - G);
}
// the whole profile: ridden orange, to come grey, the rider's place in white, the stages' ends as ticks under it; then the kilometres, the
// climb and the stage
function trProf(dc, F, S, P) {
  const Q = F.rr, A = Q.P, c = S / 2, G = gap(S), top = S * .25, bot = S * .53, cw = S > 300 ? 3 : 2, hw = S * .39, n = T(2 * hw / cw), cl = profCols(A, n), x0 = T(c - n * cw / 2), px = Q.done ? n : T(Q.x / A.len * n);
  const ey = S * .165 > up(dc, XT) + S * .08 ? S * .165 : up(dc, XT) + S * .08; put(dc, c, ey, XT, A.name, T(S * .7), P.lbl, true, R0);
  let sp = A.hi - A.lo; if (sp < 400) sp = 400; const base = A.hi - sp - sp * .12, k = (bot - top) / (A.hi - base); // at least 40 m high: a flat road stays flat
  for (let i = 0; i < n; i++) { const h = ri((cl[i] - base) * k); dc.setColor(i < px ? P.acc : P.dim); dc.fillRectangle(x0 + i * cw, ri(bot) - h, cw, h); }
  dc.setColor(P.fg);
  if (!Q.done) { const x = x0 + px * cw, h = ri((cl[px < n ? px : n - 1] - base) * k), e = T(S * .03); dc.fillRectangle(x - 1, ri(bot) - h - e, 3, h + e); tri(dc, x + .5, bot - h - S * .045, S * .02, false, P.fg); }
  dc.setColor(P.fg); if (A.st.length > 1) for (let i = 0; i < A.st.length - 1; i++) dc.fillRectangle(x0 + T(A.st[i] / A.len * n) * cw - 1, ri(bot) + 2, 3, T(S * .025));
  const f = byInk(dc, [SM, XT], S * .1), y1 = below(dc, bot + S * .025, f, S * .61), y2 = below(dc, y1 + dn(dc, f, 'k'), f, S * .71), y3 = below(dc, y2 + dn(dc, f, 'm'), XT, S * .81);
  const a = rkTxt(Q.x), b = String(Math.round(Q.up));
  put(dc, c, y1, f, Q.done ? a + ' km' : a + ' / ' + rkTxt(A.len) + ' km|' + a + ' km', S, P.fg, false, R0);
  put(dc, c, y2, f, Q.done ? b + ' m up' : b + ' / ' + Math.round(A.up) + ' m up|' + b + ' m up', S, P.fg, false, R0);
  if (y3 + dn(dc, XT, 'G') < S * .95) put(dc, c, y3, XT, Q.done ? 'FINISH' : (A.st.length > 1 ? 'STAGE ' + (Q.s + 1) + '/' + A.st.length : Math.round(Q.x / A.len * 100) + ' %'), S, Q.done ? P.good : P.acc, false, R0);
}
// the e-bike's support: - and + around the mode (the touch areas are the left and the right third, js/watchtouch.js suppQ), the motor's
// watts, the battery and what the rest of the route needs with it, and whether it lasts
function trSupp(dc, F, S, P) {
  const Q = F.rr, A = Q.P, c = S / 2, G = gap(S), n = A.eb.md.length, ey = S * .15 > up(dc, XT) + S * .085 ? S * .15 : up(dc, XT) + S * .085; put(dc, c, ey, XT, 'SUPPORT', S, P.lbl, false, R0);
  const my = S * .35, r = S * .075, dx = S * .3, nm = rrName(A, Q.md).toUpperCase(), f = fontIn(dc, nm, [LA, ME, SM, XT], T(S * .4), S * .16), off = Q.md === RM_OFF, at = Q.md === RM_AUTO;
  for (let q = 0; q < 2; q++) { // the ends of the row of modes: dark
    const x = c + (q === 0 ? -dx : dx), on = q === 0 ? !off : !at, h = pw(S * .016), w = r; dc.setColor(on ? P.acc : P.faint); dc.fillCircle(x, my, r);
    dc.setColor(on ? P.ink : P.dim); dc.fillRectangle(ri(x - w / 2), ri(my) - T(h / 2), ri(w), h); if (q === 1) dc.fillRectangle(ri(x) - T(h / 2), ri(my - w / 2), h, ri(w));
  }
  put(dc, c, my, f, nm, T(S * .42), P.fg, false, R0);
  const fy = below(dc, my + dn(dc, f, 'g'), XT, S * .465); if (!off) put(dc, c, fy, XT, Math.round(Q.f) + ' %', T(S * .4), P.lbl, false, R0);
  const e = rrEmpty(Q), ls = Q.done ? 'FINISH' : (e < 0 ? 'LASTS' : (e === 0 ? 'EMPTY' : 'EMPTY IN ' + rkTxt(e) + ' KM|' + rkTxt(e) + ' KM')), by = S * .84;
  const v = [String(Math.round(Q.m)), String(Math.round(Q.bat)), String(Q.done ? 0 : Math.round(rrNeed(A, Q.f, Q.x)))], l = ['MOTOR', 'WH LEFT', 'NEED'], sf = byInk(dc, [SM, XT], S * .1);
  put(dc, c, by, sf, ls, S, e < 0 ? P.good : P.bad, false, R0);
  const yb = fy + dn(dc, XT, '%'), bt = by - up(dc, sf) - G; if (cols(dc, S, P, v, l, yb, S * .61, bt, [ME, SM, XT], false) >= 0) cols(dc, S, P, v, l, yb, S * .61, bt, [ME, SM, XT], true); else put(dc, c, (yb + bt) / 2, XT, v[1] + ' / ' + v[2] + ' WH|' + v[1] + ' WH', S, P.fg, false, R0);
}
// 27.11.: the trainer's choice: a free ride (one target) or a workout (its length under it); while connecting it says so
function drawTPick(dc, F, S, P) {
  const it = listItems(F), ex = []; // 1.14.1: chosen before the trainer is searched (no Still connecting line)
  // 27.11.6: three steps: Free ride / Training (the number of workouts), the categories (theirs), a category's workouts (their length);
  // 1.13.1: the sub lines kept with the list (js/watchflow.js tSub)
  let ti = 'INDOOR TRAINER', ts = 'TRAINER';
  if (F.tlev === 1) { ti = 'TRAINING'; ts = ti; }
  if (F.tlev === 2) { ti = catName(F.tcat).toUpperCase(); ts = ti; }
  if (F.tlev === T_RT) { ti = 'ROUTE'; ts = ti; } // 1.15.0
  list(dc, F, S, P, it, ti, ts, false, tSub(F, F.sel), null, ex);
}
const orDash = n => n > 0 ? String(n) : '--';
// the ride's second page: this target's block (time, avg power), then the whole ride
function trStats(dc, S, P, R, Q) { // 1.15.0: Q a route ride: this stage's block instead of this target's
  const c = S / 2, G = gap(S), bAvg = R.bN > 0 ? Math.round(R.bSum / R.bN) : 0, sm = { np: R.npN ? Math.round(Math.pow(R.np4 / R.npN, .25)) : 0, cad: R.cadN ? Math.round(R.cadSum / R.cadN) : 0, hr: R.hrN ? Math.round(R.hrSum / R.hrN) : 0 };
  const af = byInk(dc, [SM, XT], S * .1), ay = S * .17 > up(dc, af) + S * .09 ? S * .17 : up(dc, af) + S * .09; put(dc, c, ay, af, Q ? (Q.done ? 'AFTER THE FINISH|AFTER' : (Q.P.st.length > 1 ? 'STAGE ' + (Q.s + 1) : 'ROUTE')) : 'AT ' + R.tgt + ' W', S, P.acc, false, R0);
  const v1 = [String(avgPw(R)), String(R.pwMax), String(Math.round(R.kj))], v2 = [orDash(sm.np), orDash(sm.cad), orDash(sm.hr)];
  // the block's time, its average, the separator, two rows of three: the numbers' font shrinks first, then the time, then the average
  // goes, then the second row
  const FS3 = [[ME, SM, XT], [SM, XT], [XT]], l1 = ['AVG W', 'MAX W', 'KJ'], l2 = ['NP', 'RPM', 'AVG HR'];
  for (let q = 0; q < 12; q++) {
    const lvl = q < 9 ? T(q / 3) : 2, fs = FS3[q % 3], two = q < 9;
    const tf = fontIn(dc, clock(R.t - R.bT0), [NME, NMI, ME, SM], T(S * .7), lvl === 0 ? S * .2 : S * .14), ty = below(dc, ay + dn(dc, af, 'A'), tf, S * .3);
    const ly = below(dc, ty + dn(dc, tf, '0'), XT, S * .41), lt = Q ? bAvg + ' W avg' : bAvg + ' W avg at this target|' + bAvg + ' W avg';
    const sep = (lvl < 2 ? ly + dn(dc, XT, 'g') : ty + dn(dc, tf, '0')) + G + 1;
    const b1 = cols(dc, S, P, v1, l1, sep + 1, S * .58, S * (.5 + R0), fs, false);
    const b2 = b1 < 0 || !two ? -1 : cols(dc, S, P, v2, l2, b1, 0, S * .9, fs, false);
    if ((two ? b2 : b1) < 0 && q < 11) continue;
    txt(dc, c, ty, tf, clock(R.t - R.bT0), P.fg);
    if (lvl < 2) put(dc, c, ly, XT, lt, S, P.lbl, false, R0);
    dc.setColor(P.line); dc.setPenWidth(pw(S * .006 > 2 ? S * .006 : 2)); dc.drawLine(S * .12, sep, S * .88, sep); dc.setPenWidth(1);
    const c1 = cols(dc, S, P, v1, l1, sep + 1, S * .58, S * (.5 + R0), fs, true);
    if (c1 > 0 && two) cols(dc, S, P, v2, l2, c1, 0, S * .9, fs, true);
    return;
  }
}
/* ---- 27.11.4: the summary after a trainer ride, one question per page (js/watchflow.js tsPages; F.sel = the page): what did I do (ov),
 *      did I hit the targets, did I fade (iv: a workout), how hard was it for my body (hr), what were my numbers (pw, the last: DONE).
 *      The page dots on the left as on the ride; UP / DOWN page, START / BACK done ---- */
function drawTSum(dc, F, S, P) {
  const s = F.tsum; if (!s) return;
  const pg = tsPages(F), n = pg.length, i = F.sel % n, id = pg[i], last = i === n - 1;
  pageDots(dc, S, P, n, i);
  if (id === 'rt') tsRoute(dc, S, P, s, last); else if (id === 'iv') tsIv(dc, S, P, s, last); else if (id === 'hr') tsHr(dc, S, P, s, last); else if (id === 'pw') tsPw(dc, S, P, s, last); else tsOver(dc, S, P, s, last);
}
/** a page's title (XTINY, the accent) at the top; its ink bottom */
function tsHead(dc, S, P, t) { const y = downTo(dc, XT, t.split('|')[0], S * .13 > up(dc, XT) + S * .09 ? S * .13 : up(dc, XT) + S * .09, R0); put(dc, S / 2, y, XT, t, S, P.acc, false, R0); return y + dn(dc, XT, 'G'); }
/** the last page's DONE at the bottom (a tap on it: done); the ink top left above it */
function tsDone(dc, S, P) { const y = S * .88; put(dc, S / 2, y, XT, 'DONE', S, P.lbl, false, R0); return y - up(dc, XT) - gap(S); }
/** a difference as "+2", "-9", "0" */
const sgnTxt = d => d > 0 ? '+' + d : String(d);
/** the units ridden (sets, else intervals: uw > 0) */
function tsUnits(s) { const r = [], uw = s.uw || []; for (let u = 0; u < uw.length; u++) if (uw[u] > 0) r.push(u); return r; }
/** row j of k over the n units ridden U: its first and last index in U (k runs as even as whole units allow) */
const tsFrom = (n, k, j) => T(j * n / k);
/** the row's label under SET / #: "2", "1-2" */
function tsLab(U, a, b) { return (U[a] + 1) + (a === b ? '' : '-' + (U[b] + 1)); }
/** 27.11.5: a Garmin-style table: the header hh (XTINY, grey) and the rows r (four texts each, in font f; cl[j] the colours of row j's
 *  texts; digits and capitals only: no descenders); the first column left-aligned, the others right-aligned, each as wide as its widest
 *  text, sp between them, the table centred, a row pitch of the ink and two gaps. The ink bottom, -1 where a line does not fit above bot
 *  or inside the circle (at most 0.8 S wide: clear of the page dots) */
function tsTab(dc, S, P, hh, r, cl, f, sp, top, bot, draw) {
  const G = gap(S), rh = up(dc, f) + dn(dc, f, '0') + 2 * G, n = r.length, w = [0, 0, 0, 0];
  for (let q = 0; q < 4; q++) { w[q] = dc.getTextWidthInPixels(hh[q], XT); for (let j = 0; j < n; j++) { const x = dc.getTextWidthInPixels(r[j][q], f); if (x > w[q]) w[q] = x; } }
  const tw = w[0] + w[1] + w[2] + w[3] + 3 * sp, x0 = S / 2 - tw / 2, hy = top + up(dc, XT), y0 = hy + dn(dc, XT, '0') + 2 * G + up(dc, f);
  if (tw > S * .8 || tw > roomC(dc, S / 2, hy, XT, '0', R0)) return -1;
  for (let j = 0; j < n; j++) { const y = y0 + j * rh; if (y + dn(dc, f, '0') > bot || tw > roomC(dc, S / 2, y, f, '0', R0)) return -1; }
  if (draw) {
    const xs = [x0, x0 + w[0] + sp + w[1], x0 + w[0] + w[1] + w[2] + 2 * sp, x0 + tw];
    for (let j = -1; j < n; j++) {
      const t = j < 0 ? hh : r[j], ff = j < 0 ? XT : f, y = j < 0 ? hy : y0 + j * rh;
      for (let q = 0; q < 4; q++) txtL(dc, q === 0 ? xs[0] : xs[q] - dc.getTextWidthInPixels(t[q], ff), y, ff, t[q], j < 0 ? P.dim : cl[j][q]);
    }
  }
  return y0 + (n - 1) * rh + dn(dc, f, '0');
}
/** 27.11.5: one XTINY line of texts t in the colours cl, centred on y: a small space after the first, third ..., a wide one after the
 *  second ("136 AVG   169 MAX", "RECOVERY 60 S -56"); false where it does not fit inside the circle */
function tsLine(dc, S, P, y, t, cl, draw) {
  const sp = S * .022; let w = 0;
  for (let k = 0; k < t.length; k++) w += dc.getTextWidthInPixels(t[k], XT) + (k < t.length - 1 ? (k % 2 === 1 ? 2 * sp : sp) : 0);
  if (w > roomC(dc, S / 2, y, XT, '0', R0)) return false;
  if (draw) { let x = S / 2 - w / 2; for (let k = 0; k < t.length; k++) { txtL(dc, x, y, XT, t[k], cl[k]); x += dc.getTextWidthInPixels(t[k], XT) + (k % 2 === 1 ? 2 * sp : sp); } }
  return true;
}
/** 1.15.0: a route ride's first page: SAVED, the route, how far, how high, how fast, the stages done (all: green), the e-bike's battery */
function tsRoute(dc, S, P, s, last) {
  const q = s.rr, c = S / 2, sf = byInk(dc, [SM, XT], S * .1), sy = S * .15 > up(dc, sf) + S * .1 ? S * .15 : up(dc, sf) + S * .1, bot = last ? tsDone(dc, S, P) : S * .92; put(dc, c, sy, sf, 'SAVED', S, P.acc, false, R0);
  const ny = below(dc, sy + dn(dc, sf, 'S'), sf, S * .26); put(dc, c, ny, sf, q.rn, T(S * .8), P.fg, true, R0);
  const st = q.sn >= q.sN ? 'FINISH' + (q.sN > 1 ? ', ' + q.sN + ' STAGES' : '') : q.sn + '/' + q.sN + ' STAGES', eb = q.ebn != null ? q.used + ' WH, ' + q.left + '% LEFT|' + q.left + '% LEFT' : '';
  const v = [rkTxt(q.d), String(q.up), (q.v * 3.6).toFixed(1)], l = ['KM', 'M UP', 'KM/H'], cb = cols(dc, S, P, v, l, ny + dn(dc, sf, 'g'), S * .42, bot, [NMI, ME, SM, XT], true);
  const y1 = below(dc, cb < 0 ? ny + dn(dc, sf, 'g') : cb, XT, S * .68), y2 = below(dc, y1 + dn(dc, XT, 'G'), XT, S * .78);
  if (y1 + dn(dc, XT, 'G') <= bot) put(dc, c, y1, XT, st, S, q.sn >= q.sN ? P.good : P.acc, false, R0);
  if (eb.length > 0 && y2 + dn(dc, XT, 'G') <= bot) put(dc, c, y2, XT, eb, S, P.fg, false, R0);
}
/** 1. what did I do: SAVED, the workout's name (or Free ride), the ride's time big, how much of the workout was done (all: green), average
 *  power, 1.15.2: the kilometres (a route ride has them on its own page) and kJ. Where it does not fit: the numbers' font shrinks, then the
 *  time's, then the name goes */
function tsOver(dc, S, P, s, last) {
  const c = S / 2, bot = last ? tsDone(dc, S, P) : S * .9, ct = clock(s.t), wk = s.wt > 0, nm = wk ? s.wn : (s.rr ? s.rr.rn : 'Free ride');
  const sf = byInk(dc, [SM, XT], S * .1), sy = S * .15 > up(dc, sf) + S * .1 ? S * .15 : up(dc, sf) + S * .1; put(dc, c, sy, sf, s.rr ? 'RIDE' : 'SAVED', S, P.acc, false, R0); // 1.15.0: a route ride's first page says SAVED
  let ln = '', lc = P.good;
  if (wk && s.ivN > 0) { const a = s.ivD + '/' + s.ivN; ln = (s.uS ? a + ' INTERVALS, ' + s.uD + '/' + s.uN + ' SETS|' : '') + a + ' INTERVALS|' + a; lc = s.ivD >= s.ivN ? P.good : P.acc; }
  else if (wk) { const p = Math.round(100 * s.wd / s.wt); ln = p + '% OF THE WORKOUT|' + p + '%'; lc = p >= 100 ? P.good : P.acc; }
  const m = s.rr ? 0 : s.d, v = [String(s.avgPw), m > 0 ? kmTxt(m) : '', String(s.kj)], l = ['AVG W', m > 0 ? 'KM' : '', 'KJ'], FS3 = [[NME, ME, SM, XT], [ME, SM, XT], [SM, XT]];
  for (let q = 0; q < 9; q++) {
    const lvl = T(q / 3), fs = FS3[q % 3], nmOn = lvl < 2, nf = byInk(dc, [SM, XT], S * .1), ny = below(dc, sy + dn(dc, sf, 'S'), nf, 0);
    const nb = nmOn ? ny + dn(dc, nf, nm) : sy + dn(dc, sf, 'S'), tf = topFont(dc, ct, lvl < 1 ? [NME, NMI, ME] : [NMI, ME, SM], T(S * .8), lvl < 1 ? S * .2 : S * .13, nb, S * .4);
    const ty = below(dc, nb, tf, S * .4); let yb = ty + dn(dc, tf, '0'), ly = 0;
    if (ln.length > 0) { ly = below(dc, yb, XT, 0); yb = ly + dn(dc, XT, 'g'); }
    if (cols(dc, S, P, v, l, yb, S * .66, bot, fs, false) < 0 && q < 8) continue;
    if (nmOn) put(dc, c, ny, nf, nm, T(S * .8), P.fg, true, R0);
    txt(dc, c, ty, tf, ct, P.fg);
    if (ln.length > 0) put(dc, c, ly, XT, ln, T(S * .8), lc, false, R0);
    cols(dc, S, P, v, l, yb, S * .66, bot, fs, true);
    return;
  }
}
/** 27.11.5: what the intervals were: "39 x 0:30 @ 370 W", only what they all have in common ("5 x 5:00", "5 INTERVALS @ 300 W",
 *  "5 INTERVALS"; the target is the one sent) */
function tsWhat(s) {
  const n = s.ivN, a = s.ivS > 0 ? n + ' x ' + clock(s.ivS) : n + (n === 1 ? ' INTERVAL' : ' INTERVALS');
  return s.ivW > 0 ? a + ' @ ' + s.ivW + ' W|' + a : a;
}
/** 2. did I hit the targets, did I fade (27.11.5: Garmin's lap table): under the title what the intervals were, then a table, per set (else
 *  per interval; more than four: runs of them, "1-2") the average watts without the ramp seconds, the difference to the target (green: at
 *  most 5 W under) and the peak heart rate; a set or interval cut short: a grey row. Where it does not fit: narrower columns, the header
 *  "W" for "AVG W", the rows' font shrinks, then fewer runs; the table sits a third down the room left where it fits there */
function tsIv(dc, S, P, s, last) {
  const G = gap(S), top = tsHead(dc, S, P, 'INTERVALS'), bot = last ? tsDone(dc, S, P) : S * .9, U = tsUnits(s), nu = U.length, sets = s.uS === true;
  const h0 = sets ? 'SET' : '#', what = tsWhat(s), w0 = what.split('|')[0];
  const full = dc.getTextWidthInPixels(w0, TI) <= roomC(dc, S / 2, below(dc, top, TI, 0), TI, w0, R0); // all of it in TINY, else in XTINY where it fits there
  for (let k = nu < 4 ? nu : 4; k >= 0; k--) {
    const r = [], cl = [];
    for (let j = 0; j < k; j++) {
      const f = tsFrom(nu, k, j), t = tsFrom(nu, k, j + 1) - 1; let w = 0, g = 0, hp = 0, cut = false;
      for (let q = f; q <= t; q++) { const u = U[q]; w += s.uw[u]; g += s.ut[u]; if (s.uhp[u] > hp) hp = s.uhp[u]; if (s.udn[u] < s.ucn[u]) cut = true; }
      w = Math.round(w / (t - f + 1)); g = Math.round(g / (t - f + 1));
      r.push([tsLab(U, f, t), String(w), sgnTxt(w - g), hp > 0 ? String(hp) : '--']);
      cl.push(cut ? [P.dim, P.dim, P.dim, P.dim] : [P.fg, P.fg, w - g >= -5 ? P.good : P.bad, P.fg]);
    }
    for (let z = 0; z < 2; z++) {
      const cf = z === (full ? 0 : 1) ? TI : XT, cy = below(dc, top, cf, 0), lo = cy + dn(dc, cf, '0') + 2 * G;
      if (k === 0) { put(dc, S / 2, cy, cf, what, T(S * .8), P.fg, false, R0); return; }
      for (let st = 0; st < 3; st++) {
        const hh = [h0, st < 2 ? 'AVG W' : 'W', '+/-', 'HR'], sp = S * (st === 0 ? .06 : .035);
        for (const f of [ME, SM, TI, XT]) {
          const b = tsTab(dc, S, P, hh, r, cl, f, sp, lo, bot, false); if (b < 0) continue;
          const mid = lo + (bot - b) / 3, tt = tsTab(dc, S, P, hh, r, cl, f, sp, mid, bot, false) >= 0 ? mid : lo;
          put(dc, S / 2, cy, cf, what, T(S * .8), P.fg, false, R0); tsTab(dc, S, P, hh, r, cl, f, sp, tt, bot, true);
          return;
        }
      }
    }
  }
}
/** 3. how hard was it for my body: average and max heart rate; with the profile's zones the time in each (tsZones), else the heart rate
 *  over the ride; one line with the recovery (the average drop in the 60 s after the sets / intervals, where one was measured). No heart
 *  rate: one line. Where it does not fit: the numbers' font shrinks, then they go on one line ("136 AVG  169 MAX"), then the recovery
 *  line goes, then the zones / the curve */
function tsHr(dc, S, P, s, last) {
  const c = S / 2, G = gap(S), top = tsHead(dc, S, P, 'HEART RATE|HR'), bot = last ? tsDone(dc, S, P) : S * .9;
  if (!(s.hr > 0)) {
    dc.setColor(P.faint); dc.fillCircle(c, S * .38, S * .09); heart(dc, c, S * .38, S * .1, P.dim);
    const f = byInk(dc, [SM, XT], S * .1), y = below(dc, S * .47, f, S * .58); put(dc, c, y, f, 'No heart rate|No HR', S, P.fg, false, R0);
    const y1 = below(dc, y + dn(dc, f, 'g'), XT, 0); if (y1 + dn(dc, XT, 'g') <= bot) put(dc, c, y1, XT, 'recorded', S, P.lbl, false, R0);
    return;
  }
  const v = [String(s.hr), '', String(s.maxHr)], l = ['AVG', '', 'MAX'], zs = s.zs, hs = s.hs || [], ur = s.urec || [], FN = [NMI, ME, SM, XT];
  const nv = [String(s.hr), 'AVG', String(s.maxHr), 'MAX'], nc = [P.fg, P.lbl, P.fg, P.lbl];
  let zt = 0, hn = 0, rs = 0, rn = 0;
  if (zs) for (let k = 0; k < 5; k++) zt += zs[k];
  for (let k = 0; k < hs.length; k++) if (hs[k] > 0) hn++;
  for (let k = 0; k < ur.length; k++) if (ur[k] !== REC_NONE) { rs += ur[k]; rn++; }
  const rp = up(dc, XT) + dn(dc, XT, '0') + 2 * G, rd = rn > 0 ? Math.round(rs / rn) : 0, ny = below(dc, top + G, XT, 0);
  const rv = rd > 0 ? '-' + rd : (rd < 0 ? '+' + (-rd) : '0'), rt = [['RECOVERY 60 S', rv], ['REC 60 S', rv]], rcl = [P.lbl, P.fg];
  // the tries in order: with the zones / the curve (q < 4), with the recovery line (q % 4 < 2), the numbers on one line (q odd)
  for (let q = 0; q < 8; q++) {
    const ex = q < 4, rc = q % 4 < 2, ln = q % 2 === 1;
    if ((ex && zt <= 0 && hn < 2) || (rc && rn === 0)) continue;
    const nb = bot - (rc ? rp : 0) - (ex ? (zt > 0 ? 5 * rp - 2 * G : S * .1) + 2 * G : 0), y0 = ex ? 0 : S * .27;
    const ly0 = nb - dn(dc, XT, '0') < S * .3 ? nb - dn(dc, XT, '0') : S * .3, ly = ly0 > ny ? ly0 : ny; // the one line: lower where there is room (wider)
    const cb = ln ? (ly + dn(dc, XT, '0') <= nb && tsLine(dc, S, P, ly, nv, nc, false) ? ly + dn(dc, XT, '0') : -1) : cols(dc, S, P, v, l, top + G, y0, nb, FN, false);
    if (cb < 0) continue;
    const mt = cb + 2 * G, zb = bot - (rc ? rp : 0); let eb = cb;
    if (ex && zt > 0) { eb = tsZones(dc, S, P, zs, mt, zb, false); if (eb < 0) continue; }
    else if (ex) { eb = rc ? (zb < S * .76 ? zb : S * .76) : (bot < S * .82 ? bot : S * .82); if (eb - mt < S * .1) continue; }
    const ry = eb + 2 * G + up(dc, XT), ri = !rc || ry + dn(dc, XT, '0') > bot ? -1 : (tsLine(dc, S, P, ry, rt[0], rcl, false) ? 0 : (tsLine(dc, S, P, ry, rt[1], rcl, false) ? 1 : -1));
    if (rc && ri < 0) continue;
    if (ln) tsLine(dc, S, P, ly, nv, nc, true); else cols(dc, S, P, v, l, top + G, y0, nb, FN, true);
    if (ex && zt > 0) tsZones(dc, S, P, zs, mt, zb, true); else if (ex) tsCurve(dc, S, P, hs, mt, eb);
    if (rc) tsLine(dc, S, P, ry, rt[ri], rcl, true);
    return;
  }
}
/** a zone's time: m:ss, from an hour h:mm */
const zTime = x => x < 3600 ? clock(x) : T(x / 3600) + ':' + String(T(x % 3600 / 60)).padStart(2, '0');
/** 27.11.5: the time in the five zones as Garmin shows it: a row each, Z5 on top: the label, a bar as long as the time (the longest zone
 *  the whole bar; the zone colours grey, blue, green, orange, red), the time right-aligned. The rows share their columns, as wide as the
 *  lowest row inside the circle allows; the ink bottom, -1 where they do not fit above bot or a bar would be shorter than 0.2 S */
function tsZones(dc, S, P, zs, top, bot, draw) {
  const c = S / 2, G = gap(S), zp = up(dc, XT) + dn(dc, XT, '0') + 2 * G, y0 = top + up(dc, XT), sp = S * .03, cl = [P.dim, P.wCool, P.wRec, P.acc, P.bad], tx = [];
  let hw = S * .36, wl = 0, wt = 0, mx = 1;
  for (let k = 0; k < 5; k++) {
    const y = y0 + k * zp, h = half(S, y - up(dc, XT), y + dn(dc, XT, '0'), R0), z = zs[4 - k];
    if (h < hw) hw = h; if (z > mx) mx = z; tx.push(zTime(z));
    const a = dc.getTextWidthInPixels('Z' + (5 - k), XT), b = dc.getTextWidthInPixels(tx[k], XT); if (a > wl) wl = a; if (b > wt) wt = b;
  }
  const bw = 2 * hw - wl - wt - 2 * sp, yb = y0 + 4 * zp + dn(dc, XT, '0');
  if (yb > bot || bw < S * .2) return -1;
  if (draw) {
    for (let k = 0; k < 5; k++) {
      const y = y0 + k * zp, z = zs[4 - k], bl = bw * z / mx;
      txtL(dc, c - hw, y, XT, 'Z' + (5 - k), P.lbl);
      if (z > 0) { dc.setColor(cl[4 - k]); dc.fillRectangle(c - hw + wl + sp, y - up(dc, XT), bl > 2 ? bl : 2, up(dc, XT) + dn(dc, XT, '0')); }
      txtL(dc, c + hw - dc.getTextWidthInPixels(tx[k], XT), y, XT, tx[k], P.fg);
    }
  }
  return yb;
}
/** the heart rate over the ride (the upload's series, one value per 10 s or more; 0 = none: a gap) between top and bot */
function tsCurve(dc, S, P, hs, top, bot) {
  const c = S / 2, n = hs.length, hw = half(S, top, bot, .42); let mn = 999, mx = 0;
  for (let k = 0; k < n; k++) { const h = hs[k]; if (h > 0 && h < mn) mn = h; if (h > mx) mx = h; }
  if (mx <= 0 || n < 2) return;
  const lo = mn - 5, H = bot - top, sc = H / (mx + 5 - lo), dx = 2 * hw / (n - 1);
  dc.setColor(P.hr); dc.setPenWidth(pw(S * .01));
  for (let k = 1; k < n; k++) { const a = hs[k - 1], b = hs[k]; if (a > 0 && b > 0) dc.drawLine(c - hw + (k - 1) * dx, bot - (a - lo) * sc, c - hw + k * dx, bot - (b - lo) * sc); }
  dc.setPenWidth(1);
}
/** 4. what were my numbers: NP, max power, average cadence; the best 30 s, 1 min, 5 min (those the ride was long enough for); DONE.
 *  Where it does not fit: the numbers' font shrinks, then the best row goes */
function tsPw(dc, S, P, s, last) {
  const c = S / 2, G = gap(S), top = tsHead(dc, S, P, 'POWER'), bot = last ? tsDone(dc, S, P) : S * .9;
  const v1 = [orDash(s.np), String(s.maxPw), orDash(s.cad)], l1 = ['NP', 'MAX W', 'RPM'], two = s.b30 > 0;
  // the best row: three columns, two the outer ones, one the middle (a ride of 30 s .. 5 min)
  const v2 = s.b300 > 0 ? [String(s.b30), String(s.b60), String(s.b300)] : (s.b60 > 0 ? [String(s.b30), '', String(s.b60)] : ['', String(s.b30), '']);
  const l2 = s.b300 > 0 ? ['30 S', '1 MIN', '5 MIN'] : (s.b60 > 0 ? ['30 S', '', '1 MIN'] : ['', '30 S', '']);
  const lo = bot - 2 * G; // the best row not right on DONE
  const FS3 = [[ME, SM, XT], [SM, XT], [XT]];
  for (let q = 0; q < 6; q++) {
    const fs = FS3[q % 3], on = two && q < 3, b1 = cols(dc, S, P, v1, l1, top, S * .3, bot, fs, false), by = b1 < 0 ? 0 : below(dc, b1 + G, XT, S * .56);
    const b2 = on && b1 >= 0 ? cols(dc, S, P, v2, l2, by + dn(dc, XT, 'B'), 0, lo, fs, false) : 0;
    if ((b1 < 0 || b2 < 0) && q < 5) continue;
    cols(dc, S, P, v1, l1, top, S * .3, bot, fs, true);
    if (on) { put(dc, c, by, XT, 'BEST', S, P.acc, false, R0); cols(dc, S, P, v2, l2, by + dn(dc, XT, 'B'), 0, lo, fs, true); }
    return;
  }
}
const distTxt = m => m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m';
// the segment popup: warning before, live delta against the PR, the result for 5 s (inside the ring)
function segScreen(dc, F, S, P, g) {
  const c = S / 2, k = g.k, len = +g.len || 0, name = String(g.name || ''), r = c - T(S * .03), ri = .5 - .03 - .015 - .015, G = gap(S);
  if (k === 'warn') {
    dc.setColor(P.acc); dc.setPenWidth(pw(S * .03)); dc.drawCircle(c, c, r); dc.setPenWidth(1);
    const a = byInk(dc, [SM, XT], S * .1), ay = S * .22; put(dc, c, ay, a, 'SEGMENT IN', S, P.acc, false, ri);
    const pr = g.pr | 0, t = distTxt(len) + (pr > 0 ? ', PR ' + clock(pr) + '|' + distTxt(len) : ''), nf = byInk(dc, [SM, XT], S * .1);
    const ty = S * .74, ny = above(dc, ty - up(dc, XT), nf, name, S * .62);
    put(dc, c, ty, XT, t, T(S * .7), P.lbl, false, ri); put(dc, c, ny, nf, name, T(S * .74), P.fg, true, ri);
    const ct = clock(Math.max(0, g.eta | 0)), top = ay + dn(dc, a, 'G') + G, bot = ny - up(dc, nf) - G, f = numIn(dc, [ct], [NHO, NME, NMI, ME], [T(S * .8)], [c], top, bot, ri);
    txt(dc, c, numY(dc, f, top, bot), f, ct, P.fg);
    return;
  }
  if (k === 'live') {
    const done = +g.done || 0, delta = g.delta | 0, ahead = delta <= 0, col = ahead ? P.good : P.bad; let part = len > 0 ? done / len : 0; if (part > 1) part = 1;
    dc.setPenWidth(pw(S * .03)); dc.setColor(P.faint); dc.drawCircle(c, c, r);
    if (part > 0) { dc.setColor(P.acc); if (part >= .999) dc.drawCircle(c, c, r); else dc.drawArc(c, c, r, ARC_CW, 90, 90 - T(part * 360)); }
    dc.setPenWidth(1);
    const ny = S * .17 > up(dc, XT) + S * .1 ? S * .17 : up(dc, XT) + S * .1; put(dc, c, ny, XT, name, T(S * .6), P.fg, true, ri);
    const left = len - done, gt = distTxt(left > 0 ? left : 0) + ' to go|' + distTxt(left > 0 ? left : 0), gy = S * .8; put(dc, c, gy, XT, gt, S, P.lbl, false, ri);
    const ref = g.ref == null ? 'PR' : g.ref, top = ny + dn(dc, XT, name) + G;
    let bot = gy - up(dc, XT) - G, big = '', bc = P.fg, l1 = '', l1c = P.lbl, l2 = '', l3 = '';
    if (ref.length === 0) { big = clock(g.time | 0); l1 = 'NO TIME TO BEAT'; }
    else {
      big = clock(ahead ? -delta : delta); bc = col; l1 = (ahead ? 'AHEAD OF ' : 'BEHIND ') + ref; l1c = col;
      const need = +g.need || 0;
      if (need > 0) { l2 = 'Need ' + (F.sp === 'ride' ? (need * 3.6).toFixed(1) + ' km/h' : pace(1000 / need, 1000) + ' /km'); l3 = 'FOR ' + ref; }
      else l2 = ref + ' out of reach';
    }
    // from the bottom: FOR KOM, Need ..., then the big delta and its line in the rest
    const f2 = byInk(dc, [SM, XT], S * .1);
    if (l3.length > 0) { const y3 = above(dc, bot, XT, l3, S * .7); put(dc, c, y3, XT, l3, S, P.lbl, false, ri); bot = y3 - up(dc, XT) - G; }
    if (l2.length > 0) { const y2 = above(dc, bot, f2, l2, S * .63); put(dc, c, y2, f2, l2, T(S * .76), l3.length > 0 ? P.fg : P.lbl, false, ri); bot = y2 - up(dc, f2) - G; }
    const y1 = above(dc, bot, XT, l1, S * .505); put(dc, c, y1, XT, l1, S, l1c, false, ri); bot = y1 - up(dc, XT) - G;
    // the sign in a text font (the fenix 7's number fonts have digits only)
    const sg = ref.length === 0 ? '' : (ahead ? '-' : '+'), sw = sg.length > 0 ? dc.getTextWidthInPixels(sg, LA) + 2 : 0;
    const f = numIn(dc, [big], [NHO, NME, NMI, ME], [T(S * .8) - sw], [c + sw / 2], top, bot, ri), bw = dc.getTextWidthInPixels(big, f), by = numY(dc, f, top, bot), bx = c - (bw + sw) / 2;
    dc.setColor(bc); if (sw > 0) dc.drawText(bx, by, LA, sg, VL); dc.drawText(bx + sw, by, f, big, VL);
    return;
  }
  const pr2 = g.pr === true, dl = g.delta | 0, col2 = pr2 || dl <= 0 ? P.good : P.bad, ink = pr2 ? P.ink : P.fg;
  if (pr2) { dc.setColor(col2); dc.fillCircle(c, c, c); }
  const a = byInk(dc, [SM, XT], S * .1), ay = S * .2 > up(dc, a) + S * .1 ? S * .2 : up(dc, a) + S * .1; put(dc, c, ay, a, pr2 ? 'NEW PR' : 'SEGMENT DONE', S, pr2 ? ink : P.acc, false, R0);
  const ny = below(dc, ay + dn(dc, a, 'G'), XT, S * .3); put(dc, c, ny, XT, name, T(S * .66), ink, true, R0);
  const ref2 = g.ref == null ? 'PR' : g.ref, vt = (dl <= 0 ? '-' : '+') + clock(dl < 0 ? -dl : dl) + ' vs ' + ref2;
  let bot = S * .82;
  if (ref2.length > 0) { const vf = fontIn(dc, vt, [ME, SM, XT], T(S * .7), S * .12), vy = above(dc, S * .82, vf, vt, S * .7); put(dc, c, vy, vf, vt, S, pr2 ? ink : col2, false, R0); bot = vy - up(dc, vf) - G; }
  const top = ny + dn(dc, XT, name) + G, ct = clock(g.time | 0), f = numIn(dc, [ct], [NHO, NME, NMI, ME], [T(S * .8)], [c], top, bot, R0);
  txt(dc, c, numY(dc, f, top, bot), f, ct, ink);
}
// the route page: next turn on top, the line with the position dot, the distance left at the bottom
function routePage(dc, F, S, P) {
  const r = F.route, ri = routeInfo(F), G = gap(S); if (!r || !ri) return;
  let tb = S * .25;
  if (ri.off > 0) { const f = byInk(dc, [SM, XT], S * .1), y = S * .165 > up(dc, f) + S * .1 ? S * .165 : up(dc, f) + S * .1; put(dc, c0(S), y, f, 'OFF ROUTE', S, P.bad, false, R0); const y2 = below(dc, y + dn(dc, f, 'O'), XT, S * .235); put(dc, c0(S), y2, XT, distTxt(ri.off) + ' away', S, P.fg, false, R0); tb = y2 + dn(dc, XT, 'y'); }
  else if (ri.turn) {
    const tn = ri.turn; turnArrow(dc, S * .28, S * .2, S * .08, tn.dir === 'L', P.acc);
    const d = tn.in < 1000 ? Math.round(tn.in / 10) * 10 + ' m' : (tn.in / 1000).toFixed(1) + ' km', f = byInk(dc, [ME, SM, XT], S * .1), y = S * .175 > up(dc, f) + S * .1 ? S * .175 : up(dc, f) + S * .1;
    putL(dc, S * .37, y, f, d, T(S * .42), P.fg, false, R0);
    const tt = tn.txt || (tn.dir === 'L' ? 'Turn left' : 'Turn right'), y2 = below(dc, y + dn(dc, f, 'm'), XT, S * .245);
    putL(dc, S * .37, y2, XT, tt, T(S * .45), P.lbl, true, R0); tb = y2 + dn(dc, XT, tt);
  } else { const y = S * .2; put(dc, c0(S), y, XT, 'FINISH AHEAD', S, P.acc, false, R0); tb = y + dn(dc, XT, 'F'); }
  // the bottom: the km left, TO FINISH where there is room
  const kf = byInk(dc, [ME, SM, XT], S * .1), km = kmTxt(ri.left), w = dc.getTextWidthInPixels(km, kf), uw = S * .07;
  const fy = S * .885, ft = pick(dc, 'TO FINISH|TO GO', XT, roomC(dc, S / 2, fy, XT, 'T', R0), false), two = fy - up(dc, XT) - G - inkH(dc, kf) > S * .7 && dc.getTextWidthInPixels(ft, XT) <= roomC(dc, S / 2, fy, XT, 'T', R0), ky = two ? above(dc, fy - up(dc, XT), kf, '0', S * .79) : S * .82, x = S / 2 - (w + uw) / 2;
  txtL(dc, x, ky, kf, km, P.fg);
  const base = ky - dc.getFontHeight(kf) / 2 + asc(dc, kf); txtL(dc, x + w + S * .015, base - asc(dc, XT) + dc.getFontHeight(XT) / 2, XT, 'km', P.lbl);
  if (two) put(dc, c0(S), fy, XT, ft, S, P.lbl, false, R0);
  // the route in the box between
  const bx = S * .2, bw = S * .6, by = tb + G + S * .03, bh = ky - up(dc, kf) - G - S * .03 - by, pts = r.pts, n = pts.length; if (n < 2 || bh < S * .1) return;
  const X = q => bx + q[0] * bw, Y = q => by + q[1] * bh; let tot = 0; const seg = [];
  for (let k = 1; k < n; k++) { const l = Math.hypot(X(pts[k]) - X(pts[k - 1]), Y(pts[k]) - Y(pts[k - 1])); seg.push(l); tot += l; }
  dc.setColor(P.path); dc.setPenWidth(pw(S * .014)); for (let k = 1; k < n; k++) dc.drawLine(X(pts[k - 1]), Y(pts[k - 1]), X(pts[k]), Y(pts[k]));
  const to = ri.pos * tot; let acc = 0, ax = X(pts[0]), ay = Y(pts[0]);
  dc.setColor(P.acc); dc.setPenWidth(pw(S * .022));
  for (let k = 1; k < n; k++) { const l = seg[k - 1], x0 = X(pts[k - 1]), y0 = Y(pts[k - 1]), x1 = X(pts[k]), y1 = Y(pts[k]);
    if (acc + l >= to) { const f = l > 0 ? (to - acc) / l : 0; ax = x0 + (x1 - x0) * f; ay = y0 + (y1 - y0) * f; dc.drawLine(x0, y0, ax, ay); break; }
    dc.drawLine(x0, y0, x1, y1); acc += l; ax = x1; ay = y1; }
  dc.setPenWidth(1);
  const fx = X(pts[n - 1]), fy2 = Y(pts[n - 1]); dc.setColor(P.fg); dc.fillRectangle(fx - S * .016, fy2 - S * .016, S * .032, S * .032);
  dc.setColor(P.acc); dc.fillCircle(ax, ay, S * .034); dc.setColor(P.fg); dc.fillCircle(ax, ay, S * .019);
}
const c0 = S => S / 2;
export function turnArrow(dc, x, y, s, left, col) {
  const k = left ? -1 : 1; dc.setColor(col); dc.setPenWidth(pw(s * .3));
  ln(dc, x - k * s * .3, y + s * .9, x - k * s * .3, y - s * .1); ln(dc, x - k * s * .3, y - s * .1, x - k * s * .05, y - s * .4); ln(dc, x - k * s * .05, y - s * .4, x + k * s * .2, y - s * .4);
  dc.setPenWidth(1); dc.fillPolygon([[ri(x + k * s * .8), ri(y - s * .4)], [ri(x + k * s * .2), ri(y - s * .95)], [ri(x + k * s * .2), ri(y + s * .15)]]);
}
/** the glance loop as the watch face shows it: neighbours dimmed, ours in the middle; the middle row's texts as Glance.mc draws them in
 *  its own dc (here a 0.6 x 0.26 S box from x 0.33 S) */
function drawGlance(dc, S, P, sum) {
  dc.setColor(P.faint); dc.fillRoundedRectangle(S * .08, S * .1, S * .84, S * .14, S * .04); dc.fillRoundedRectangle(S * .08, S * .76, S * .84, S * .14, S * .04);
  dc.setColor(P.acc); dc.fillCircle(S * .2, S * .5, S * .085); dumbbell(dc, S * .2, S * .5, S * .1, P.ink);
  glance(dc, S * .33, S * .37, T(S * .58), T(S * .26), P, sum);
}
/** Glance.mc onUpdate in a box (x, y, w, h): RIDEFRAME, the points (SMALL, else XTINY), the change (with "vs last week" where it fits) */
export function glance(dc, x, y, w, h, P, sum) {
  const G = gap(dc.getWidth()), tf = XT, ty = y + up(dc, tf) + 1;
  dc.setColor(P.dim); dc.drawText(x, ty, tf, 'RIDEFRAME', VL);
  const vy0 = ty + dn(dc, tf, 'R') + G;
  if (!sum || sum.pts == null) { const f = byInk(dc, [SM, XT], y + h - vy0); dc.setColor(P.fg); dc.drawText(x, vy0 + up(dc, f), f, 'Strength', VL); return; }
  const pts = Math.round(sum.pts) + ' pts', d = Math.round(sum.delta || 0), ad = d < 0 ? -d : d;
  const f = byInk(dc, [SM, XT], y + h - vy0), vy = vy0 + up(dc, f), pw0 = dc.getTextWidthInPixels(pts, f);
  dc.setColor(P.fg); dc.drawText(x, vy, f, pts, VL);
  const t = dc.getFontHeight(XT) * .25, x1 = x + pw0 + 8, room = w - (pw0 + 8 + 2 * t + 4);
  const dt = dc.getTextWidthInPixels(ad + ' vs last week', XT) <= room ? ad + ' vs last week' : String(ad);
  if (dc.getTextWidthInPixels(dt, XT) > room) return;
  dc.setColor(P.acc); dc.fillPolygon(d >= 0 ? [[x1, vy + t], [x1 + 2 * t, vy + t], [x1 + t, vy - t]] : [[x1, vy - t], [x1 + 2 * t, vy - t], [x1 + t, vy + t]]);
  dc.drawText(x1 + 2 * t + 4, vy, XT, dt, VL);
}

/* ---- 1.12.: the new screens (designed here first, the owner: "design first, then function"; Draw.mc has them with the same names:
 *      pscanScr, skipPill, bigOn, bigPage, bigRows, bigHead, bigCell, hrBarW, elevW, fuelBanner, pmIcon). ---- */
// a pill at the bottom with t in it (SKIP / NEXT / START): the one START presses
/** 1.13.5 (Draw.mc pillLab): a pill's word a, or b where a does not fit it (a large font setting) */
function pillLab(dc, S, a, b) { return dc.getTextWidthInPixels(a, XT) <= S * .38 ? a : b; }
function skipPill(dc, S, P, t) {
  const c = S / 2, py = S * .81, ph = S * .13; startHint(dc, S, P);
  pill(dc, c, py, S * .42, ph, P.acc); put(dc, c, py, inPill(dc, t, [SM, XT], S * .38, ph), t, S, P.ink, false, R0);
  return py - ph / 2 - gap(S);
}
// a power meter: a lightning bolt (power)
function pmIcon(dc, x, y, s, col) {
  dc.setColor(col); dc.fillPolygon([[ri(x + s * .12), ri(y - s * .46)], [ri(x - s * .26), ri(y + s * .06)], [ri(x - s * .02), ri(y + s * .06)], [ri(x - s * .12), ri(y + s * .46)], [ri(x + s * .26), ri(y - s * .06)], [ri(x + s * .02), ri(y - s * .06)]]);
}
// 1.12.: the outdoor ride's power meter step (TSCAN's look): the meters found (wheel list, Skip last), nothing yet: Searching and SKIP;
// the meter chosen: Connecting (SKIP), Connected with its watts and battery (NEXT); 1.12.1: the watch's own meter (Sensors menu, spwOn):
// Connected, "Watch sensors", its watts, no battery (NEXT)
function pscanScr(dc, F, S, P, now) {
  const L = F.pm, sys = spwOn(F, now), v = sys ? 'ready' : shown(L), c = S / 2, G = gap(S), n = L.list.length;
  if ((v === 'scan' || v === 'off') && n > 0) { list(dc, F, S, P, listItems(F), 'POWER METER', 'POWER', false, F.sel >= n ? 'Ride without power|No power' : 'Power meter, START connects|Power meter', 'Searching, START connects|Searching', []); return; }
  const tt = alt(dc, 'POWER METER', 'POWER', XT, roomC(dc, c, S * .12, XT, 'P', R0)); put(dc, c, S * .12, XT, tt, S, P.dim, false, R0);
  // 1.13.5: the calibration (pc: 'ask', then L.cal 'run' / 'ok' / 'fail' / 'none' / 'lost'); connected with a control point: the pill NEXT / CALIBRATE (UP / DOWN)
  const pc = !sys && pcalShown(F, now) ? (F.pcal === 'ask' ? 'ask' : L.cal) : '', on = v === 'ready' || pc.length > 0, cal = !sys && pc.length === 0 && v === 'ready' && calOn(L);
  const pl = pc === 'run' ? '' : (pc === 'ask' ? pillLab(dc, S, 'CALIBRATE', 'CAL') : (pc === 'fail' || pc === 'lost' ? 'RETRY' : (pc.length > 0 ? 'NEXT' : (on ? (cal && F.pcs === 1 ? pillLab(dc, S, 'CALIBRATE', 'CAL') : 'NEXT') : 'SKIP'))));
  const bt = pl.length > 0 ? skipPill(dc, S, P, pl) : S * .745 - gap(S);
  if (cal) scrollArc(dc, S, P, F.pcs, 2);
  dc.setColor(on ? P.acc : P.faint); dc.fillCircle(c, S * .29, S * .08); pmIcon(dc, c, S * .29, S * .1, on ? P.ink : P.fg);
  const a = pc === 'ask' ? 'Crank down' : (pc === 'run' ? 'Calibrating' : (pc === 'ok' ? 'OK' : (pc.length > 0 ? 'Failed' : (on ? 'Connected' : (v === 'conn' ? 'Connecting' : (v === 'lost' ? 'Lost' : 'Searching'))))));
  const f = byInk(dc, [ME, SM, XT], S * .12), y = below(dc, S * .37, f, S * .45);
  put(dc, c, y, f, a, S, pc === 'ok' || (on && pc.length === 0) ? P.good : P.fg, false, R0); let yb = y + dn(dc, f, 'g');
  const lines = pc.length > 0 ? calLines(L, pc, P) : sys ? [['From the watch\'s sensors|Watch sensors', P.fg, false], [String(F.spw) + ' W', P.lbl, false]] : on ? [[L.name, P.fg, true], [String(tLive(L, now).pw) + ' W' + (L.batt >= 0 ? ', battery ' + L.batt + ' %|' + String(tLive(L, now).pw) + ' W, ' + L.batt + ' %|' + String(tLive(L, now).pw) + ' W' : ''), P.lbl, false]]
    : (v === 'scan' || v === 'off' ? [['Turn the cranks to wake it|Turn the cranks', P.lbl, false], ['or ride without', P.lbl, false]] : [[L.name, P.fg, true]]);
  for (let i = 0; i < lines.length; i++) {
    const yy = below(dc, yb, XT, 0), m = roomC(dc, c, yy, XT, 'g', R0), t = pick(dc, lines[i][0], XT, m < T(S * .74) ? m : T(S * .74), lines[i][2]);
    if (yy + dn(dc, XT, t) > bt) break;
    put(dc, c, yy, XT, t, T(S * .74), lines[i][1], lines[i][2], R0); yb = yy + dn(dc, XT, t);
  }
}
/** 1.13.5 (Draw.mc calLines): the line under the calibration's word */
function calLines(L, pc, P) {
  if (pc === 'ask') return [['No weight on the pedals|No weight', P.lbl, false]];
  if (pc === 'run') return [[L.name, P.fg, true]];
  if (pc === 'ok') return L.calOff != null ? [['Offset ' + L.calOff, P.lbl, false]] : [];
  if (pc === 'none') return [['Not supported', P.lbl, false]];
  return [[pc === 'lost' ? 'Connection lost|Lost' : 'Try again', P.lbl, false]];
}
/** a page drawn by bigPage: more than four fields, or a widget */
const bigOn = ids => Array.isArray(ids) && (ids.length > 4 || ids.some(isWidget));
/** bigPage's rows: the first field alone (big), a widget alone, the other numbers in pairs (an odd one alone before them) */
export function bigRows(ids) {
  const out = []; let pend = [];
  const flush = () => { if (pend.length % 2) out.push([pend.shift()]); while (pend.length) out.push(pend.splice(0, 2)); };
  for (let i = 0; i < ids.length; i++) { if (i === 0 || isWidget(ids[i])) { flush(); out.push([ids[i]]); } else pend.push(ids[i]); }
  flush(); return out;
}
// the header line of a 5-field page (its first field): "TIME 1:24:10", the clock, "LAP 3" (the lap just finished: "LAP 3 DONE" in an
// orange pill); returns its ink bottom
function bigHead(dc, S, P, id, R, now) {
  const c = S / 2, v = fieldText(id, R, now), lap = id === 'lapNo', done = lap && R.done;
  const t = lap ? 'LAP ' + v + (done ? ' DONE|LAP ' + v : '') : (id === 'clock' ? v : shortLab(id) + ' ' + v + '|' + v), t0 = t.split('|')[0], t1 = lastV(t);
  let f = XT, y = S * .1, tt = t1;
  for (const g of [SM, XT]) { // the long form in SMALL, the short one, then XTINY: the first whose line stays above 0.19 S
    for (const u of [t0, t1]) { f = g; tt = u; y = downTo(dc, g, u, S * .1 > up(dc, g) + S * .05 ? S * .1 : up(dc, g) + S * .05, done ? R0 - .04 : R0 - .01); if (y + dn(dc, g, u) <= S * .19) break; }
    if (y + dn(dc, f, tt) <= S * .19) break;
  }
  if (done && tt === t0) { const h = inkH(dc, f) + 6; pill(dc, c, y, dc.getTextWidthInPixels(tt, f) + S * .08, h, P.acc); txt(dc, c, y, f, tt, P.ink); return y + h / 2; }
  put(dc, c, y, f, tt, T(S * .7), lap ? P.acc : P.fg, false, R0); return y + dn(dc, f, tt);
}
// 1.12. (the owner: big numbers, at most 4-5 values a page): a header line (5 fields), then the rows of bigRows between separators: the
// first row about half again as high (its number as big as it fits), a widget lower; a cell = its label on top, the value with its unit
// under it (valUnit). The lap page (lapNo) shows the lap just finished for LAP_SECS after a lap (lapView).
function bigPage(dc, F, S, P, ids, R, now) {
  const c = S / 2, G = gap(S), Rv = ids.includes('lapNo') ? lapView(R, now) : R, five = ids.length > 4;
  const top = five ? bigHead(dc, S, P, ids[0], Rv, now) + G : S * .08, bot = S * .91, rows = bigRows(five ? ids.slice(1) : ids);
  let sw = 0; const wt = rows.map((r, i) => isWidget(r[0]) ? .8 : (i === 0 ? 1.45 : 1)); for (let i = 0; i < wt.length; i++) sw += wt[i];
  let y0 = top;
  dc.setColor(P.line); dc.setPenWidth(pw(S * .006 > 2 ? S * .006 : 2));
  for (let i = 0; i < rows.length - 1; i++) { y0 += (bot - top) * wt[i] / sw; const q = .25 - (y0 / S - .5) * (y0 / S - .5), hw = Math.sqrt(q > 0 ? q : 0) * S - S * .05; dc.drawLine(c - hw, y0, c + hw, y0); }
  dc.setPenWidth(1); y0 = top;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], y1 = y0 + (bot - top) * wt[i] / sw, a = y0 + G, b = y1 - G;
    if (isWidget(r[0])) { if (r[0] === 'hrBar') hrBarW(dc, F, S, P, Rv, a, b); else elevW(dc, S, P, Rv, a, b); }
    else if (r.length === 1) bigCell(dc, F, S, P, r[0], Rv, now, c, T(S * .8), a, b, i === 0 ? .3 : .2, null, true);
    else bigPair(dc, F, S, P, r, Rv, now, a, b);
    y0 = y1;
  }
}
// two numbers side by side (the separator between them) with their labels; where the labels do not fit (font size setting) without
// them, where the numbers do not either one under the other as "2345 m" lines, the last resort only the first
function bigPair(dc, F, S, P, r, R, now, a, b) {
  const c = S / 2, G = gap(S), hw = half(S, a, a + (b - a) * .7, R0), w = T(hw - 2 * G), FS = FIELDS[F.sp] || FIELDS.other, v = [fieldText(r[0], R, now), fieldText(r[1], R, now)];
  const xs = [c - hw / 2, c + hw / 2], lb = [0, 1].map(j => { const fd = FS[r[j]] || { l: r[j] }; return pickC(dc, fd.l.toUpperCase() + '|' + shortLab(r[j]), XT, w - (r[j] === 'hr' ? T(S * .05) : 0)); });
  const ly = a + up(dc, XT), lt = ly + dn(dc, XT, 'L') + G;
  const side = pairOk(dc, xs[0], v[0], w, b, b - a) && pairOk(dc, xs[1], v[1], w, b, b - a);
  const labs = side && pairLab(dc, xs[0], ly, lb[0], w) && pairLab(dc, xs[1], ly, lb[1], w) && pairOk(dc, xs[0], v[0], w, b, b - lt) && pairOk(dc, xs[1], v[1], w, b, b - lt);
  if (side) {
    dc.setColor(P.line); dc.setPenWidth(pw(S * .006 > 2 ? S * .006 : 2)); dc.drawLine(c, a, c, b); dc.setPenWidth(1);
    // 1.12.1 (the owner: "152 bpm" was much smaller than the distance beside it): both numbers in one size, the smaller of the fonts
    // each number alone would take; its unit small beside it where it fits, else it goes (valIn's second pass; the label says it)
    const fs = [0, 1].map(j => { const x = c + (j === 0 ? -hw / 2 : hw / 2); return labs ? bigCell(dc, F, S, P, r[j], R, now, x, w, a, b, .15, null, false) : valIn(dc, x, (a + b) / 2, v[j], '', valFonts(.15, isNum(v[j])).concat([LA, ME, SM, XT]), w, a, b, P, false); });
    const f = fm(dc, fs[0])[3] <= fm(dc, fs[1])[3] ? fs[0] : fs[1], fl = isNum(v[0]) === isNum(v[1]) ? [f] : null; // digits and letters: each its own (number fonts)
    for (let j = 0; j < 2; j++) { const x = c + (j === 0 ? -hw / 2 : hw / 2); if (labs) bigCell(dc, F, S, P, r[j], R, now, x, w, a, b, .15, fl, true); else valIn(dc, x, (a + b) / 2, v[j], (FS[r[j]] || { u: '' }).u, fl || [fs[j]], w, a, b, P, true); }
    return;
  }
  const ln = [0, 1].map(j => v[j] + ((FS[r[j]] || { u: '' }).u ? ' ' + FS[r[j]].u : '')), lh = inkH(dc, XT) + G, k = 2 * lh - G <= b - a ? 2 : 1;
  for (let j = 0; j < k; j++) { const y = (a + b) / 2 - (k - 1) * lh / 2 + j * lh + (up(dc, XT) - dn(dc, XT, 'g')) / 2; put(dc, c, y, XT, ln[j], T(S * .8), P.fg, false, R0); }
}
/** bigPair: the number t centred on x fits w, the circle and the height h above b (Draw.mc pairOk; 1.13.3: kept by its shape, MX) */
function pairOk(dc, x, t, w, b, h) {
  const key = 'o#' + shape(t) + '#' + x + '#' + w + '#' + b + '#' + h, q = MX.m.get(key); if (q != null) return q;
  const y = b - h / 2, m = roomC(dc, x, y, XT, t, R0), ok = up(dc, XT) + dn(dc, XT, t) <= h && dc.getTextWidthInPixels(t, XT) <= (w < m ? w : m);
  if (MX.m.size >= MX_MAX) MX.m = new Map(); MX.m.set(key, ok); return ok;
}
/** bigPair: the label t centred on x at ly fits w and the circle (Draw.mc pairLab; 1.13.3: kept, MX) */
function pairLab(dc, x, ly, t, w) {
  const key = 'l#' + t + '#' + x + '#' + ly + '#' + w, q = MX.m.get(key); if (q != null) return q;
  const tw = dc.getTextWidthInPixels(t, XT), ok = tw <= w && tw <= roomC(dc, x, ly, XT, t, R0);
  if (MX.m.size >= MX_MAX) MX.m = new Map(); MX.m.set(key, ok); return ok;
}
/** 1.13.3 (Draw.mc twC): the width of a text, kept by its shape (MX: the digits are one width) */
function twC(dc, t, f) {
  if (FM.k !== dcKey(dc)) cacheFor(dc);
  const key = 'w#' + shape(t) + '#' + f, q = MX.m.get(key); if (q != null) return q;
  const r = dc.getTextWidthInPixels(t, f); if (MX.m.size >= MX_MAX) MX.m = new Map(); MX.m.set(key, r); return r;
}
/** 1.13.3 (Draw.mc pickC): pick of a fixed text (a label's long or short form), kept (MX) */
function pickC(dc, t, f, w) {
  const key = 'p#' + t + '#' + f + '#' + w, q = MX.m.get(key); if (q != null) return q;
  const r = pick(dc, t, f, w, false); if (MX.m.size >= MX_MAX) MX.m = new Map(); MX.m.set(key, r); return r;
}
// one number of bigPage: the label (short where the long does not fit; the heart rate with the heart) and the value in a..b
// (1.12.1: fl = the fonts for the value, null = valUnit's for px; draw false = nothing drawn, only the value's font returned)
function bigCell(dc, F, S, P, id, R, now, x, mw, a, b, px, fl, draw) {
  const FS = FIELDS[F.sp] || FIELDS.other, fd = FS[id] || { l: id, u: '' }, hrt = id === 'hr', hs = hrt ? T(S * .05) : 0, ly = a + up(dc, XT);
  const lm = roomC(dc, x, ly, XT, 'A', R0) - hs, lw = mw - hs < lm ? mw - hs : lm, lab = pf(dc, fd.l.toUpperCase() + '|' + shortLab(id), XT, lw, false);
  if (draw) txt(dc, x + (hrt ? S * .022 : 0), ly, XT, lab, P.lbl);
  if (draw && hrt) heart(dc, x + S * .022 - twC(dc, lab, XT) / 2 - S * .035, ly, S * .034, P.hr);
  const v = fieldText(id, R, now), vt = ly + dn(dc, XT, lab) + gap(S);
  return valIn(dc, x, (vt + b) / 2, v, px < .2 && v.length > 4 || !draw ? '' : fd.u, fl || valFonts(px, isNum(v)).concat([LA, ME, SM, XT]), mw, vt, b, P, draw); // measured without the unit
}
// the heart rate zone bar: the heart rate and its zone (the zone's colour) on top, the five zones as a bar under it, the zone now full
// height, the others thin, a marker over the heart rate's place (the profile's zones F.hrZ, else 50..100 % of the max)
function hrBarW(dc, F, S, P, R, a, b) {
  const c = S / 2, G = gap(S), hr = R.hr > 0 ? R.hr : 0, mx = R.hrMax > 0 ? R.hrMax : 190, z = F.hrZ || [T(mx * .5), T(mx * .6), T(mx * .7), T(mx * .8), T(mx * .9), mx];
  const zc = [P.dim, P.wCool, P.good, P.wWarm, P.bad]; let zi = -1; for (let i = 0; i < 5; i++) if (hr >= z[i]) zi = i;
  const bh = S * .035 > 5 ? S * .035 : 5, mk = S * .022, by = b - bh, t = hr > 0 ? 'Z' + (zi + 1) + '  ' + hr : 'ZONE --|--', tb = by - mk * 2 - G;
  const f = fontIn(dc, t.split('|')[0], [SM, XT], T(S * .6), tb - a), ty = (a + tb) / 2 + (up(dc, f) - dn(dc, f, t)) / 2;
  if (ty - up(dc, f) >= a - G) {
    const tw = dc.getTextWidthInPixels(t.split('|')[0], f), hs = S * .045, x0 = c - (tw + hs + G) / 2;
    heart(dc, x0 + hs / 2, ty, hs, hr > 0 ? P.hr : P.dim); txtL(dc, x0 + hs + G, ty, f, t.split('|')[0], hr > 0 && zi >= 0 ? zc[zi] : P.fg);
  }
  const hw = half(S, by - mk * 2, b, R0) - S * .06, x0 = c - hw, sw = 2 * hw / 5;
  for (let i = 0; i < 5; i++) { const on = i === zi, h = on ? bh : bh / 2; dc.setColor(zc[i]); dc.fillRectangle(x0 + i * sw + 1, by + (bh - h) / 2, sw - 2, h); }
  if (zi >= 0) { const lo = z[zi], hi = zi < 4 ? z[zi + 1] : z[5], p = hi > lo ? (hr - lo) / (hi - lo) : 0; tri(dc, x0 + zi * sw + sw * (p < 0 ? 0 : (p > 1 ? 1 : p)), by - mk, mk, false, P.fg); }
}
// the elevation profile of the ride so far (R.el, a point every R.elDm metres) as grey columns, the last (now) orange, the altitude above it
function elevW(dc, S, P, R, a, b) {
  const c = S / 2, G = gap(S), t = R.alt == null ? 'ELEVATION --|ALT --' : 'ELEVATION ' + Math.round(R.alt) + ' M|ALT ' + Math.round(R.alt) + ' M', ly = a + up(dc, XT);
  put(dc, c, ly, XT, t, T(S * .7), P.lbl, false, R0);
  const top = ly + dn(dc, XT, 'L') + G, el = R.el || [], n = el.length; if (n < 2 || b - top < S * .04) return;
  const hw = half(S, top, b, R0) - S * .05, x0 = c - hw, cw = 2 * hw / n; let lo = el[0], hi = el[0];
  for (let i = 1; i < n; i++) { if (el[i] < lo) lo = el[i]; if (el[i] > hi) hi = el[i]; }
  if (hi - lo < 20) { const m = (hi + lo) / 2; lo = m - 10; hi = m + 10; }
  for (let i = 0; i < n; i++) { const h = 2 + (b - top - 2) * (el[i] - lo) / (hi - lo); dc.setColor(i === n - 1 ? P.acc : P.dim); dc.fillRectangle(x0 + i * cw, b - h, cw > 2 ? cw - 1 : cw, h); }
}
// 1.12.: DRINK / EAT over the page for FUEL_S seconds (a tap or BACK closes it): an orange band with the word and when the next one is due,
// "BACK: ok" under it. 1.13.5: flat (see prFlash): no header line any more (the page's bigHead under it was the deepest path), the layout
// measured once per reminder and minute (fuelLay, LC.fb), the frame only fills and writes
function fuelBanner(dc, F, S, P, R) {
  const k = F.fuel.k, kc = k === 'eat' ? 1 : (k === 'both' ? 2 : 0), nx = kc === 0 ? R.drk - R.t : R.eak - R.t, mins = T((nx + 59) / 60);
  let q = LC.fb; if (!q || q[0] !== kc || q[1] !== mins || q[2] !== S) { q = fuelLay(dc, S, kc, mins); LC.fb = q; }
  const c = S / 2; pill(dc, c, S * .5, q[3], S * .34, P.acc); // clear of the page dots
  txt(dc, c, q[5], q[4], q[6], P.ink); txt(dc, c, q[8], XT, q[7], P.ink);
  if (q[9] > 0) txt(dc, c, q[9], XT, q[10], P.lbl);
}
/** the band's layout: [kind, minutes, S, band width, word font, word y, word, next text, its y, "BACK: ok" y (0 none), its text] */
function fuelLay(dc, S, kc, mins) {
  const c = S / 2, G = gap(S), w = kc === 1 ? 'EAT' : (kc === 2 ? 'EAT & DRINK|EAT + DRINK|FUEL' : 'DRINK'), w0 = w.split('|')[0];
  const by = S * .5, bh = S * .34, bw = 2 * half(S, by - bh / 2, by + bh / 2, R0) - S * .12, mw = T(bw - S * .08);
  const nt = 'Next in ' + mins + ' min', ny = by + bh / 2 - 3 * G - dn(dc, XT, nt); // clear of the pill's round ends
  const wf = fontIn(dc, w0, [LA, ME, SM], mw, ny - up(dc, XT) - G - (by - bh / 2 + G)), wy = (by - bh / 2 + G + ny - up(dc, XT) - G) / 2 + (up(dc, wf) - dn(dc, wf, 'D')) / 2;
  const wm = roomC(dc, c, wy, wf, w0, R0), nm = roomC(dc, c, ny, XT, nt, R0), hy = below(dc, by + bh / 2, XT, 0), hm = roomC(dc, c, hy, XT, 'BACK: ok', R0);
  return [kc, mins, S, bw, wf, wy, pf(dc, w, wf, mw < wm ? mw : wm, false), pf(dc, nt, XT, mw < nm ? mw : nm, false), ny, hy + dn(dc, XT, 'B') <= S * .9 ? hy : 0, pf(dc, 'BACK: ok', XT, hm, false)];
}

/* ---- 1.12.2 (the configurator): the 6-field screen and the map screen without a route ---- */
// six numbers: one in the narrow top, two pairs in the wide middle (the separator between), one in the narrow bottom; a single as bigCell,
// a pair as bigPair draws it (both numbers in one size, the labels where they fit). Three rows of two left the top and bottom pair
// so narrow that a time (1:12:34) shrank to the smallest font on the fenix 8.
function gridPage(dc, F, S, P, ids, R, now) {
  const c = S / 2, G = gap(S), top = S * .08, bot = S * .92, wt = [.95, 1.05, 1.05, .95], rows = [[ids[0]], [ids[1], ids[2]], [ids[3], ids[4]], [ids[5]]];
  let y0 = top;
  dc.setColor(P.line); dc.setPenWidth(pw(S * .006 > 2 ? S * .006 : 2));
  for (let i = 0; i < 3; i++) { y0 += (bot - top) * wt[i] / 4; const q = .25 - (y0 / S - .5) * (y0 / S - .5), hw = Math.sqrt(q > 0 ? q : 0) * S - S * .05; dc.drawLine(c - hw, y0, c + hw, y0); }
  dc.setPenWidth(1); y0 = top;
  for (let i = 0; i < 4; i++) { const y1 = y0 + (bot - top) * wt[i] / 4, r = rows[i];
    if (r.length === 1) bigCell(dc, F, S, P, r[0], R, now, c, T(S * .62), y0 + G, y1 - 2 * G, .2, null, true); else bigPair(dc, F, S, P, r, R, now, y0 + G, y1 - 2 * G);
    y0 = y1; }
}
// a graphic alone: the heart rate zone bar or the elevation profile in the middle of the screen (clear of the narrow top and bottom)
function widgetPage(dc, F, S, P, id, R) { const a = S * .22, b = S * .72; if (id === 'hrBar') hrBarW(dc, F, S, P, R, a, b); else elevW(dc, S, P, R, a, b); }
/** the scale bar's length: the largest of 1-2-5 steps (m) that is at most mx metres */
export function niceM(mx) { let m = 10; for (const k of [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000]) if (k <= mx) m = k; return m; }
export const mTxt = m => m >= 1000 ? (m / 1000) + ' km' : m + ' m';
// the track so far (R.trk: [x east, y north] in metres, a point every TRK_M), north up, fitted into the box x, y, w, h (at least 200 m
// across): grey line, the start a white square, now the orange dot; returns the metres a pixel stands for (0: no track yet)
export function trackIn(dc, S, P, R, x, y, w, h) {
  const t = R && R.trk ? R.trk : [], n = t.length; if (n < 2) return 0;
  let x0 = t[0][0], x1 = x0, y0 = t[0][1], y1 = y0;
  for (let i = 1; i < n; i++) { const p = t[i]; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  const ex = x1 - x0 > 200 ? x1 - x0 : 200, ey = y1 - y0 > 200 ? y1 - y0 : 200, k = w / ex < h / ey ? w / ex : h / ey, ox = x + (w - (x1 - x0) * k) / 2, oy = y + (h - (y1 - y0) * k) / 2;
  const X = p => ox + (p[0] - x0) * k, Y = p => oy + (y1 - p[1]) * k;
  dc.setColor(P.path); dc.setPenWidth(pw(S * .014)); for (let i = 1; i < n; i++) dc.drawLine(X(t[i - 1]), Y(t[i - 1]), X(t[i]), Y(t[i]));
  dc.setPenWidth(1); dc.setColor(P.fg); dc.fillRectangle(X(t[0]) - S * .016, Y(t[0]) - S * .016, S * .032, S * .032);
  const e = t[n - 1]; dc.setColor(P.acc); dc.fillCircle(X(e), Y(e), S * .034); dc.setColor(P.fg); dc.fillCircle(X(e), Y(e), S * .019);
  return 1 / k;
}
// the north mark: an orange triangle pointing up with N under it, centred on x, its top at y; returns its ink bottom
export function northMark(dc, S, P, x, y) { const s = S * .03; dc.setColor(P.acc); dc.fillPolygon([[x, y], [x + s, y + s * 1.6], [x - s, y + s * 1.6]]); const ty = y + s * 1.6 + gap(S) + up(dc, XT); txt(dc, x, ty, XT, 'N', P.fg); return ty + dn(dc, XT, 'N'); }
// the scale bar centred on x at y (a line with end ticks, its length under it): the 1-2-5 step that fits mw px at mpp metres a pixel
export function scaleBar(dc, S, P, x, y, mw, mpp) {
  const m = niceM(mw * mpp), w = m / mpp, tk = S * .02; dc.setColor(P.fg); dc.setPenWidth(pw(S * .008 > 2 ? S * .008 : 2));
  dc.drawLine(x - w / 2, y, x + w / 2, y); dc.drawLine(x - w / 2, y - tk, x - w / 2, y); dc.drawLine(x + w / 2, y - tk, x + w / 2, y); dc.setPenWidth(1);
  const ly = y + gap(S) + up(dc, XT); txt(dc, x, ly, XT, mTxt(m), P.lbl); return ly + dn(dc, XT, 'm');
}
// the map screen of a ride without a route: the north mark on top, the track in the middle, the scale bar at the bottom
function trackPage(dc, S, P, R) {
  const c = S / 2, G = gap(S), nb = northMark(dc, S, P, c, S * .08), sy = S * .8, by = nb + G, bh = sy - S * .03 - by, bw = S * .7;
  const mpp = trackIn(dc, S, P, R, c - bw / 2, by, bw, bh);
  if (mpp > 0) scaleBar(dc, S, P, c, sy, S * .3, mpp);
  else put(dc, c, S * .5, SM, 'NO TRACK YET|NO TRACK', T(S * .8), P.lbl, false, R0);
}

/* ---- 1.14.0 (garmin/source/Nav.mc): on the watch every list screen is a WatchUi.CustomMenu the firmware scrolls itself; Nav.drawRow /
 *      drawHead draw each row, the title and the footer from Draw.labelOf / subOf / iconOf / rightOf / titleOf / footOf. The preview draws
 *      the same rows in the same item heights (Nav.build) with the selection in the middle, the title above the first row and the footer
 *      under the last. Where the firmware puts its rows on a round screen is its own business (not documented): this is the closest
 *      reading, not a copy. 1.14.1: all the lists the watch shows natively (Nav.isNative), not only the start list and its neighbours,
 *      so the preview shows the pause list, the strength lists, the end and save questions, More, Route, History and the scan lists as
 *      the watch does. ---- */
export const NAV_SCR = [SCR.HOME, SCR.MENU, SCR.TODAY, SCR.TPICK, SCR.AREAS, SCR.PICK, SCR.MORE, SCR.SMODE, SCR.RPICK, SCR.END, SCR.SAVEQ, SCR.PAUSE, SCR.HIST, SCR.SUPP];
/** Nav.isNative: a list screen with rows and no flash; the trainer's / power meter's step only while it lists what it found */
export function navOn(F, now = 0) {
  const s = F.scr; if (F.flash) return false;
  if (s === SCR.TSCAN) { const v = shown(F.link); return (v === 'scan' || v === 'off') && F.link.list.length > 0; }
  if (s === SCR.PSCAN) { const w = shown(F.pm); return !spwOn(F, now) && (w === 'scan' || w === 'off') && F.pm.list.length > 0; }
  return NAV_SCR.includes(s) && listItems(F).length > 0;
}
/** row i's label, sub line ("long|short", null none; dc / S only for the exercise list), icon (null none), value on the right, the
 *  settings row (set apart), the highlighted row (today's) */
export function navLab(F, i) { const s = F.scr; if (s === SCR.HOME) return homeLabel(F, homeItems(F)[i]); const l = s === SCR.MENU ? F.menu : listItems(F); return i >= 0 && i < l.length ? l[i] : ''; }
export function navSub(F, i, dc, S) {
  const s = F.scr;
  if (s === SCR.PICK) return pickSub(dc, F, S, i);
  if (s === SCR.SMODE) {
    const ws = workouts(F);
    if (i === 0) return 'Time and heart rate, no sets|Timed, no sets|Timed'; // 1.14.0: Free session
    if (i === 1 || i - 2 >= ws.length) return 'Choose exercises|Exercises';
    const it = ws[i - 2].it; let n = 0; for (let j = 0; j < it.length; j++) n += it[j][1] | 0;
    const ne = plural(it.length, 'exercise', 'exercises');
    if (ws[i - 2].std) return 'Standard, ' + ne + '|Standard';
    return ne + ', ' + n + ' sets|' + ne + '|' + n + ' sets';
  }
  if (s === SCR.MORE) { const m = F.cfg.more; return i >= 0 && i < m.length ? GROUP[groupOf(m[i][0])] || 'Other sports' : null; }
  if (s === SCR.RPICK) {
    const l = F.routes; if (!l || i <= 0 || i - 1 >= l.length) return i <= 0 ? 'Data pages only' : null;
    const r = l[i - 1], cl = Math.round(r.climb || 0), km = kmTxt(r.dist || 0) + ' km'; return km + (cl > 0 ? ', ' + cl + ' m up|' + km : '');
  }
  if (s === SCR.HIST) return i >= 0 && i < F.hist.length ? histSub(F.hist[i]) : null;
  if (s === SCR.TSCAN) return tscanSub(F, i);
  if (s === SCR.PSCAN) return i >= F.pm.list.length ? 'Ride without power|No power' : (F.pm.want === F.pm.list[i].name ? 'Last used, START connects|Last used' : 'Power meter, START connects|Power meter');
  if (s === SCR.HOME) return homeSub(F, homeItems(F)[i]);
  if (s === SCR.TODAY) { const e = todayOf(F, F.dsp); return e && i === 0 ? daySub(e) : null; }
  if (s === SCR.TPICK) return tSub(F, i);
  if (s === SCR.SUPP) { const E = F.rr && F.rr.P.eb; return !E || i <= 0 ? null : (i > E.md.length ? 'Lasts to the finish' : E.md[i - 1][1] + ' %'); } // 1.15.0
  if (s === SCR.MENU) return F.menu[i] === MENU.CONN && F.acct ? F.acct : (F.menu[i] === MENU.CUES ? RC_LABS[F.rcm] : null); // 1.14.5: Round cues' setting
  return null;
}
/** 1.15.1: a Bluetooth name as a sub line: a long one also as its last words, up to 16 characters (its number tells two of a kind apart) */
function btSub(n) {
  if (n.length <= 17) return n;
  const t = n.slice(n.length - 16), i = t.indexOf(' ');
  return n + '|' + (i >= 0 && i < 15 ? t.slice(i + 1) : t);
}
/** 1.15.1: a trainer's row: with a name of the account's its Bluetooth name, the one used last marked, else what it can do (Draw.tscanSub) */
function tscanSub(F, i) {
  const L = F.link, x = L.list[i]; if (!x) return 'Ride without a trainer|No trainer';
  const n = x.name, u = n === L.want;
  if (nickOf(F, n) !== n) return u ? 'Last used, ' + n + '|' + btSub(n) : btSub(n);
  if (u) return x.ftms ? 'Last used, ERG|Last used' : 'Last used, no ERG|Last used';
  return x.ftms ? 'Smart trainer, ERG|Smart trainer' : 'Power only, no ERG|Power only';
}
export function navIcon(F, i) {
  const s = F.scr;
  if (s === SCR.HOME) { const k = homeItems(F)[i]; return k === SET_ROW ? 'set' : k; }
  if (s === SCR.TODAY) return F.dsp;
  if (s === SCR.MENU) return F.menu[i] === MENU.HIST ? 'hist' : null;
  if (s === SCR.HIST) return i >= 0 && i < F.hist.length ? F.hist[i][H_K] : null;
  if (s === SCR.MORE) return 'more';
  if (s === SCR.TSCAN) return i < F.link.list.length ? 'trainer' : null;
  if (s === SCR.AREAS) return i < AREAS.length ? (F.areas & (1 << i) ? 'chk1' : 'chk0') : null; // 1.14.0: the firmware's toggles (Menu2 ToggleMenuItem), drawn as boxes
  return null;
}
/** Draw.rightOf: a history entry's state (SENT once it went to RIDEFRAME, else SAVED on the watch) */
export const navRight = (F, i) => F.scr === SCR.HIST && i >= 0 && i < F.hist.length ? (F.hist[i][H_UP] === 1 ? 'SENT' : 'SAVED') : null;
/** the sub line is a name (cut at its end, no variants): today's workout, the account */
export const navSubU = (F, i) => (F.scr === SCR.HOME && homeItems(F)[i] !== SET_ROW) || (F.scr === SCR.TODAY && i === 0) || F.scr === SCR.MENU || navHot(F, i);
export const navSet = (F, i) => F.scr === SCR.HOME && homeItems(F)[i] === SET_ROW;
export const navHot = (F, i) => i === 0 && ((F.scr === SCR.TODAY && !!todayOf(F, F.dsp)) || (F.scr === SCR.TPICK && F.tlev === 0 && !!todayOf(F, 'trainer')));
/** 1.15.0: a row that cannot be chosen (Draw.offOf): a route without heights */
export const navOff = (F, i) => F.scr === SCR.TPICK && F.tlev === T_RT && !!F.routes && i >= 0 && i < F.routes.length && !F.routes[i].h;
/** the title [long, short] (Draw.titleOf) and the lines under the list [text, colour, a name] (Draw.footOf) */
export function navTitle(F) {
  const s = F.scr;
  if (s === SCR.HOME) return ['RIDEFRAME', 'RIDEFRAME'];
  if (s === SCR.PICK) return pickTitle(F); // 1.14.3
  if (s === SCR.SMODE) return ['STRENGTH', 'STRENGTH'];
  if (s === SCR.END) return F.endConf ? ['DISCARD?', 'DISCARD?'] : ['END WORKOUT?', 'END?'];
  if (s === SCR.SAVEQ) return ['SAVE AS WORKOUT?', 'SAVE?'];
  if (s === SCR.MORE) return ['MORE SPORTS', 'MORE'];
  if (s === SCR.MENU) return F.start ? ['MENU', 'MENU'] : ['HISTORY & SETTINGS|SETTINGS', 'SETTINGS'];
  if (s === SCR.PAUSE) {
    const t = clock(pausedTime(F)), sp = (F.rec ? sportName(F) : (F.tr ? 'Trainer' : 'Strength')).toUpperCase();
    return F.pz && F.pz.conf ? ['DISCARD ' + sp + '?', 'DISCARD?'] : [sp + ' ' + t, t];
  }
  if (s === SCR.RPICK) return ['ROUTE', 'ROUTE'];
  if (s === SCR.HIST) return ['HISTORY', 'HISTORY'];
  if (s === SCR.TSCAN) return ['INDOOR TRAINER', 'TRAINER'];
  if (s === SCR.PSCAN) return ['POWER METER', 'POWER'];
  if (s === SCR.TODAY) { const t = (HOME[F.dsp] || '').toUpperCase(); return [t, t]; }
  if (s === SCR.AREAS) return [AREA_Q, null]; // 1.14.0: Menu2's :title, as the firmware writes it
  if (s === SCR.SUPP) return ['SUPPORT', 'SUPPORT']; // 1.15.0
  if (F.tlev === T_RT) return ['ROUTE', 'ROUTE'];
  if (F.tlev === 1) return ['TRAINING', 'TRAINING'];
  if (F.tlev === 2) { const t = catName(F.tcat).toUpperCase(); return [t, t]; }
  return ['INDOOR TRAINER', 'TRAINER'];
}
export function navFoot(F, P, sum, now = 0) {
  const s = F.scr;
  if (s === SCR.END) { const ns = plural(F.sets.length, 'set', 'sets'); return [[ns + ', ' + clock(now - F.start - F.pauseT) + '|' + ns, P.lbl, false]]; }
  if (s === SCR.RPICK) return F.routes && !F.routes.length ? [['Send routes from the phone|Send from the phone|From the phone|From phone', P.lbl, false]] : [];
  if (s === SCR.TSCAN || s === SCR.PSCAN) return [['Searching, START connects|Searching', P.lbl, false]];
  if (s === SCR.PICK) { const k = F.sets.length; return k > 0 ? [[plural(k, 'set', 'sets') + ' done', P.lbl, false]] : []; }
  if (s === SCR.SAVEQ) {
    const q = F.saveq; if (!q) return [];
    let n = 0; for (let i = 0; i < q.it.length; i++) n += q.it[i][1] | 0;
    const ne = plural(q.it.length, 'exercise', 'exercises');
    return [[q.n, P.fg, true], [ne + ', ' + n + ' sets|' + ne + '|' + n + ' sets', P.lbl, false]];
  }
  if (s === SCR.MENU) { return [['v' + VERSION, P.dim, false]]; } // 1.14.0: the version at the bottom (the owner 03.12. / 09.12.: no ms number)
  if (s === SCR.HOME && sum && sum.pts != null) return [[Math.round(sum.pts) + ' pts', P.fg, false]];
  return [];
}
/** Nav.build's item heights: [row, title, footer] */
export function navH(dc, S) {
  const lh = fm(dc, SM)[3] + fm(dc, XT)[3] + 16, lo = T(S * 16 / 100), hi = T(S * 26 / 100);
  return [lh < lo ? lo : (lh > hi ? hi : lh), T(S * 22 / 100), T(S * 18 / 100)];
}
/** the list as the preview shows it: the selection in the middle, the rows that lie on the screen whole (the firmware clips the others) */
function navList(dc, F, S, P, now, sum) {
  const n = F.scr === SCR.MENU ? F.menu.length : listItems(F).length, [ih, th, fh] = navH(dc, S), sel = F.sel < 0 ? 0 : (F.sel >= n ? n - 1 : F.sel), y0 = T(S / 2 - ih / 2) - sel * ih;
  // the half width of the circle (0.03 S margin) at both edges of the box [y, y + h], 0 off the screen: the watch clips a row there, the
  // preview narrows it to that width (so its text shows whole) and leaves out one narrower than 0.5 S
  const half = (y, h) => { const R = S * .47, d = Math.max(Math.abs(y - S / 2), Math.abs(y + h - S / 2)); return d < R ? Math.sqrt(R * R - d * d) : 0; };
  let hw = half(y0 - th / 2, th / 2); if (hw >= S * .25) drawHead(dc, F, S, P, false, y0 - th, S, th, sum, S / 2 - hw, 2 * hw, now);
  // 1.14.1: a row's width is taken where its label is (the band of a SMALL label over an XTINY sub line, as drawRow puts them), not at
  // the corners of its box, which the watch's bezel clips without touching the text; the sub line gets the width at its own band
  const lhh = fm(dc, SM)[3], shh = fm(dc, XT)[3], hs = lhh + shh <= ih * .9;
  for (let i = 0; i < n; i++) {
    const lt = (ih - lhh - (hs && navSub(F, i, dc, S) != null ? shh : 0)) / 2, y = y0 + i * ih, w = i === sel ? S : Math.min(S, 2 * half(y + lt, lhh) / .76); if (w < S * .4 / .76) continue;
    drawRow(dc, F, S, P, i, i === sel, y, w, ih, (S - w) / 2, Math.min(w * .8, 2 * half(y + lt + lhh, shh))); LAY.rows.push([i - sel, (y + ih / 2) / S]);
  }
  hw = half(y0 + n * ih, fh / 2); if (hw >= S * .25) drawHead(dc, F, S, P, true, y0 + n * ih, S, fh, sum, S / 2 - hw, 2 * hw, now);
}
/** Nav.drawRow: row i in the box (0, oy, w, h). 1.14.1 (the owner on the fenix 8: the pill "jumps after" the finger): no filled focus; every
 *  row the same, the focused one a white label (the others grey), its icon orange (the others grey) and a short orange bar left of its
 *  content; a label too wide for SMALL takes TINY before it is cut. The settings row: smaller, a line above it */
export function drawRow(dc, F, S, P, i, foc, oy, w, h, ox = 0, sw = w * .8) { // sw: the preview's width for the sub line (the watch: w * 0.8)
  const c = ox + w / 2, st = navSet(F, i), hot = navHot(F, i);
  const lab = navLab(F, i), sub = navSub(F, i, dc, S), su = navSubU(F, i), ic = navIcon(F, i), rv = navRight(F, i);
  if (st) { dc.setColor(P.line); dc.fillRectangle(ox + w * .3, oy, w * .4, 1); }
  const sf = XT, is = h * (st ? .3 : .42), iw = ic != null ? is + w * .03 : 0, rw = rv != null ? twC(dc, rv, sf) + w * .03 : 0;
  const tw = T(w * .72 - iw - rw); let lf = st ? XT : SM;
  if (!st && twC(dc, String(lab).split('|')[0], lf) > tw) lf = TI; // 1.14.1: one font step down before the label is cut
  const lhh = fm(dc, lf)[3], shh = fm(dc, sf)[3], hs = sub != null && lhh + shh <= h * .9, top = (h - lhh - (hs ? shh : 0)) / 2; // a big font size: the label only
  const lt = pf(dc, lab, lf, tw, true), lw = twC(dc, lt, lf);
  const x0 = c - (iw + lw + rw) / 2, ly = oy + top + lhh / 2;
  if (foc) { const bw = w * .014 + 1, bh = lhh * .7; dc.setColor(P.acc); dc.fillRectangle(x0 - w * .035 - bw, ly - bh / 2, bw, bh); } // the bar
  if (ic != null) (ic === 'chk0' || ic === 'chk1' ? chkBox : icon)(dc, ic, x0 + is / 2, ly, is, foc ? P.acc : P.dim);
  txtL(dc, x0 + iw, ly, lf, lt, foc && !navOff(F, i) ? P.fg : (hot ? P.acc : P.dim));
  if (rv != null) txtL(dc, x0 + iw + lw + w * .03, ly, sf, rv, P.dim);
  if (hs) txt(dc, c, oy + top + lhh + shh / 2, sf, pf(dc, sub, sf, T(sw), su), P.dim);
}
/** Nav.drawHead: the title (foot false; the start list's in orange) or the lines under the list, in the box (0, oy, w, h) */
export function drawHead(dc, F, S, P, foot, oy, w, h, sum, ox = 0, tw = w, now = 0) {
  const c = ox + tw / 2; w = tw; // the preview's box: the width that is on the screen at its y
  if (!foot) { const t = navTitle(F), tv = t[1] == null || lastV(t[0]) === t[1] ? t[0] : t[0] + '|' + t[1]; txt(dc, c, oy + h * .62, XT, pf(dc, tv, XT, T(w * .6), t[1] == null), F.scr === SCR.HOME ? P.acc : P.dim); return; }
  const ls = navFoot(F, P, sum, now), lh = fm(dc, XT)[3]; let y = oy + h * .3;
  if (F.scr === SCR.PICK) ls.push(['MENU', P.acc, false]); // the footer opens the strength menu by touch (Nav.footer)
  for (let k = 0; k < ls.length && y + lh / 2 <= oy + h; k++) { const l = ls[k]; txt(dc, c, y, XT, pf(dc, l[0], XT, T(w * .6), l[2] === true), l[1]); y += lh; }
}
