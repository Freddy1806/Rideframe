// 1.12.2: a data screen on a rectangular bike computer (Edge 540 / 840: 246 x 322, Edge 1040: 282 x 470, js/watchdc.js EDGE) for the
// phone's screen editor, drawn like js/watchscreens.js draws the watch's: on a js/watchdc.js Dc (Monkey C's calls), the same fields
// (js/watchfields.js fieldText), the same palette. A status line on top (clock, battery), then the fields in rows of one or two cells
// (rectRows: the first one alone and higher), a graphic over the whole width; the map screen with the track or the route.
// tools/watch-layout.mjs checks every Edge scene of tools/watch-scenes.mjs (EDGE_SCENES) on both sizes. The Edge app is not built yet.
import { G } from './watchdc.js';
import { FIELDS, fieldText, isWidget } from './watchfields.js';
import { routeInfo } from './watchflow.js';
import { up, dn, inkH, shortLab, isNum, trackIn, northMark, scaleBar, turnArrow } from './watchscreens.js';

const VC = G.TEXT_JUSTIFY_CENTER | G.TEXT_JUSTIFY_VCENTER, VL = G.TEXT_JUSTIFY_LEFT | G.TEXT_JUSTIFY_VCENTER;
const { FONT_XTINY: XT, FONT_TINY: TI, FONT_SMALL: SM, FONT_MEDIUM: ME, FONT_LARGE: LA, FONT_NUMBER_MILD: NMI, FONT_NUMBER_MEDIUM: NME, FONT_NUMBER_HOT: NHO, FONT_NUMBER_THAI_HOT: NTH } = G;
const T = v => Math.trunc(v);
const txt = (dc, x, y, f, t, col, al = VC) => { dc.setColor(col); dc.drawText(x, y, f, String(t), al); };
const tw = (dc, t, f) => dc.getTextWidthInPixels(String(t), f);
const hline = (dc, P, x0, x1, y) => { dc.setColor(P.line); dc.setPenWidth(2); dc.drawLine(x0, y, x1, y); dc.setPenWidth(1); };
/** t, or its shorter variants ("long|short") / cut with a dot, so it is at most w wide in font f */
function fitT(dc, t, f, w) { const v = String(t).split('|'); for (const s of v) if (tw(dc, s, f) <= w) return s; let s = v[v.length - 1]; while (s.length > 1 && tw(dc, s + '.', f) > w) s = s.slice(0, -1); dc.cut.add(s + '.'); return s + '.'; }

/** the rows of n numbers: up to 3 one a row, else the first alone (two alone for an even count below 10), the rest in pairs */
export function rowPattern(n) { if (n <= 3) return Array(n).fill(1); if (n >= 10) return Array(n / 2).fill(2); return n % 2 ? [1, ...Array((n - 1) / 2).fill(2)] : [1, 1, ...Array((n - 2) / 2).fill(2)]; }
/** the rows of a screen: the numbers by rowPattern, a graphic a row of its own after the numbers before it */
export function rectRows(ids) {
  const num = ids.filter(x => !isWidget(x)), wi = ids.findIndex(isWidget), out = []; let k = 0;
  if (wi === 0) out.push([ids[0]]);
  for (const n of rowPattern(num.length)) { out.push(num.slice(k, k + n)); k += n; if (wi > 0 && k >= wi && !out.some(r => isWidget(r[0]))) out.push([ids[wi]]); }
  if (wi >= 0 && !out.some(r => isWidget(r[0]))) out.push([ids[wi]]);
  return out;
}
/** 1.12.3 (the owner: "colours on the Edge too", then "stay in our corporate design"): the app's look on the Edge's colour screen:
 *  ink background, paper text, grey labels, Signal Orange the only accent (css/app.css :root), and the app's own zone scale
 *  (js/workouts.js ZONES, by % FTP: blue, green, yellow, orange, red-orange, red). Never a filled field: text stays light on dark. */
