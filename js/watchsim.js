// watch.html: design preview of RIDEFRAME on a Garmin watch (17.11. strength, 18.11. start menu, run / ride / other sports with
// the data pages from the phone, route page, segment popup, guided workouts). Two faces run the same js/watchflow.js:
// Forerunner 265 (416 px AMOLED) and fenix 7X Pro (280 px MIP, 64 colours: every pixel is snapped to the palette).
// 19.11.: the ready screen's Route choice: the paired watch's routes (Bearer), else the signed-in phone account's (X-RF-Token), else demo routes.
// Drawn like the watch draws (dc.fillCircle / drawText / drawArc in garmin/source/Draw.mc), driven by the five buttons,
// touch (tap, swipe) or the keyboard, with demo data or against the real API (tools/watch-api.mjs) after pairing.
// 23.11.: the indoor trainer (TSCAN, TREC, TSUM; 1.13.2: its menu TEND is gone, START = the pause screen) against a pretend KICKR CORE 2 (js/watchkickr.js; the panel: in range, another app).
// 1.12.1: the outdoor ride's power meter: a pretend Assioma DUO on the app's own link (M, 'pble'), or one paired in the watch's Sensors menu
// (the panel's box: 'spw' once a second, like RideframeApp.onTick sends Activity.Info.currentPower).
// 23.11.: the fenix 8 Solar face, drag scrolling on lists (pointermove), START held (button or Enter, 700 ms), the rest
// status (last sets, NEXT), END / SAVEQ screens, paged summary; __watch.texts = the fenix 8 face's drawn texts (tests).
// 24.11.: last time's values for the set small above the big numbers; the exercise list's sub line with all of last time's sets;
// no strength ready screen: Strength on the start menu opens the choice / the exercise list at once.
// 23.11.7: the six standard workouts (watchflow STD_W) instead of demo ones. 1.14.0: no wheel, nothing follows the finger: on the watch
// the lists are the firmware's own (garmin/source/Nav.mc); here a drag moves a list row by row (js/watchtouch.js), a tap acts at once.
import { newFlow, handle, SCR, setAcct, tPage, tsPages, curEx, setNo, restLeft, clock, sent, paired, setSetup, setConfig, setRoute, setRoutes, routeFace, routeInfo, recPages, homeItems, listItems, workouts, planItem, HOME, HOME_FIT, HOME_LAY, homeTop, pausedTime,
  LIST_LAY, healthBody, DEMO_HEALTH, dragRow, pickRows, doneOf, prefillOf, lastSet, lastTxt, loading, VERSION, stepOf, setRides,
  spwOn, todayList, NEXT_VER, frameDone, keyNow, newKeys, keyDown, keyTimer, keyUp, K_UP, K_DOWN, K_START, K_BACK, histAdd, localStamp, setProfile } from './watchflow.js';
import { DEMO_PROFILES, DEMO_PROF_ROUTES } from './watchroutedemo.js'; // 1.15.0: two demo routes with heights (one with an e-bike) for the trainer
import { nextTarget } from './watchtrainer.js';
import { compact, defaults, fieldText, labelOf, TOP } from './watchfields.js';
import { shown, live as tLive } from './watchtrainer.js';
import { fakeKickr } from './watchkickr.js';
import { localNicks } from './trainernames.js';
import { groupOf } from './sports.js';
import { MODES } from './theme.js';
import { FACES, snap64 } from './watchdraw.js';
import { Dc } from './watchdc.js';
import { screen, palette, LAY } from './watchscreens.js';
import { newTouch, tDown, tMove, tUp } from './watchtouch.js';

