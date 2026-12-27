// 1.15.0: the route ride on the indoor trainer (node --test tools/watchroute-test.mjs): the link's gradient target (js/watchtrainer.js
// setGrade: exact bytes, latest wins, 0.1 % steps, again after a reconnect), the ride on a real profile (js/watchroute.js: the heights of
// tools/fixtures/nav, encoded as GET /api/watch/profile sends them), the e-bike, and the whole flow in js/watchflow.js against the
// pretend KICKR (js/watchkickr.js). garmin/tests/ZzRouteRideTest.mc runs the model with the numbers of the test "the watch's numbers".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFlow, handle, SCR, homeItems, listItems, tSub, setRoutes, setProfile, tPages, tPage, tsPages, histEntry, pauseRows, H_D, H_N, SUP_ITEM, LAP_SECS, T_ROUTE, T_RT, ROUTE_ROW } from '../js/watchflow.js';
import { newLink, SEE_S, setGrade, setTarget, setBike, bleEv, linkTick, scan, applied, G_NONE, OP_S } from '../js/watchtrainer.js';
import { newProf, newRr, rrSec, rrMode, rrNext, rrName, rrNeed, rrEmpty, rrLeft, rrUpLeft, rrPct, profSeg, profGrade, RM_OFF, RM_AUTO, RE_STAGE, RE_FINISH, RE_EMPTY } from '../js/watchroute.js';
import { fakeKickr } from '../js/watchkickr.js';
import { parseValhalla } from './nav-providers.mjs';
import { buildProfile, gradeAt, between } from '../js/elevation.js';
import { watchPlan, fade, motorW, drainWh, rideStep, feelGrade, autoFactor } from '../js/ebike.js';
import { suppQ } from '../js/watchtouch.js';
import { DEMO_PROFILES, DEMO_PROF_ROUTES } from '../js/watchroutedemo.js';
import { validateAct } from './watch-feed.mjs';