export function edgePalette() {
  return { fg: 0xF4F4EF, dim: 0x8B8B85, faint: 0x1D1D1D, ink: 0x0B0B0B, lbl: 0x8B8B85, line: 0x3A3A37, good: 0x2EE59D, bad: 0xFF1F3D, hr: 0xFF1F3D, path: 0x6A6A66, o: 0xFF5A1F, acc: 0xFF5A1F, far: 0x1D1D1D, mip: false,
    wWarm: 0xFFD23F, wRec: 0x2EE59D, wCool: 0x3AA8FF, zPw: [0x3AA8FF, 0x2EE59D, 0xFFD23F, 0xFF5A1F, 0xFF3D1F, 0xFF1F3D], zHr: [0x3AA8FF, 0x2EE59D, 0xFFD23F, 0xFF5A1F, 0xFF1F3D] };
}
/** the zone colour of a live value, shown as a bar on the left edge of its field: heart rate by the profile's zones (F.hrZ, else 50..100 %
 *  of the max), power by the share of the FTP (below 56 / 76 / 91 / 106 / 121 %, above). Averages and everything else: none (-1) */
export const ZONE_HR = ['hr', 'hrZone', 'lapHr'], ZONE_PW = ['power3s', 'power', 'lapPower'];
export function zoneCol(F, P, id, R, now) {
  if (!R || !(ZONE_HR.includes(id) || ZONE_PW.includes(id))) return -1;
  const v = id === 'hrZone' ? R.hr : Number(fieldText(id, R, now)); if (!(v > 0)) return -1;
  if (ZONE_PW.includes(id)) { if (!(F.ftp > 0)) return -1; const q = v / F.ftp * 100, zp = P.zPw || edgePalette().zPw; return zp[[56, 76, 91, 106, 121].filter(l => q >= l).length]; }
  const mx = R.hrMax > 0 ? R.hrMax : 190, z = F.hrZ || [T(mx * .5), T(mx * .6), T(mx * .7), T(mx * .8), T(mx * .9), mx], zh = P.zHr || edgePalette().zHr;
  let zi = -1; for (let i = 0; i < 5; i++) if (v >= z[i]) zi = i; return zi < 0 ? -1 : zh[zi];
}
/** the status line: the clock in the middle, the battery on the right; returns its bottom */
function status(dc, P, R, now) {
  const W = dc.getWidth(), h = T(dc.getHeight() * .065), y = h / 2, d = new Date(now * 1000);
  dc.setColor(P.faint); dc.fillRoundedRectangle(0, 0, W, h, 0); // a band: the texts sit on it
  txt(dc, W / 2, y, XT, d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'), P.fg);
  if (R && R.batt >= 0) txt(dc, W - W * .04, y, XT, R.batt + '%', P.fg, G.TEXT_JUSTIFY_RIGHT | G.TEXT_JUSTIFY_VCENTER);
  return h;
}
/** one Edge screen: ids = the fields, or 'map' / ['map'] (the map screen); F = the flow (sport, route), R = the recording */
export function edgePage(dc, F, P, ids, R, now) {
  const W = dc.getWidth(), H = dc.getHeight(); dc.clear();
  const top = status(dc, P, R, now);
  if (ids === 'map' || ids[0] === 'map') { mapPage(dc, F, P, R, top); return; }
  const rows = rectRows(ids), wt = rows.map((r, i) => isWidget(r[0]) ? 1.2 : (i === 0 && r.length === 1 && rows.length > 2 ? 1.45 : 1)), sw = wt.reduce((a, b) => a + b, 0);
  // one size for the numbers of all pairs of a screen (the owner, 1.12.1: "152 bpm" much smaller than the distance beside it looked wrong;
  // 1.12.3: also from row to row, the 1040 with 8 and 10 fields had big and small rows)
  const ys = []; let y0 = top; for (let i = 0; i < rows.length; i++) { const y1 = y0 + (H - top) * wt[i] / sw; ys.push([y0, y1]); y0 = y1; }
  let pf = null;
  rows.forEach((r, i) => { if (r.length !== 2) return; r.forEach((id, j) => { if (!isNum(fieldText(id, R, now))) return; const f = cell(dc, F, P, id, R, now, j * W / 2, (j + 1) * W / 2, ys[i][0], ys[i][1], null, false); if (pf === null || dc.getFontHeight(f) < dc.getFontHeight(pf)) pf = f; }); });
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]; y0 = ys[i][0]; const y1 = ys[i][1];
    if (i > 0) hline(dc, P, 0, W, y0);
    if (isWidget(r[0])) widget(dc, F, P, r[0], R, 0, W, y0, y1);
    else if (r.length === 1) cell(dc, F, P, r[0], R, now, 0, W, y0, y1);
    else { dc.setColor(P.line); dc.setPenWidth(2); dc.drawLine(W / 2, y0, W / 2, y1); dc.setPenWidth(1);
      r.forEach((id, j) => cell(dc, F, P, id, R, now, j * W / 2, (j + 1) * W / 2, y0, y1, pf && isNum(fieldText(id, R, now)) ? [pf] : null, true)); }
  }
}
/** one field in the box x0..x1, a..b: its label on top, the value with its unit as big as the rest of the box allows (fl: the fonts to
 *  try, null = all); draw false: only the value's font */