const $ = s => document.querySelector(s), LS = window.localStorage;
const store = { get: (k, d) => { try { const v = LS.getItem('rf_watch_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { v == null ? LS.removeItem('rf_watch_' + k) : LS.setItem('rf_watch_' + k, JSON.stringify(v)); } catch {} } };
// 27.11.: the clock can run faster (window.__watch.speed(k), the UI test rides a whole trainer workout in a few minutes)
let spd = 1, spd0 = Date.now(), spdOff = Date.now();
const now = () => (spdOff + (Date.now() - spd0) * spd) / 1000;
function speed(k) { spdOff = now() * 1000; spd0 = Date.now(); spd = k > 0 ? k : 1; }


/* ---- demo data: what GET /api/watch/strength/setup and /summary answer ---- */
const DEMO = { v: 1, unit: 'kg', rest: 90, last: { at: Math.round(now() - 2 * 86400), sets: 18, n: 'Push day' }, ex: [
  { id: 'bench', n: 'Bench press', t: 'w', s: [[80, 8], [80, 8], [80, 7]], b: 104.5 }, { id: 'squat', n: 'Squat', t: 'w', s: [[100, 5], [100, 5], [100, 5]], b: 120 },
  { id: 'pull', n: 'Pull-ups', t: 'bw', s: [[0, 10], [0, 9]], b: 12 }, { id: 'ohp', n: 'Overhead press', t: 'w', s: [[47.5, 6]], b: 58 },
  { id: 'row', n: 'Barbell row', t: 'w', s: [[70, 8]], b: 86 }, { id: 'dead', n: 'Deadlift', t: 'w', s: [[140, 3]], b: 158 },
  { id: 'dip', n: 'Dips', t: 'bw', s: [[0, 12]], b: 15 }, { id: 'lat', n: 'Lat pulldown', t: 'w', s: [[60, 10]], b: 80 },
  { id: 'legpress', n: 'Leg press', t: 'w' }, { id: 'curl', n: 'Biceps curls', t: 'w', s: [[14, 10]], b: 18.7 }, { id: 'my_thai', n: 'Thai kicks on bag', t: 'bw' } ] };
const DEMO_SUM = { pts: 245, prev: 233, delta: 12, sessions: 4, strength: 2, streak: 3 };
// 18.11.: the free picker's order (done lately, then the 20 standard exercises) and two workouts, while the account has none
for (const e of TOP) if (!DEMO.ex.some(x => x.id === e.id)) DEMO.ex.push({ ...e });
Object.assign(DEMO, { top: TOP.map(e => e.id), recent: ['bench', 'squat', 'pull'] });
// 23.11.7: no demo workouts any more: the watch has its six standard ones (js/watchflow.js STD_W), the account's come first
const demoSetup = () => ({ ...structuredClone(DEMO), workouts: cfg && cfg.w.length ? cfg.w : [] });
/** a demo route for the route page: a loop with four turns, as fractions of a square (the real ones: GET /api/watch/route, js/watchflow.js routeFace) */
function demoRoute(sp) {
  const len = sp === 'ride' ? 42000 : 8000, pts = [];
  for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 1.7 - 2.2; pts.push([.5 + .42 * Math.cos(a) + .06 * Math.sin(3 * a), .5 + .36 * Math.sin(a) * (1 + .25 * Math.cos(a))]); }
  return { sp, name: sp === 'ride' ? 'Lake loop' : 'Riverside 8k', len, pts, turns: [[.12, 'L', 'Bridge St'], [.38, 'R', 'Harbour Rd'], [.61, 'R', 'Mill Lane'], [.84, 'L', 'Park Ave']].map(([f, dir, txt]) => ({ at: f * len, dir, txt })) };
}

const DEMO_ROUTES = [{ id: 'demo-run', name: 'Riverside 8k', dist: 8000, climb: 40 }, { id: 'demo-ride', name: 'Lake loop', dist: 42000, climb: 310 }, ...DEMO_PROF_ROUTES];

/* ---- app state around the flow: mode, token, queue, phone nearby ---- */
let mode = store.get('mode', 'demo'), token = store.get('token', null), who = store.get('name', ''), F, sum = null, near = true, net = '', light = false, fast = false;
let rsrc = 'demo', demoAuto = false, demoNone = false; // where the routes come from; the demo route is chosen for the sport until None is picked
let cfg = null, cfgFrom = 'defaults'; // the watch config: from the paired watch's account, else the signed-in phone account, else the defaults
const live = () => mode === 'live';
function boot() {
  const q = live() ? store.get('queue', []) : [];
  if (live()) { cfg = token ? store.get('cfg', null) : null; cfgFrom = cfg ? 'watch' : 'defaults'; }
  const o = { queue: q, cfg: cfg || compact(defaults(), null, NEXT_VER), last: store.get('last', 'run'), trainer: store.get('trainer', ''), tgt: store.get('tgt', 100), pm: store.get('pm', '') };
  K.paired = false; K.sub = {}; K.scanning = false; M.paired = false; M.sub = {}; M.scanning = false;
  F = live() ? newFlow(token ? store.get('setup', null) : null, { ...o, paired: !!token, acct: who }) : newFlow(demoSetup(), o);
  if (live() && token) { const rl = store.get('routes', null); if (rl) setRoutes(F, rl, true); } // 1.15.0: the routes of the last time (Storage "routes" on the watch)
  if (live() && token) { const rd = store.get('rides', null); if (rd) setRides(F, rd.rides, rd.ftp); } // 27.11.: the trainer's workouts (Storage "rides" on the watch)
  sum = live() ? store.get('summary', null) : DEMO_SUM; net = ''; rsrc = 'demo'; demoAuto = demoNone = false;
  if (live() && token) { refresh(); push(); }
  window.__watch = { get F() { return F; }, get mode() { return mode; }, get net() { return net; }, get cfgFrom() { return cfgFrom; }, get rsrc() { return rsrc; }, get texts() { return shown8.texts.slice(); }, get boxes() { return shown8.boxes.slice(); }, get kickr() { return K; }, ev, segDemo, loadCfg, speed };
  panel(); paint(); loadCfg();
}
/** the config: the paired watch asks with its token (GET /api/watch/config), the preview without a watch with the phone login */
async function loadCfg() {
  try {
    if (live()) { if (!token || !near) return; const r = await api('GET', 'config?v=' + VERSION); if (r.ok) { cfg = r.j; cfgFrom = 'watch'; store.set('cfg', cfg); } }
    else { let a = null; try { a = JSON.parse(LS.getItem('rf_account') || 'null'); } catch {}
      if (a && a.token) { const r = await fetch('/api/watch/config', { cache: 'no-store', headers: { 'X-RF-Token': a.token } }); if (r.ok) { cfg = compact((await r.json()).config, null, VERSION, localNicks()); cfgFrom = 'account'; } } }
  } catch {}
  if (cfg) { setConfig(F, cfg); if (!live()) setSetup(F, demoSetup()); }
  panel(); paint();
}
const acct = () => { try { const a = JSON.parse(LS.getItem('rf_account') || 'null'); return a && a.token ? a.token : null; } catch { return null; } };
/** a routes call: the paired watch with its token, the preview without a watch with the phone login; null = not available */
async function routeApi(path) {
  if (live()) { if (!token || !near) return null; const r = await api('GET', path); if (r.status === 401) unpair('This watch was removed on the phone.'); return r.ok ? r.j : null; }
  const t = acct(); if (!t) return null;
  const r = await fetch('/api/watch/' + path, { cache: 'no-store', headers: { 'X-RF-Token': t } }); return r.ok ? r.json() : null;
}
/** the list for RPICK (GET /api/watch/routes); in live mode without an answer it stays unknown, so the next ready screen asks again */
async function loadRoutes() {
  if (!live() && !acct()) { rsrc = 'demo'; setRoutes(F, DEMO_ROUTES); return; }
  let j = null; try { j = await routeApi('routes'); } catch {}
  if (j && Array.isArray(j.routes)) { rsrc = live() ? 'watch' : 'account'; setRoutes(F, j.routes); if (live()) store.set('routes', F.routes); }
  else if (!live()) { rsrc = 'demo'; setRoutes(F, DEMO_ROUTES); }
  autoRoute(); panel(); paint();
}
/** one route (GET /api/watch/route?id=), turned into the route page's form; the demo ones are drawn from demoRoute */
async function loadRoute(id) {
  if (id.startsWith('demo-')) { setRoute(F, demoRoute(id === 'demo-ride' ? 'ride' : 'run')); return; }
  let j = null; try { j = await routeApi('route?id=' + encodeURIComponent(id)); } catch {}
  if (F.routeId !== id) return; const r = routeFace(j); setRoute(F, r); if (!r) { net = 'The route could not be loaded.'; F.routeId = null; } panel(); paint();
}
/** 1.15.0: a route's profile for the trainer (GET /api/watch/profile?id=), kept like on the watch: without the phone the copy of the last time */
async function loadProfile(id) {
  let j = DEMO_PROFILES[id] || null; const key = 'prof_' + id;
  if (!j) { try { j = await routeApi('profile?id=' + encodeURIComponent(id)); } catch {} if (j) store.set(key, j); else j = store.get(key, null); }
  else await new Promise(r => setTimeout(r, 400));
  setProfile(F, id, j, now()); drain(); paint();
}
/** demo data: the demo route of the sport is chosen, until None is picked */
function autoRoute() {
  if (rsrc !== 'demo' || demoNone || F.scr !== SCR.READY || F.sp === 'other' || !F.routes) return;
  if (F.routeId == null || (demoAuto && F.routeId !== 'demo-' + F.sp)) { F.routeId = 'demo-' + F.sp; demoAuto = true; setRoute(F, demoRoute(F.sp)); }
}
async function api(method, path, body) {
  const r = await fetch('/api/watch/' + path, { method, cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, j };
}
async function refresh() { // setup + summary, kept for the next start (the watch keeps them in Application.Storage)
  if (!near) return;
  try { const s = await api('GET', 'strength/setup'); if (s.status === 401) return unpair('This watch was removed on the phone.'); if (s.ok) { setSetup(F, s.j); store.set('setup', s.j); }
    const g = await api('GET', 'summary'); if (g.ok) { sum = g.j; store.set('summary', sum); }
    const c = await api('GET', 'config?v=' + VERSION); if (c.ok) { cfg = c.j; cfgFrom = 'watch'; store.set('cfg', cfg); setConfig(F, cfg); }
    const w = await api('GET', 'rides'); if (w.ok) { setRides(F, w.j.rides, w.j.ftp); store.set('rides', w.j); }
    const me = await api('GET', 'me'); if (me.ok && typeof me.j.name === 'string') { who = me.j.name; store.set('name', who); setAcct(F, who); } } catch {} // 1.14.0: the account's name (the menu's Connected row)
  paint();
}
let pushing = false;
async function push() { // the queue, oldest first; kept on any network trouble, dropped only when the server refuses a session for good
  if (pushing) return; pushing = true;
  try {
    for (const s of F.queue.slice()) {
      if (!near) { sent(F, s.id, 'retry'); continue; }
      if (!live()) { await new Promise(r => setTimeout(r, 500)); sent(F, s.id, 'ok'); continue; }
      let res = 'retry';
      try { const r = await api('POST', s.tpl ? 'workout' : 'strength', s.tpl || s); /* 23.11.: a workout saved on the watch, else a session */ res = r.ok ? 'ok' : r.status === 400 || r.status === 413 ? 'drop' : 'retry'; if (r.status === 401) { unpair('This watch was removed on the phone.'); break; } } catch {}
      sent(F, s.id, res);
    }
  } finally { pushing = false; if (live()) store.set('queue', F.queue); panel(); paint(); }
  if (live() && near && F.sets.length === 0) refresh();
}
function unpair(t) { token = null; store.set('token', null); net = t || ''; F.paired = false; F.scr = SCR.PAIR; panel(); paint(); }
function drain() {
  const cues = F.cues.splice(0), out = F.out.splice(0);
  if (cues.length) buzz(cues[cues.length - 1]);
  for (const o of out) {
    if (o.k === 'send') push();
    else if (o.k === 'setup') { if (live()) refresh(); else { setSetup(F, structuredClone(DEMO)); } }
    else if (o.k === 'exit') F.scr = SCR.GLANCE;
    else if (o.k === 'pair') pairNow(o.code);
    else if (o.k === 'trainer') { store.set('trainer', F.link.want); store.set('tgt', F.tTgt); }
    else if (o.k === 'pm') store.set('pm', F.pm.want); // 1.12.: the power meter used last (Storage "pm" on the watch)
    else if (o.k === 'saveAct' && o.sum.sp === 'trainer') net = `Indoor ride saved on the watch (${o.sum.avgPw} W avg). The watch sends it as a VirtualRide with power and cadence (POST /api/watch/activity), the preview does not.`;
    else if (o.k === 'saveAct') net = `${o.sum.sp === 'other' ? labelOf(o.sum.type) : HOME[o.sum.sp]} saved on the watch. The watch sends it (POST /api/watch/activity), the preview does not.`;
    else if (o.k === 'routes') loadRoutes();
    else if (o.k === 'tpl') { if (live()) { store.set('setup', F.setup); if (cfg) store.set('cfg', F.cfg); } else net = 'Saved as a workout on the watch. The watch sends it (POST /api/watch/workout), the demo does not.'; }
    else if (o.k === 'route') { demoAuto = false; loadRoute(o.id); }
    else if (o.k === 'profile') loadProfile(o.id); // 1.15.0
    else if (o.k === 'hist') { try { histAdd(F, o.w, '', localStamp(new Date())); } catch {} } // 1.13.5: the history (the flow's state only, nothing stored here)
    else if (o.k === 'keep' && live()) store.set('setup', F.setup); // 24.11.: last time's sets of the session just finished, kept for the next start
  }
  if (F.last !== store.get('last', 'run')) store.set('last', F.last);
  autoRoute();
  if (live()) store.set('queue', F.queue);
  radio();
  panel();
}
/** the pretend trainer: every radio action of the link (F.link.act) answered a moment later, like the watch's BleDelegate callbacks */
const K = fakeKickr({ others: [{ name: 'Assioma DUO', cps: true, rssi: -74 }] });
const M = fakeKickr({ name: 'Assioma DUO', ftms: false, others: [{ name: 'Favero 4C', cps: true, rssi: -80 }] });
let sysPm = false; // 1.12.1: a power meter paired in the watch's Sensors menu (the watch reports its power, Activity.Info.currentPower)
function radio() { for (const a of F.link.act.splice(0)) { const evs = K.handle(a); evs.forEach((e, i) => setTimeout(() => ev('ble', e), 90 + i * 40)); }
  for (const a of F.pm.act.splice(0)) { const evs = M.handle(a); evs.forEach((e, i) => setTimeout(() => ev('pble', e), 90 + i * 40)); } }
async function pairNow(code) {
  if (!live()) { mode = 'live'; store.set('mode', mode); }
  if (!near) { net = 'No phone nearby.'; paired(F, false); return paint(); }
  try { const r = await api('POST', 'pair', { code, label: 'Preview (browser)' });
    if (r.ok) { token = r.j.token; who = r.j.name; store.set('token', token); store.set('name', who); net = ''; paired(F, true, null, who); drain(); refresh(); }
    else { net = r.j.error || 'Pairing failed.'; paired(F, false); }
  } catch { net = 'Server not reachable.'; paired(F, false); }
  panel(); paint();
}
const ev = (e, arg) => { if (e === 'ble' && F.link.st === 'off' || e === 'pble' && F.pm.st === 'off') return; // an answer that comes after the trainer / meter was let go
 evIn(e, arg); };
const evIn = (e, arg) => { const was = F.scr, rid = F.routeId; F.ms = ms(); handle(F, e, now(), arg); if (was === SCR.RPICK && F.scr === SCR.READY && rid != null && F.routeId == null) demoNone = true; drain(); paint(); };
/* ---- 27.11.6 (RideframeApp.onTick / retime): every input redraws at once; the 200 ms tick redraws only when the second changed ---- */
const ms = () => Math.round(performance.now());
let drawnSec = -1, drawnScr = '';

/* ---- drawing: js/watchscreens.js (garmin/source/Draw.mc line by line) on a js/watchdc.js Dc that measures like each watch ---- */
let shown8 = { texts: [], boxes: [] }; // the texts drawn on the fenix 8 face (the UI test: __watch.texts / boxes)

/* ---- faces on the page: bezel, five buttons, touch ---- */
const BTN = [['light', 'LIGHT', 300], ['up', 'UP', 262], ['down', 'DOWN', 218], ['start', 'START', 60], ['back', 'BACK', 120]];
const views = [];
function mount() {
  const host = $('#faces');
  for (const f of FACES) {
    const fig = document.createElement('figure'); fig.className = `wface ${f.mip ? 'mip' : 'amoled'}`; fig.dataset.face = f.id; fig.style.setProperty('--S', f.S + 'px');
    fig.innerHTML = `<div class="wscale"><div class="wbody">${BTN.map(([k, l, a]) => `<button class="wbtn ${k}" data-k="${k}" style="--a:${a}deg" aria-label="${l}"><i></i><span>${l}</span></button>`).join('')}
      <div class="wbezel">${f.mip ? '<b></b><b></b><b></b><b></b>' : ''}<canvas width="${f.S}" height="${f.S}" aria-label="${f.name} screen"></canvas><div class="wbuzz"></div></div></div></div>
      <figcaption><b>${f.name}</b><span>${f.sub}</span></figcaption>`;
    host.append(fig);
    const cv = fig.querySelector('canvas'), dpr = f.mip ? 1 : Math.min(3, window.devicePixelRatio || 1);
    cv.width = cv.height = f.S * dpr; const g = cv.getContext('2d'); views.push({ f, fig, cv, g, dpr });
    fig.querySelectorAll('.wbtn').forEach(b => holdable(b, b.dataset.k, f));
    touch(cv, f);
  }
  scale(); window.addEventListener('resize', scale);
}
function scale() { // phones: the watch shrinks to fit (the buttons stay clickable, taps are mapped back to watch pixels)
  for (const v of views) { const room = Math.min(document.documentElement.clientWidth - 32, 900), need = v.f.S + 170, k = Math.min(1, room / need); v.fig.style.setProperty('--k', k); }
}
/* ---- 1.13.2: the buttons (FlowDelegate.mc onKeyPressed / onKeyHold / onKeyReleased): js/watchflow.js keyDown / keyTimer / keyUp decide,
 *      a key with no hold meaning on the screen acts when it goes down (keyNow), a hold is only taken by a timer that runs on time ---- */
const KS = newKeys(), KMAP = { up: K_UP, down: K_DOWN, start: K_START, back: K_BACK };
let kT = 0;
function kArm() { clearTimeout(kT); kT = 0; if (KS.due) kT = setTimeout(() => { kT = 0; const e = keyTimer(KS, ms()); if (e) ev(e); kArm(); }, Math.max(1, KS.due - ms())); }
function kDown(name) { const k = KMAP[name]; const e = keyDown(KS, k, ms(), keyNow(F.scr, k)); if (e) ev(e); kArm(); }
function kUp(name) { const k = KMAP[name]; if (KS.k !== k) return; clearTimeout(kT); kT = 0; const e = keyUp(KS, k, ms()); if (e) ev(e); }
function kCancel(name) { if (KS.k === KMAP[name]) { clearTimeout(kT); kT = 0; KS.k = -1; KS.due = 0; } } // the pointer left the button: nothing
function holdable(el, k, f) { // UP / DOWN: short = one step, held = big steps every 350 ms; BACK held = menu; START, BACK on a recording: at once
  const down = e => { e.preventDefault(); el.classList.add('on'); if (k !== 'light') kDown(k); };
  const up = e => { if (!el.classList.contains('on')) return; el.classList.remove('on'); if (k === 'light') { light = !light; paint(); return; } kUp(k); };
  el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointerleave', () => { if (el.classList.contains('on')) { el.classList.remove('on'); kCancel(k); } });
  el.addEventListener('contextmenu', e => e.preventDefault());
}
/* ---- 1.14.0: touch through js/watchtouch.js: a gesture is one tap or one swipe (what the watch's system delivers), a drag over a list
 *      moves it row by row (the watch: the firmware's own list) ---- */
const TS = newTouch();
function touch(cv, f) {
  const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const io = () => ({ send: (e, a) => ev(e, a), lay: f.lay || LAY, now: now() });
  cv.addEventListener('pointerdown', e => { const [u, v] = at(e); tDown(TS, F, u, v, ms()); cv.setPointerCapture?.(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (!TS.on) return; const [u, v] = at(e); tMove(TS, F, u, v, ms(), io()); });
  cv.addEventListener('pointercancel', e => { const [u, v] = at(e); TS.done = TS.done || 'hold'; tUp(TS, F, u, v, ms(), io()); });
  cv.addEventListener('pointerup', e => { if (!TS.on) return; const [u, v] = at(e); tUp(TS, F, u, v, ms(), io()); });
}
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', Enter: 'start', ' ': 'start', Escape: 'back', Backspace: 'back' };
function keys() { // the keyboard: the same key logic as the buttons (kDown / kUp)
  addEventListener('keydown', e => { if (e.target.closest?.('input, textarea, select')) return; const k = KEYS[e.key]; if (e.key === 'ArrowLeft') { e.preventDefault(); return ev('swipeLeft'); } if (e.key === 'ArrowRight') { e.preventDefault(); return ev('swipeRight'); }
    if (e.key === 'm') return ev('menu'); if (!k) return; e.preventDefault(); if (e.repeat) return; kDown(k); });
  addEventListener('keyup', e => { const k = KEYS[e.key]; if (k) kUp(k); });
}

/* ---- vibration shown on the page: the watch shakes, a ring pulses ---- */
let buzzT = 0;
function buzz(kind) { if (kind === 'tap') { const b = $('#wCue'); if (b) b.textContent = 'Vibration: tap (40 ms)'; return; } // 27.11.6: a tap taken
  if (kind === 'tick') { const b = $('#wCue'); if (b) b.textContent = 'Vibration: tick (one wheel step, 20 ms)'; return; } // 23.11.7: too short to shake the preview
  for (const v of views) { v.fig.classList.remove('buzz', 'long'); void v.fig.offsetWidth; v.fig.classList.add('buzz'); if (kind === 'pr' || kind === 'rest') v.fig.classList.add('long'); }
  clearTimeout(buzzT); buzzT = setTimeout(() => views.forEach(v => v.fig.classList.remove('buzz', 'long')), 1200); const b = $('#wCue'); if (b) { b.textContent = { set: 'Vibration: short (set saved)', pr: 'Vibration: long double (record)', rest: 'Vibration: triple (rest over)', done: 'Vibration: long (finished)', error: 'Vibration: short double (no reps)',
  start: 'Vibration: short (timer started)', stop: 'Vibration: double (paused)', lap: 'Vibration: long (lap)', seg: 'Vibration: double (segment)' }[kind] || ''; } }

/* ---- 64-colour MIP: every pixel snapped to the palette (channels 00 / 55 / AA / FF), no soft edges, no transparency ---- */
function paint() {
  drawnSec = Math.floor(now()); drawnScr = F.scr;
  for (const { f, g, dpr } of views) {
    const S = f.S, C = f.C; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = C.bg; g.fillRect(0, 0, S, S);
    g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.clip();
    const dc = new Dc({ dev: f.id, g }), t0 = performance.now(); screen(dc, F, palette(!f.mip), now(), sum, { hasTouch: f.touch });
    if (f.id === 'fenix8solar47mm') frameDone(F, performance.now() - t0); // the frame time (the timer's floor on the watch)
    f.lay = { rows: LAY.rows.slice(), route: LAY.route, t0: LAY.t0, t1: LAY.t1, k0: LAY.k0, k1: LAY.k1, kw: LAY.kw }; // where this face drew its rows (tapAt)
    if (f.id === 'fenix8solar47mm') shown8 = { texts: dc.texts.map(t => t.t), boxes: dc.texts.map(t => [t.t, t.x0, t.iy0, t.x1, t.iy1]) };
    g.restore();
    if (f.mip) { if (light) { g.globalCompositeOperation = 'lighter'; g.fillStyle = '#003355'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'source-over'; } snap64(g, S); }
  }
  const s = $('#wScr'); if (s) s.textContent = F.scr;
}

/* ---- the panel next to the faces ---- */
function panel() {
  const p = $('#wPanel'); if (!p) return;
  const q = F.queue.length;
  p.querySelector('#wMode').innerHTML = [['demo', 'Demo data'], ['live', 'My account']].map(([k, l]) => `<button data-mode="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('');
  p.querySelector('#wState').textContent = live() ? (token ? `Paired${who ? ' with ' + who : ''}. Sessions go to this account.` : 'Not paired. On the phone: Settings, Devices, Garmin watch, Pair a watch. Enter the code here on the watch.') : 'Demo data. Nothing is sent.';
  p.querySelector('#wNet').textContent = [net, q ? `${q} ${q === 1 ? 'session waits' : 'sessions wait'} for the phone.` : ''].filter(Boolean).join(' ');
  p.querySelector('#wUnpair').hidden = !(live() && token);
  p.querySelector('#wCfg').textContent = cfgFrom === 'defaults' ? 'Screens and workouts: defaults. Sign in on the phone (Settings, Devices, Watch) to use your own.' : `Screens and workouts: from ${cfgFrom === 'watch' ? 'the paired account' : 'your account'}.`;
  p.querySelector('#wRoutes').textContent = rsrc === 'demo' ? `Routes: ${DEMO_ROUTES.length} demo routes, two of them with heights for the trainer.` : `Routes: ${F.routes ? F.routes.length : 0} sent from the phone (Routes, Send to watch).`;
  const hw = p.querySelector('#wHealth'); if (hw) { const h = healthBody(live() ? null : DEMO_HEALTH, now()); // 25.11.: what the watch sends at its start (POST /api/watch/health)
    hw.textContent = h ? `Recovery values (demo, not sent): sleep ${h.ss} · body battery ${h.bb} · resting HR ${h.rhr} · recovery ${Math.round(h.rt / 60)} h. The watch sends Garmin's own at every start.` : 'Recovery values: the watch sends Garmin\'s own (sleep score, body battery, resting HR …) at every start.'; }
  p.querySelector('#wSeg').disabled = !(F.rec && F.sp !== 'other' && F.scr === SCR.REC);
  p.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { if (mode === b.dataset.mode) return; mode = b.dataset.mode; store.set('mode', mode); boot(); });
}
function wirePanel() {
  $('#wNear').onchange = e => { near = e.target.checked; if (near && F.queue.length) push(); panel(); };
  $('#wGlance').onclick = () => { F.scr = SCR.GLANCE; paint(); };
  $('#wRestart').onclick = () => boot();
  $('#wSeg').onclick = segDemo;
  $('#wFast').onchange = e => { fast = e.target.checked; };
  $('#wKOn').onchange = e => { K.on = e.target.checked; if (!K.on && K.paired) { K.paired = false; K.sub = {}; ev('ble', { k: 'drop' }); } }; // out of range: the link drops
  $('#wKRefuse').onchange = e => { K.refuse = e.target.checked; };
  $('#wMOn').onchange = e => { M.on = e.target.checked; if (!M.on && M.paired) { M.paired = false; M.sub = {}; ev('pble', { k: 'drop' }); } };
  $('#wMSys').onchange = e => { sysPm = e.target.checked; ev('spw', sysPm ? 210 : null); };
  $('#wUnpair').onclick = () => { if (confirm('Forget the pairing on this preview watch?')) unpair('Unpaired.'); };
}

mount(); keys(); wirePanel(); boot();
setInterval(() => { const sc = F.scr; handle(F, 'tick', now()); drain();
  if (Math.floor(now()) !== drawnSec || F.scr !== sc || F.scr !== drawnScr) paint(); }, 200);
setInterval(() => { const base = F.scr === SCR.REST ? 128 - Math.min(30, (now() - (F.restEnd - F.restLen)) * .5) : F.start ? 112 : 72; ev('hr', Math.round(base + Math.random() * 6)); }, 2000); // a simulated heart rate (Sensor on the watch)
setInterval(() => { if (F.queue.length && near) push(); }, 30e3); // retry, like the watch does on its timer
setInterval(() => { if (F.rec && F.rec.st === 'run') ev('sample', simSample(fast ? 10 : 1)); }, 1000);
// the pretend trainer's data once a second: in ERG it holds the target (a little noise), on a route the legs push harder the
// steeper it feels (1.15.0), else what the legs give
setInterval(() => { if (K.scanning && K.on) for (const e of K.handle({ k: 'scan', on: true })) ev('ble', e); // a scan keeps reporting what is in range
  if (!K.paired || !K.on || !K.sub.ibd) return; const t = now(), erg = F.link.ctl && K.tgt > 0, g = K.grade; const kn = $('#wKNow'); if (kn) kn.textContent = g != null ? `Trainer: gradient ${g > 0 ? '+' : ''}${g.toFixed(1)} %` : erg ? `Trainer: ERG ${K.tgt} W` : '';
  ev('ble', K.data((erg ? K.tgt : g != null ? Math.max(0, 160 + 8 * g) : 150) + 6 * Math.sin(t * 1.7) + 3 * Math.sin(t / 3), 88 + 3 * Math.sin(t / 5))); }, 1000); // GPS and sensors while recording (Position / Sensor on the watch)
// 1.12.1: the power meter: the watch's own (spw) or the pretend one on the app's link (scan reports, power, its battery once)
setInterval(() => { if (sysPm) ev('spw', Math.round(210 + 25 * Math.sin(now() / 3)));
  if (M.scanning && M.on) for (const e of M.handle({ k: 'scan', on: true })) ev('pble', e);
  if (!M.paired || !M.on) return; if (M.sub.bat && F.pm.batt < 0) ev('pble', { k: 'ind', ch: 'bat', v: [72] });
  if (M.sub.cpm) ev('pble', M.data(225 + 30 * Math.sin(now() / 3), 0)); }, 1000);
/** one simulated second (or ten): a steady run at about 5:10 /km, a ride at about 34 km/h with power, other sports by heart rate */
function simSample(dt) {
  const t = now(), w = Math.sin(t / 7), sp = F.sp;
  if (sp === 'run') return { dt, v: 3.22 + .12 * w, hr: Math.round(150 + 4 * w), cad: Math.round(172 + 2 * w), up: .04 * dt };
  if (sp === 'ride') return { dt, v: 9.4 + 1.2 * w, hr: Math.round(142 + 5 * w), cad: Math.round(88 + 3 * w), pw: Math.round(232 + 40 * Math.sin(t / 3) + 20 * w), up: .12 * dt };
  return { dt, v: ['Walk', 'Hike'].includes(F.type) ? 1.35 : 0, hr: Math.round(118 + 8 * w) };
}
/** the segment sequence the phone's segment tracker will send: warning with a countdown, then live against the PR, then the result */
let segT = [];
function segDemo() {
  if (!F.rec || F.sp === 'other') return; segT.forEach(clearTimeout); segT = [];
  const ride = F.sp === 'ride', name = ride ? 'Col de la Croix climb' : 'Riverside sprint', len = ride ? 2400 : 800, need = ride ? 10.6 : 3.63, pr = ride ? 244 : 221;
  const at = (ms, a) => segT.push(setTimeout(() => ev('seg', { name, len, ...a }), ms));
  for (let i = 0; i <= 6; i++) at(i * 1000, { k: 'warn', eta: 30 - i * 5, pr });
  const deltas = [-4, -4, -3, -2, -1, 1, 2, 1, -1, -2, -3, -3];
  deltas.forEach((d, i) => at(7000 + i * 1000, { k: 'live', done: (i + 1) / deltas.length * len * .96, delta: d, need }));
  at(7000 + deltas.length * 1000, { k: 'end', time: pr - 3, delta: -3, pr: true });
}
document.fonts?.ready.then(paint);
