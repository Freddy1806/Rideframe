// 1.12.2: plausible numbers for the screen previews of the phone's configurator (js/watchcfg.js) and the owner's design pictures
// (tools/cfg-shots.cjs): a recording of each sport 1:12:34 in, drawn by the real screen code (js/watchscreens.js on the watch,
// js/edgescreens.js on an Edge) so a preview is the screen the device shows. Pure, no DOM.
import { newFlow, newRec, routeFace, setRoute, SCR, NEXT_VER, tPages } from './watchflow.js';
import { newLink, newRide, newWk, wkAt } from './watchtrainer.js';
import { compact, defaults } from './watchfields.js';

export const NOW = 1700000000;
/** a ride's track so far, 31 km (m east / north of the start): a loop with a spur, a point every 250 m */
export const DEMO_TRACK = Array.from({ length: 125 }, (x, i) => { const a = i / 124 * Math.PI * 1.7; return [Math.round(5200 * Math.sin(a) + 900 * Math.sin(4 * a)), Math.round(3600 - 3600 * Math.cos(a) + 700 * Math.sin(3 * a))]; });
/** a 62 km route around a lake (lat / lon), its turns, as GET /api/watch/route sends it */
const ROUTE = (() => { const p = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 2; p.push([47.45 + .085 * Math.sin(a) + .012 * Math.sin(3 * a), 8.6 + .14 * Math.cos(a) + .02 * Math.cos(5 * a)]); }
  return { id: 'lake', name: 'Lake loop', dist: 62400, p, turns: [[24800, 'R'], [31000, 'L'], [52000, 'R']] }; })();
const EL = Array.from({ length: 58 }, (x, i) => Math.round(420 + 180 * Math.sin(i / 11) + 120 * Math.sin(i / 4.3) + i * 4));
/** the flow of a recording in sport sp with plausible numbers (route: with the lake route, 23.8 km in) */
export function demoFlow(sp, o = {}) {
  const F = newFlow({ ex: [], rest: 90 }, { last: sp === 'ride' ? 'ride' : 'run', cfg: compact(defaults(), null, NEXT_VER) }), t = 4354, R = newRec(NOW - t);
  F.sp = sp; F.type = sp === 'other' ? 'Hike' : ''; F.hr = 152; F.scr = SCR.REC;
  Object.assign(R, { t, hr: 152, hrS: 148 * 4300, hrN: 4300, lhMax: 176, lapH0: 148 * 4300 - 168 * 250, lapN0: 4050, laps: [{ t: 1500, d: 12000 }, { t: 1500, d: 12000 }], batt: 78,
    alt: EL[EL.length - 1], gr: 6.5, el: EL, gain: 642, kcal: 1184, trk: DEMO_TRACK.slice() });
  if (sp === 'ride') F.ftp = 260;
  if (sp === 'ride') Object.assign(R, { d: 38420, v: 31.6 / 3.6, cad: 89, pw: 247, p3: [244, 247, 250], pwSum: 214 * t, np4: 231 ** 4 * 10, npN: 10, lapT0: t - 252, lapD0: 36600,
    lapP0: 214 * t - 268 * 252, pmBatt: 64, drI: 900, drk: t + 340, eaI: 2700, eak: 5400 });
  else if (sp === 'run') Object.assign(R, { t: 2631, d: 8420, v: 1000 / 312, cad: 172, lapT0: 2631 - 192, lapD0: 8000, gain: 214, kcal: 612, trk: DEMO_TRACK.map(([x, y]) => [Math.round(x / 4), Math.round(y / 4)]) });
  else if (sp === 'swim') Object.assign(R, { t: 1960, d: 1500, lens: 60, strk: 28, restS: 25, hr: 138, lapT0: 1960 - 114, lapD0: 1000, kcal: 402, trk: [] });
  else Object.assign(R, { t: 3150, d: 9840, v: 1.5, cad: 0, lapT0: 3150 - 600, lapD0: 9000, gain: 486, kcal: 486, trk: DEMO_TRACK.map(([x, y]) => [Math.round(x / 3), Math.round(y / 3)]) });
  F.rec = R;
  if (o.route) { setRoute(F, routeFace(ROUTE)); R.d = 23800; }
  return F;
}
/** the indoor trainer 40 min into "4 x 8 min Threshold" (connected, ERG 250 W), on its page id ('target', 'wk', 'body', 'stats', 'dist') */
const D_RIDE = { id: 'th48', n: '4 x 8 min Threshold', c: 't', s: [[600, 120, 200, 0, 'Warm-up'], [4, [[480, 260, null, 1, 'Threshold'], [240, 130]], 1], [600, 150, 110, 0, 'Cool-down']] };
export function demoTrainer(id) {
  const F = newFlow({ ex: [], rest: 90 }, { last: 'trainer', cfg: { ...compact(defaults(), null, NEXT_VER), tp: ['wk', 'body', 'stats', 'dist'] } }), t = 2400;
  F.hr = 148; F.hrAt = NOW; const L = F.link = newLink('');
  Object.assign(L, { st: 'ready', name: 'KICKR CORE', ctl: true, ever: true, pw: 252, cad: 89, at: NOW, cadAt: NOW, list: [{ name: 'KICKR CORE', ftms: true }] });
  const R = F.tr = newRide(NOW - t, 260);
  Object.assign(R, { t, tgt: 260, step: 5, st: 'run', pwSum: 232 * t, pwMax: 612, kj: 557, np4: 241 ** 4 * 10, npN: 10, cadSum: 89 * t, cadN: t, hrSum: 148 * t, hrN: t, hrMax: 171, bT0: t - 300, bSum: 258 * 300, bN: 300, spd: 9.72, dst: 22640 });
  F.wk = newWk(D_RIDE); wkAt(F.wk, t - 190); F.rides = [D_RIDE]; F.scr = SCR.TREC; R.pg = Math.max(0, tPages(F).indexOf(id));
  return F;
}