function cell(dc, F, P, id, R, now, x0, x1, a, b, fl = null, draw = true) {
  const W = dc.getWidth(), G2 = W * .02 > 3 ? W * .02 : 3, zc = zoneCol(F, P, id, R, now), zw = zc < 0 ? 0 : T(W * .028), fd = (FIELDS[F.sp] || FIELDS.other)[id] || { l: id, u: '' };
  if (draw && zc >= 0) { dc.setColor(zc); dc.fillRoundedRectangle(x0 > 0 ? x0 + 1 : x0, a + 1, zw, b - a - 1, 0); } // the zone bar: the field starts right of it
  x0 += zw; const cw = x1 - x0 - 2 * G2, x = (x0 + x1) / 2, cf = P.fg, cl = P.lbl;
  const lf = b - a > W * .3 ? TI : XT, ly = a + G2 / 2 + up(dc, lf), lab = fitT(dc, fd.l.toUpperCase() + '|' + shortLab(id), lf, cw);
  if (draw) txt(dc, x, ly, lf, lab, cl);
  const v = fieldText(id, R, now), top = ly + dn(dc, lf, lab) + G2 / 2, bot = b - G2, all = isNum(v) ? [NTH, NHO, NME, NMI, LA, ME, SM, XT] : [LA, ME, SM, TI, XT], fonts = fl ? all.slice(all.indexOf(fl[0]) < 0 ? 0 : all.indexOf(fl[0])) : all;
  let f = fonts[fonts.length - 1], uw = 0;
  for (const pass of [0, 1]) {
    const u = pass === 0 && fd.u ? tw(dc, fd.u, XT) + 4 : 0; let ok = false;
    for (const g of fonts) if (tw(dc, v, g) + u <= cw && up(dc, g) + dn(dc, g, v) <= bot - top) { f = g; uw = u; ok = true; break; }
    if (ok) break;
  }
  if (!draw) return f;
  const vw = tw(dc, v, f), vx = x - (vw + uw) / 2, vy = (top + bot) / 2 + (up(dc, f) - dn(dc, f, v)) / 2;
  txt(dc, vx, vy, f, vw > cw ? fitT(dc, v, f, cw) : v, cf, VL);
  if (uw > 0) { const base = vy - dc.getFontHeight(f) / 2 + dc.getFontAscent(f); txt(dc, vx + vw + 4, base - dc.getFontAscent(XT) + dc.getFontHeight(XT) / 2, XT, fd.u, cl, VL); }
}
/** a graphic over the whole width: the heart rate zones (the zone now full height, a marker over the heart rate) or the elevation so far */
function widget(dc, F, P, id, R, x0, x1, a, b) {
  const W = dc.getWidth(), G2 = W * .03, ly = a + G2 / 2 + up(dc, XT);
  if (id === 'hrBar') {
    const hr = R.hr > 0 ? R.hr : 0, mx = R.hrMax > 0 ? R.hrMax : 190, z = F.hrZ || [T(mx * .5), T(mx * .6), T(mx * .7), T(mx * .8), T(mx * .9), mx], zc = P.zHr || [P.dim, P.wCool, P.good, P.wWarm, P.bad];
    let zi = -1; for (let i = 0; i < 5; i++) if (hr >= z[i]) zi = i;
    const bh = (b - a) * .22, by = b - G2 - bh, mk = bh * .45, t = hr > 0 ? 'Z' + (zi + 1) + '  ' + hr + ' bpm' : 'ZONE --', tb = by - mk * 2 - G2 / 2;
    const lab = tb - (ly + dn(dc, XT, 'S') + G2 / 2) >= inkH(dc, SM), top = lab ? ly + dn(dc, XT, 'S') + G2 / 2 : a + G2 / 2; // the label where the zone still fits under it
    if (lab) txt(dc, (x0 + x1) / 2, ly, XT, 'HR ZONES', P.lbl);
    const f = [ME, SM, TI, XT].find(g => up(dc, g) + dn(dc, g, t) <= tb - top && tw(dc, t, g) <= x1 - x0 - 2 * G2) || XT;
    txt(dc, (x0 + x1) / 2, (top + tb) / 2 + (up(dc, f) - dn(dc, f, t)) / 2, f, t, hr > 0 && zi >= 0 ? zc[zi] : P.fg);
    const sw = (x1 - x0 - 2 * G2) / 5;
    for (let i = 0; i < 5; i++) { const h = i === zi ? bh : bh / 2; dc.setColor(zc[i]); dc.fillRectangle(x0 + G2 + i * sw + 1, by + (bh - h) / 2, sw - 2, h); }
    if (zi >= 0) { const lo = z[zi], hi = zi < 4 ? z[zi + 1] : z[5], p = Math.max(0, Math.min(1, hi > lo ? (hr - lo) / (hi - lo) : 0)), mx2 = x0 + G2 + zi * sw + sw * p; dc.setColor(P.fg); dc.fillPolygon([[mx2 - mk, by - mk * 1.6], [mx2 + mk, by - mk * 1.6], [mx2, by - mk * .2]]); }
    return;
  }
  const t = R.alt == null ? 'ELEVATION --' : 'ELEVATION ' + Math.round(R.alt) + ' M'; txt(dc, (x0 + x1) / 2, ly, XT, t, P.lbl);
  const top = ly + dn(dc, XT, 'L') + G2 / 2, el = R.el || [], n = el.length, bot = b - G2 / 2; if (n < 2 || bot - top < 8) return;
  let lo = Math.min(...el), hi = Math.max(...el); if (hi - lo < 20) { const m = (hi + lo) / 2; lo = m - 10; hi = m + 10; }
  const cw = (x1 - x0 - 2 * G2) / n;
  for (let i = 0; i < n; i++) { const h = 2 + (bot - top - 2) * (el[i] - lo) / (hi - lo); dc.setColor(i === n - 1 ? P.acc : P.dim); dc.fillRectangle(x0 + G2 + i * cw, bot - h, cw > 2 ? cw - 1 : cw, h); }
}
/** the map screen: with a route the next turn on top, the line with the position, the km left at the bottom; else the track so far
 *  with the north mark and the scale */