const fix = n => parseValhalla(JSON.parse(readFileSync(new URL('./fixtures/nav/' + n + '.json', import.meta.url), 'utf8')));
/** a profile as the server sends it: whole metres and decimetres, as differences */
function encode(id, name, p, st, eb) {
  const h = p.e.map(x => Math.round(x * 10)), df = a => a.slice(1).map((x, i) => x - a[i]);
  return { id, name, dist: p.len, climb: p.up, e0: h[0], dd: df(p.d), de: df(h), st: [...st.filter(x => x < p.len - 1), p.len], ph: [880, 45, 34], ...(eb ? { eb } : {}) };
}
const alpeR = fix('valhalla_alpe'), stagR = fix('valhalla_stages'), alpe = buildProfile(alpeR.pts, { max: 300 }), stag = buildProfile(stagR.pts, { max: 300 });
const PLAN = watchPlan(stag, { id: 'cube-nuroad-hybrid-slt', riderW: 150 }, { riderKg: 80 });
const ALPE = encode('alpe', "Alpe d'Huez", alpe, []), STAG = encode('stag', 'Two climbs', stag, stagR.legs.map(l => l.at), PLAN);
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} is not ${b} +- ${e}`);

/* ---- the link ---- */
function link(o = {}) {
  const L = newLink(''), K = fakeKickr(o); L.now = 1000;
  const run = () => { while (L.act.length) for (const e of K.handle(L.act.shift())) bleEv(L, L.now, e); };
  scan(L, L.now); run(); if (L.st === 'scan') { bleEv(L, L.now, { k: 'found', list: [{ name: K.name, ftms: K.ftms, cps: true, rssi: -50 }] }); }
  if (L.st === 'scan') { L.want = K.name; bleEv(L, L.now + SEE_S, { k: 'found', list: [{ name: K.name, ftms: K.ftms, cps: true, rssi: -50 }] }); }
  run(); K.writes.length = 0; return [L, K, run];
}
test('the gradient on FTMS: 0x11, wind 0, 0.01 % sint16, rolling 0.0001, air 0.01 kg/m; only when it changed by 0.1 %', () => {
  const [L, K, run] = link(); assert.equal(L.st, 'ready'); setBike(L, 92.9, .0065, .37);
  setGrade(L, 8.14, 1000); run(); assert.deepEqual(K.writes, [['fcp', 0x11, 0, 0, 810 & 255, 810 >> 8, 65, 22]]); assert.equal(K.grade, 8.1); assert.ok(applied(L));
  setGrade(L, 8.12, 1001); setGrade(L, 8.06, 1002); run(); assert.equal(K.writes.length, 1, 'the same 0.1 %: nothing');
  setGrade(L, 8.2, 1003); run(); assert.equal(K.writes.length, 2);
  setGrade(L, -7.3, 1004); run(); assert.deepEqual(K.writes[2], ['fcp', 0x11, 0, 0, (-730) & 255, ((-730) >> 8) & 255, 65, 22]); assert.equal(K.grade, -7.3);
  setGrade(L, 55, 1005); run(); assert.equal(K.grade, 20, 'never steeper than 20 %'); assert.ok(!K.writes.some(w => w[1] === 0x05), 'no watts on a route');
});
test('the gradient: at most one write under way, the newest wins', () => {
  const [L, K, run] = link(); setBike(L, 88, .0045, .34); K.hold = true;
  setGrade(L, 1, 1000); run(); for (const g of [2, 3, 4, 5.5]) { setGrade(L, g, 1000); run(); } assert.equal(K.writes.length, 1); assert.ok(!applied(L));
  for (const e of K.release()) bleEv(L, 1001, e); run(); assert.equal(K.writes.length, 2); assert.equal(K.grade, 5.5); assert.ok(applied(L));
});
test('the gradient goes out again after a reconnect and after a refusal', () => {
  const [L, K, run] = link(); setBike(L, 88, .0045, .34); setGrade(L, 6, 1000); run(); K.writes.length = 0;
  bleEv(L, 1010, { k: 'drop' }); assert.equal(L.st, 'lost'); assert.equal(L.gs, G_NONE); setGrade(L, 6.5, 1011); run(); assert.equal(K.writes.length, 0, 'nobody there');
  L.now = 1012; bleEv(L, 1012, { k: 'conn', ftms: true, cps: true }); run(); assert.equal(L.st, 'ready'); assert.equal(K.grade, 6.5); assert.equal(K.writes.filter(w => w[1] === 0x11).length, 1);
  K.refuse = true; setGrade(L, 7, 1013); run(); assert.equal(L.st, 'refused'); K.refuse = false; K.writes.length = 0;
  L.now = 1020; linkTick(L, 1020); run(); assert.equal(L.st, 'ready'); assert.equal(K.grade, 7); assert.deepEqual(K.writes.map(w => w[1]), [0x00, 0x07, 0x11]);
  K.hold = true; setGrade(L, 8, 1021); run(); linkTick(L, 1021 + OP_S + 1); assert.equal(L.st, 'refused', 'no answer in time: refused, control is asked for again');
});
test('Wahoo without FTMS: 0x43 with the bike once per connection, then 0x46 (-100 .. 100 % as 0 .. 65535)', () => {
  const [L, K, run] = link({ ftms: false, wahoo: true }); assert.equal(L.mode, 'wahoo'); setBike(L, 92.9, .0065, .37);
  const g = p => { const v = Math.round((p / 100 + 1) * 65535 / 2); return [0x46, v & 255, v >> 8]; };
  setGrade(L, 8.1, 1000); run(); assert.deepEqual(K.writes, [['wcp', 0x43, 9290 & 255, 9290 >> 8, 65, 0, 222, 0], ['wcp', ...g(8.1)]]); assert.equal(K.grade, 8.1);
  setGrade(L, -3, 1001); run(); assert.deepEqual(K.writes[2], ['wcp', ...g(-3)]); assert.equal(K.writes.length, 3);
  bleEv(L, 1010, { k: 'drop' }); L.now = 1011; K.writes.length = 0; bleEv(L, 1011, { k: 'conn', wahoo: true }); run(); assert.deepEqual(K.writes.slice(-2).map(w => w[1]), [0x43, 0x46]);
});
test('a power meter only: nothing is sent; ERG is as it was, and one target ends the other', () => {
  const [M, KM, rm] = link({ ftms: false }); assert.equal(M.mode, 'pm'); setBike(M, 88, .0045, .34); setGrade(M, 8, 1000); rm(); linkTick(M, 1001); rm(); assert.equal(KM.writes.length, 0);
  const [L, K, run] = link(); setTarget(L, 200, 1000); run(); assert.deepEqual(K.writes, [['fcp', 0x05, 200, 0]]); assert.equal(L.sim, false);
  setGrade(L, 3, 1001); run(); setTarget(L, 200, 1002); run(); assert.deepEqual(K.writes.map(w => w[1]), [0x05, 0x11, 0x05], 'the watts again: the trainer had left them');
});

/* ---- the ride ---- */
test('the profile arrives as it was: metres, heights, climb, gradients; broken ones are none', () => {
  const P = newProf(ALPE); assert.equal(P.len, alpe.len); near(P.up, alpe.up, .6); assert.deepEqual(P.d, alpe.d); assert.deepEqual(P.st, [alpe.len]); assert.equal(P.eb, null); assert.equal(P.kg, 88); near(P.crr, .0045, 1e-9); near(P.cda, .34, 1e-9);
  let i = 0; for (let x = 0; x < P.len; x += 137) { i = profSeg(P, x, i); near(profGrade(P, i), gradeAt(alpe, x), .02, 'at ' + x); }
  const Q = newProf(STAG); assert.equal(Q.st.length, 2); assert.equal(Q.kg, PLAN.kg / 10, 'with an e-bike its weight'); assert.equal(Q.eb.wh, PLAN.wh);
  assert.ok(JSON.stringify(STAG).length < 8192, 'under 8 KB: ' + JSON.stringify(STAG).length);
  for (const b of [null, {}, { ...ALPE, dd: [] }, { ...ALPE, de: ALPE.de.slice(1) }, { ...ALPE, dd: ALPE.dd.map(() => 0) }, { ...ALPE, id: 7 }]) assert.equal(newProf(b), null);
  assert.equal(newProf({ ...STAG, eb: { ...PLAN, nd: [] } }).eb, null, 'a broken plan: a plain bike');
});
/** rides until the finish (or tMax) */
function go(R, pw, tMax = 40000, on) { let t = 0; const ev = []; while (!R.done && t < tMax) { const r = rrSec(R, pw, 80); t++; if (r) ev.push([r, Math.round(R.x), t]); if (on) on(R, t); } return { t, ev }; }
test("Alpe d'Huez at 250 W without a motor: the climb and the distance are the route's, the time is a real one, then the flat", () => {
  const P = newProf(ALPE), R = newRr(P), o = go(R, 250); near(R.up, P.up, .11, 'climbed'); assert.equal(rrLeft(R), 0); assert.equal(rrUpLeft(R), 0); assert.deepEqual(o.ev.map(e => e[0]), [RE_FINISH]);
  assert.ok(o.t > 50 * 60 && o.t < 75 * 60, 'time ' + o.t); assert.equal(R.fg, 0, 'the trainer flat'); const x = R.x; for (let i = 0; i < 60; i++) assert.equal(rrSec(R, 250, 80), 0); assert.ok(R.x > x + 300, 'the distance runs on'); near(R.up, P.up, .11);
  const S = newRr(P); while (S.x < 5000) rrSec(S, 250, 80); for (let i = 0; i < 60; i++) rrSec(S, 0, 0); assert.equal(S.v, 0, 'no pedalling on a climb: it stands'); near(S.up + rrUpLeft(S), P.up, 1e-6);
  near(S.up, between(alpe, 0, S.x).up, 1, 'the climb up to here');
});
test('the trainer feels the road minus the motor: feelGrade every second', () => {
  const R = newRr(newProf(STAG)); rrMode(R, 1); go(R, 150, 1500, q => { assert.equal(q.fg, Math.round(feelGrade(q.g, q.m, q.v, q.P.kg) * 10)); }); assert.ok(R.m > 150 && R.fg / 10 < R.g - 3, `${R.fg} ${R.g} ${R.m}`);
});
test('Auto arrives with about 5 % of the battery on the real route; it moves in small steps', () => {
  const R = newRr(newProf(STAG)); assert.equal(R.md, RM_AUTO); near(R.f, autoFactor(PLAN, 0, stag.len, PLAN.wh), 1e-9); let f = R.f, big = 0;
  const o = go(R, 150, 40000, q => { big = Math.max(big, Math.abs(q.f - f)); f = q.f; }); near(R.bat / PLAN.cap, .05, .01, 'left'); assert.ok(big <= 15 + 1e-9, 'step ' + big); assert.deepEqual(o.ev.map(e => e[0]), [RE_STAGE, RE_FINISH]);
  for (const w of [120, 200]) { const Q = newRr(newProf(STAG)), u = go(Q, w); assert.ok(!u.ev.some(e => e[0] & RE_EMPTY), w + ' W: it lasts'); near(Q.bat / PLAN.cap, .05, .03, w + ' W, other legs than the forecast: left'); }
});
test('Turbo runs empty: once, and the motor stays off; Off rides like a plain bike of that weight', () => {
  const R = newRr(newProf(STAG)); rrMode(R, 3); const e0 = rrEmpty(R); assert.ok(e0 > 0); const o = go(R, 150); const em = o.ev.filter(e => e[0] & RE_EMPTY); assert.equal(em.length, 1); assert.equal(R.bat, 0); near(em[0][1], e0, 1500, 'about where it said');
  const Q = newRr(newProf(STAG)); rrMode(Q, 3); let after = 0; go(Q, 150, 40000, q => { if (q.bat === 0 && !q.done && q.t > em[0][2]) { after++; assert.equal(q.m, 0); } }); assert.ok(after > 300); assert.equal(rrEmpty(Q), -1, 'finished');
  const A = newRr(newProf(STAG)); rrMode(A, RM_OFF); const B = newRr(newProf({ ...STAG, eb: undefined, ph: [PLAN.kg, PLAN.crr, PLAN.cda] })); go(A, 150, 3000); go(B, 150, 3000); assert.equal(A.x, B.x); assert.equal(A.m, 0); assert.equal(A.fg, B.fg); assert.equal(rrEmpty(A), -1);
});
test('the modes: Off, the bike\'s, Auto, no wrapping; what the rest needs with the support now', () => {
  const R = newRr(newProf(STAG)), P = R.P; rrMode(R, RM_OFF); const n = [rrName(P, R.md)]; assert.equal(rrNext(R, -1), RM_OFF); for (let i = 0; i < 6; i++) { rrMode(R, rrNext(R, 1)); n.push(rrName(P, R.md)); }
  assert.deepEqual(n, ['Off', 'Eco', 'Tour', 'Sprint', 'Turbo', 'Auto', 'Auto']); assert.equal(rrNeed(P, 0, 0), 0); assert.equal(rrNeed(P, 140, 0), PLAN.nd[1][0]); near(rrNeed(P, 100, 0), (PLAN.nd[0][0] + PLAN.nd[1][0]) / 2, 1e-9); assert.equal(rrNeed(P, 340, P.len), 0); assert.equal(rrPct(R), 100);
});
test("the watch's numbers (garmin/tests/ZzRouteRideTest.mc has the same ones)", () => {
  const sys = { maxW: 600, nm: 60, eff: .78 }; near(fade(5), 1, 0); near(fade(6.8), .68, 1e-6); near(fade(7.2), 0, 0); near(motorW(sys, 340, 150, 5, 75), 471.24, .01); near(motorW(sys, 140, 150, 5, 75), 210, 1e-9); near(drainWh(sys, 210), .075617, 1e-5); near(feelGrade(8, 210, 4, 92.9), 2.3833, 1e-3); near(feelGrade(8, 210, 1, 92.9), -.9868, 1e-3);
  const T = newProf(TINY); near(autoFactor(T.eb, 0, 2000, 50), 100, 1e-9); near(autoFactor(T.eb, 0, 2000, 35), 75, 1e-9); near(autoFactor(T.eb, 1000, 2000, 10), 25, 1e-9); near(autoFactor(T.eb, 0, 2000, 5), 0, 0);
  const R = newRr(T); rrMode(R, 1); let ev = 0; for (let i = 0; i < 60; i++) ev |= rrSec(R, 150, 75);
  near(R.x, TINY60[0], .01); near(R.v, TINY60[1], .001); near(R.up, TINY60[2], .01); near(R.bat, TINY60[3], .001); assert.equal(R.fg, TINY60[4]); assert.equal(ev, 0); near(rideStep(4, 150, 210, 8, 1, T), TINY60[5], 1e-3);
});
/** 2 km: 1 km at 6 %, 1 km flat; two modes of 50 and 100 % that need 20 and 40 Wh */
const TINY = { id: 'tiny', name: 'Tiny', dist: 2000, climb: 60, e0: 1000, dd: [500, 500, 1000], de: [300, 300, 0], st: [1000, 2000], ph: [850, 45, 34], eb: { n: 'Tiny', kg: 929, crr: 65, cda: 37, mw: 600, nm: 60, eff: 78, wh: 95, cap: 100, m: -1, md: [['Low', 50], ['High', 100]], pw: 150, nd: [[20, 10, 0], [40, 20, 0]] } };
/** after 60 s at 150 W with High: metres, m/s, climb, Wh left, the trainer's gradient (0.1 %); then one step from 4 m/s on 8 % */
const TINY60 = [260.637, 4.5005, 15.638, 91.745, 24, 4.0581];

/* ---- the flow ---- */
const ROUTES = [...DEMO_PROF_ROUTES, { id: 'noh', name: 'Old GPX', dist: 42000, climb: 0 }];
function ev(F, K, now, ...l) {
  const run = () => { while (F.link.act.length) for (const e of K.handle(F.link.act.shift())) handle(F, 'ble', now, e); };
  for (const e of l) { if (Array.isArray(e)) handle(F, e[0], now, e[1]); else handle(F, e, now); run(); }
}
function fl(o = {}) { const F = newFlow({ ex: [], rest: 90 }, { last: 'run', ...o }), K = fakeKickr(); ev(F, K, 1000, ['item', homeItems(F).indexOf('trainer')]); return [F, K]; }
/** seconds of riding with pw / cad from the trainer */
function sec(F, K, t0, n, pw, cad = 80) { for (let i = 1; i <= n; i++) { ev(F, K, t0 + i, ['ble', K.data(pw, cad)], 'tick'); } return t0 + n; }
function onRoute(id = 'demo-oisans', o) {
  const [F, K] = fl(o); setRoutes(F, ROUTES); ev(F, K, 1000, ['item', listItems(F).indexOf(ROUTE_ROW)], ['item', ROUTES.findIndex(r => r.id === id)]); setProfile(F, id, DEMO_PROFILES[id], 1000); ev(F, K, 1000, 'tick');
  if (F.scr === SCR.TSCAN) ev(F, K, 1000, 'start'); assert.equal(F.scr, SCR.THR); ev(F, K, 1000, 'start'); assert.equal(F.scr, SCR.TREC); F.cues = []; F.out = []; return [F, K];
}
test('TPICK: the row Route says how many, where from, or pair; the list; no heights = not chosen; loading, not loaded, BACK', () => {
  const [F, K] = fl(); assert.ok(F.out.some(o => o.k === 'routes'), 'asked for on the way in'); assert.deepEqual(listItems(F), ['Free ride (ERG)', 'Route', 'Training']); assert.match(tSub(F, 1), /^Send one from the phone/);
  F.out = []; ev(F, K, 1000, ['item', 1]); assert.equal(F.tlev, 0, 'nothing to open'); assert.ok(F.out.some(o => o.k === 'routes'), 'asked again');
  setRoutes(F, ROUTES); assert.equal(tSub(F, 1), '3 routes'); ev(F, K, 1000, 'down', 'start'); assert.equal(F.tlev, T_RT); assert.deepEqual(listItems(F), ROUTES.map(r => r.name));
  assert.match(tSub(F, 0), /^13\.6 km · 1116 m\|/); assert.match(tSub(F, 1), /^48\.3 km · 1971 m · E-bike\|/); assert.match(tSub(F, 2), /No heights/);
  F.out = []; ev(F, K, 1000, ['item', 2]); assert.equal(F.out.length, 0); assert.equal(F.rtLd, ''); assert.equal(F.tlev, T_RT);
  ev(F, K, 1000, ['item', 1]); assert.deepEqual(F.out, [{ k: 'profile', id: 'demo-oisans' }]); assert.equal(tSub(F, 1), 'Loading ...'); assert.equal(F.scr, SCR.TPICK); ev(F, K, 1000, ['item', 1]); assert.equal(F.out.length, 1, 'once');
  setProfile(F, 'demo-oisans', null, 1001); assert.match(tSub(F, 1), /^Not loaded/); assert.equal(F.scr, SCR.TPICK); ev(F, K, 1001, ['item', 1]); assert.equal(tSub(F, 1), 'Loading ...');
  ev(F, K, 1001, 'back'); assert.equal(F.tlev, 0); assert.equal(listItems(F)[F.sel], 'Route'); setProfile(F, 'demo-oisans', DEMO_PROFILES['demo-oisans'], 1002); assert.equal(F.scr, SCR.TPICK, 'too late: not wanted any more'); assert.equal(F.prof, null);
  const [G] = fl({ paired: false }); assert.equal(tSub(G, 1), 'Pair with phone'); assert.ok(!G.out.some(o => o.k === 'routes'));
  setRoutes(F, ROUTES, true); F.out = []; ev(F, K, 1003, 'back', ['item', homeItems(F).indexOf('trainer')]); assert.ok(F.out.some(o => o.k === 'routes'), 'the list of the last time: asked for again');
});
test('the list keeps its route when a new one comes from the phone', () => {
  const [F, K] = fl(); setRoutes(F, ROUTES); ev(F, K, 1000, ['item', 1], 'down'); setRoutes(F, [{ id: 'new', name: 'New', dist: 1000, climb: 1, h: 1 }, ...ROUTES]); assert.equal(listItems(F)[F.sel], DEMO_PROF_ROUTES[1].name); setRoutes(F, []); assert.equal(F.tlev, 0); assert.equal(listItems(F)[F.sel], 'Route');
});
test('the choice, then the trainer (no SKIP), the heart rate, the ride; BACK walks back to the route', () => {
  const [F, K] = fl(); K.on = false; setRoutes(F, ROUTES); ev(F, K, 1000, ['item', 1], ['item', 1]); setProfile(F, 'demo-oisans', DEMO_PROFILES['demo-oisans'], 1000); assert.equal(F.scr, SCR.TSCAN); assert.equal(F.tw, T_ROUTE);
  ev(F, K, 1000, 'start', 'tap'); assert.equal(F.scr, SCR.TSCAN, 'no ride without a trainer on a route'); ev(F, K, 1000, ['ble', { k: 'found', list: [{ name: 'A', ftms: true, rssi: -50 }, { name: 'B', ftms: true, rssi: -60 }] }]); assert.deepEqual(listItems(F), ['A', 'B']); ev(F, K, 1000, 'up'); assert.equal(F.sel, 1); ev(F, K, 1000, 'down'); assert.equal(F.sel, 0);
  ev(F, K, 1000, 'back'); assert.equal(F.scr, SCR.TPICK); assert.equal(F.tlev, T_RT); assert.equal(listItems(F)[F.sel], DEMO_PROF_ROUTES[1].name, 'the route focused'); ev(F, K, 1000, 'back', 'back'); assert.equal(F.scr, SCR.HOME);
});
test('the ride: the gradient follows the road, no watts; stage laps, the finish, then the flat; the summary and the upload', async () => {
  const [F, K] = onRoute(), P = F.rr.P; assert.deepEqual(tPages(F), ['route', 'prof', 'supp', 'body', 'stats']); assert.equal(tPage(F), 'route'); let t = 1000, seen = [];
  for (let i = 0; i < 30000 && F.scr === SCR.TREC && !(F.rr.done && F.rr.x > P.len + 400); i++) {
    const n0 = F.tr.lapN; t = sec(F, K, t, 1, 160); assert.ok(Math.abs(K.grade * 10 - F.rr.fg) < 1e-6, `trainer ${K.grade} ride ${F.rr.fg} at ${t}`);
    if (F.tr.lapN !== n0) seen.push([F.flash.k, F.cues[F.cues.length - 1], t]);
  }
  assert.deepEqual(seen.map(x => x.slice(0, 2)), [['stage', 'lap'], ['fin', 'done']]); assert.ok(!K.writes.some(w => w[1] === 0x05), 'never ERG'); assert.equal(K.grade, 0); assert.equal(F.tr.lapN, 2);
  assert.equal(F.out.length, 0); ev(F, K, t, 'start'); assert.equal(F.scr, SCR.PAUSE); ev(F, K, t + 60, ['item', 1]); assert.equal(F.scr, SCR.TSUM); assert.deepEqual(tsPages(F), ['rt', 'ov', 'hr', 'pw']);
  const s = F.tsum.rr, b = F.tbody; near(s.d, P.len + 400, 15); near(s.up, P.up, 1); assert.equal(s.sn, 2); assert.equal(s.sN, 2); near(s.left, 5, 2); near(s.used, P.eb.wh * .95, 8); near(s.v, s.d / F.tsum.t, 1e-6 + .01);
  assert.equal(b.type, 'VirtualRide'); assert.equal(b.rt, 'demo-oisans'); assert.equal(b.dist, s.d); assert.equal(b.climb, s.up); assert.deepEqual(b.eb, { n: P.eb.n, used: s.used, left: s.left }); assert.ok(b.s.tgt.every(x => x === 0)); assert.ok(b.power > 150);
  const v = await validateAct({ ...b, start: Math.round(Date.now() / 1000) - b.duration - 60 }); assert.equal(v.error, undefined); assert.equal(v.rt, 'demo-oisans'); assert.deepEqual(v.eb, b.eb); assert.match((await validateAct({ ...b, start: Math.round(Date.now() / 1000) - b.duration - 60, eb: { n: 'x', used: 1 } })).error, /eb\.left/);
  const h = histEntry(F, 'tr', b.id, 12231200); assert.equal(h[H_D], s.d); assert.equal(h[H_N], P.name); assert.equal(F.rr, null); assert.ok(F.out.some(o => o.k === 'saveAct'));
});
test('pause: gradient 0, nothing moves; Resume: the road again; Discard: gone, the next ride is ERG', () => {
  const [F, K] = onRoute('demo-alpe'); assert.deepEqual(tPages(F), ['route', 'prof', 'body', 'stats'], 'no e-bike, no support page'); let t = sec(F, K, 1000, 900, 220); const x = F.rr.x, g = K.grade; assert.ok(x > 1000 && g !== 0);
  ev(F, K, t, 'start'); assert.equal(K.grade, 0); assert.deepEqual(listItems(F), ['Resume', 'Save', 'Discard'], 'no Support without an e-bike'); t = sec(F, K, t, 20, 220); assert.equal(F.rr.x, x); assert.equal(K.grade, 0);
  ev(F, K, t, ['item', 0]); assert.equal(K.grade, g); ev(F, K, t, 'upHold'); assert.equal(F.cues.at(-1), 'start', 'UP held: nothing to set'); ev(F, K, t, 'start', ['item', 2], ['item', 1]); assert.equal(F.scr, SCR.HOME); assert.equal(F.rr, null);
  ev(F, K, t, ['item', homeItems(F).indexOf('trainer')], ['item', 0]); ev(F, K, t, 'tick', 'start'); if (F.scr === SCR.THR) ev(F, K, t, 'start'); assert.equal(F.scr, SCR.TREC); assert.equal(K.tgt, 100); assert.equal(K.grade, null); assert.equal(tPages(F)[0], 'target');
});
test('the support: - / + on its page, UP / DOWN held anywhere, the pause list\'s last row with the modes', () => {
  const [F, K] = onRoute(); let t = sec(F, K, 1000, 30, 160); const Q = F.rr; ev(F, K, t, ['item', SUP_ITEM]); assert.equal(Q.md, RM_AUTO, 'only on its page'); ev(F, K, t, 'down', 'down'); assert.equal(tPage(F), 'supp');
  ev(F, K, t, ['item', SUP_ITEM]); assert.equal(rrName(Q.P, Q.md), 'Turbo'); assert.equal(Q.f, 340); assert.equal(F.cues.at(-1), 'tick'); ev(F, K, t, ['item', SUP_ITEM + 1]); assert.equal(Q.md, RM_AUTO); F.cues = []; ev(F, K, t, ['item', SUP_ITEM + 1]); assert.equal(F.cues.length, 0, 'the end of the row'); ev(F, K, t, 'downHold', 'downHold'); assert.equal(rrName(Q.P, Q.md), 'Sprint');
  ev(F, K, t, 'start'); assert.deepEqual(pauseRows(F), ['Resume', 'Save', 'Discard', 'Support: Sprint']); ev(F, K, t, 'up', 'start'); assert.equal(F.scr, SCR.SUPP); assert.deepEqual(listItems(F), ['Off', 'Eco', 'Tour', 'Sprint', 'Turbo', 'Auto']); assert.equal(listItems(F)[F.sel], 'Sprint', 'the one now');
  ev(F, K, t, ['item', 1]); assert.equal(F.scr, SCR.PAUSE); assert.equal(listItems(F)[F.sel], 'Support: Eco'); ev(F, K, t, 'start', 'back'); assert.equal(F.scr, SCR.PAUSE); assert.equal(rrName(Q.P, Q.md), 'Eco'); ev(F, K, t, 'back'); assert.equal(F.scr, SCR.TREC); assert.equal(tPage(F), 'supp');
  assert.deepEqual([suppQ(.2, .35), suppQ(.8, .35), suppQ(.5, .35), suppQ(.2, .8)], [0, 1, -1, -1]);
});
test('the battery runs empty: said once, the ride goes on', () => {
  const [F, K] = onRoute(); let t = 1000, n = 0; ev(F, K, t, 'downHold'); F.rr.bat = 5; for (let i = 0; i < 400; i++) { const f0 = F.flash; t = sec(F, K, t, 1, 160); if (F.flash && F.flash.k === 'batt' && F.flash !== f0) { n++; assert.equal(F.cues.at(-1), 'error'); assert.equal(F.flash.until - t, LAP_SECS); } } assert.equal(n, 1); assert.equal(F.rr.bat, 0); assert.equal(F.rr.m, 0); assert.ok(F.rr.v > 0); assert.equal(F.flash, null);
});
test('the trainer lost on the climb: no power, the bike stops; back again: the gradient at once', () => {
  const [F, K] = onRoute(); let t = sec(F, K, 1000, 1500, 200); ev(F, K, t, ['ble', { k: 'drop' }]); for (let i = 0; i < 40; i++) { t++; handle(F, 'tick', t); } F.link.act = []; assert.equal(F.rr.v, 0); K.writes.length = 0;
  ev(F, K, t, ['ble', { k: 'conn', ftms: true, cps: true }]); const w = K.writes.filter(x => x[1] === 0x11); assert.equal(w.length, 1); near(K.grade * 10, F.rr.fg, 1e-6);
});