function mapPage(dc, F, P, R, top) {
  const W = dc.getWidth(), H = dc.getHeight(), G2 = W * .03, ri = F.route ? routeInfo(F) : null;
  if (!ri) {
    const nb = northMark(dc, W, P, W - W * .1, top + G2), sy = H - G2 - inkH(dc, XT) - W * .03, mpp = trackIn(dc, W, P, R, G2 * 2, nb + G2, W - G2 * 4, sy - W * .04 - nb - G2);
    if (mpp > 0) scaleBar(dc, W, P, W * .25, sy, W * .3, mpp); else txt(dc, W / 2, (top + H) / 2, SM, 'NO TRACK YET', P.lbl);
    return;
  }
  // the turn band
  const bh = H * .17, by = top + bh / 2; dc.setColor(P.faint); dc.fillRoundedRectangle(0, top, W, bh, 0);
  if (ri.off > 0) { txt(dc, W / 2, by - inkH(dc, SM) / 2, SM, 'OFF ROUTE', P.bad); txt(dc, W / 2, by + inkH(dc, XT) / 2 + 2, XT, (ri.off >= 1000 ? (ri.off / 1000).toFixed(1) + ' km' : ri.off + ' m') + ' away', P.fg); }
  else if (ri.turn) {
    const tn = ri.turn, d = tn.in < 1000 ? Math.round(tn.in / 10) * 10 + ' m' : (tn.in / 1000).toFixed(1) + ' km', ax = W * .14;
    turnArrow(dc, ax, by, bh * .32, tn.dir === 'L', P.acc);
    const df = [LA, ME, SM].find(g => up(dc, g) + dn(dc, g, d) + inkH(dc, XT) + G2 <= bh - G2) || SM, lx = W * .28, y1 = by - (inkH(dc, XT) + G2 / 2) / 2;
    txt(dc, lx, y1, df, d, P.fg, VL); txt(dc, lx, y1 + dn(dc, df, d) + G2 / 2 + up(dc, XT), XT, fitT(dc, tn.txt || 'Turn', XT, W - lx - G2), P.lbl, VL);
  } else txt(dc, W / 2, by, SM, 'FINISH AHEAD', P.acc);
  // the km left
  const fh = H * .11, fy = H - fh / 2, km = (ri.left / 1000).toFixed(ri.left < 100000 ? 1 : 0), kf = [ME, SM, TI].find(g => inkH(dc, g) <= fh - G2) || TI, kw = tw(dc, km, kf), lab = ' km to finish';
  hline(dc, P, 0, W, H - fh); txt(dc, W / 2 - (kw + tw(dc, lab, XT)) / 2, fy, kf, km, P.fg, VL); txt(dc, W / 2 - (kw + tw(dc, lab, XT)) / 2 + kw, fy + (up(dc, kf) - up(dc, XT)) / 2, XT, lab, P.lbl, VL);
  // the line (the route's points are fractions of a 0.6 x 0.38 box: one scale for both axes, kept)
  const r = F.route, pts = r.pts, n = pts.length, y0 = top + bh + G2, h0 = H - fh - G2 - y0, w0 = W - 4 * G2, k = Math.min(w0 / .6, h0 / .38), bw = .6 * k, bhh = .38 * k, bx = (W - bw) / 2, byy = y0 + (h0 - bhh) / 2;
  const X = q => bx + q[0] * bw, Y = q => byy + q[1] * bhh; let tot = 0; const seg = [];
  for (let i = 1; i < n; i++) { const l = Math.hypot(X(pts[i]) - X(pts[i - 1]), Y(pts[i]) - Y(pts[i - 1])); seg.push(l); tot += l; }
  dc.setColor(P.path); dc.setPenWidth(Math.max(2, T(W * .014))); for (let i = 1; i < n; i++) dc.drawLine(X(pts[i - 1]), Y(pts[i - 1]), X(pts[i]), Y(pts[i]));
  const to = ri.pos * tot; let acc = 0, ax = X(pts[0]), ay = Y(pts[0]); dc.setColor(P.acc); dc.setPenWidth(Math.max(3, T(W * .022)));
  for (let i = 1; i < n; i++) { const l = seg[i - 1], x0 = X(pts[i - 1]), yy0 = Y(pts[i - 1]), x1 = X(pts[i]), yy1 = Y(pts[i]);
    if (acc + l >= to) { const q = l > 0 ? (to - acc) / l : 0; ax = x0 + (x1 - x0) * q; ay = yy0 + (yy1 - yy0) * q; dc.drawLine(x0, yy0, ax, ay); break; }
    dc.drawLine(x0, yy0, x1, yy1); acc += l; ax = x1; ay = yy1; }
  dc.setPenWidth(1); dc.setColor(P.fg); dc.fillRectangle(X(pts[n - 1]) - W * .016, Y(pts[n - 1]) - W * .016, W * .032, W * .032);
  dc.setColor(P.acc); dc.fillCircle(ax, ay, W * .034); dc.setColor(P.fg); dc.fillCircle(ax, ay, W * .019);
}
