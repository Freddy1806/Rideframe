// Settings → Devices (18.11. the watch editor, 1.12.2 rebuilt as the screen configurator): the devices (the watch, a bike computer),
// each one's activities, and per activity its data screens as swipeable cards, each a live preview drawn by the device's own screen
// code (js/watchscreens.js for the round watch, js/edgescreens.js for an Edge) so the preview is the screen. A tap on a field opens the
// values (grouped), the chips under the cards set the layout (its number of fields), the last card adds a screen; Options per activity
// on a row of its own. Kept with the account (PUT /api/watch/config, tools/watch-api.mjs, js/watchfields.js validate), saved by itself;
// a local copy (kv 'watchCfg') keeps edits made offline, sent the next time this opens. The watch loads the config at its next start.
import { db } from './db.js';
import { account } from './account.js';
// the account's Strava connection for the watch's segments (tools/watch-feed.mjs linkStrava): this phone's Strava key, when it has one
const stravaHdr = () => { try { const k = localStorage.getItem('rf_strava_key'); return k ? { 'X-Strava-Key': k } : {}; } catch { return {}; } };
import { CATALOG } from './kraftlib.js';
import { STRAVA } from './sports.js';
import { MODES, icon } from './theme.js';
import { FIELDS, MORE, TOP, LIM, LAYS, MAX_PAGES, MAX_WORKOUTS, MAX_ITEMS, TRAINER_PAGES, TRAINER_DEF, GROUPS, OPTS, NUMS, FUEL_DEF, POOL_DEF, isWidget, defaults, validate, labelOf, rectOf } from './watchfields.js';
import { Dc, EDGE } from './watchdc.js';
import { dataPage, palette, recRing, pageDots, bigRows, screen } from './watchscreens.js';
import { edgePage, edgePalette, rectRows } from './edgescreens.js';
import { demoFlow, demoTrainer, NOW } from './watchdemo.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const GROUP = { Beine: 'Legs', Rücken: 'Back', Brust: 'Chest', Schultern: 'Shoulders', Arme: 'Arms', Rumpf: 'Core', Ganzkörper: 'Full body', Eigene: 'Custom' };
const mmss = s => s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} s`;
const clampN = (v, [lo, hi], step = 1) => Math.min(hi, Math.max(lo, Math.round((+v || 0) / step) * step));
/** the devices: the watch (round, the owner's fenix 8 Solar 47 mm drawn) and a bike computer (an Edge 540 / 840 drawn; its app is not
 *  built yet, the screens can be prepared) */
const DEVS = { watch: { n: 'Watch', sub: 'fenix 8', kind: 'round', dev: 'fenix8solar47mm', ico: 'watch' }, edge: { n: 'Bike computer', sub: 'Edge', kind: 'rect', dev: 'edge540', ico: 'ride', soon: true } };
/** the activities per device: [key, name, icon]; kraft and more open their own lists (workouts, sports) */
const ACTS = { watch: [['trainer', 'Indoor trainer', 'trainer'], ['ride', 'Ride', 'ride'], ['run', 'Run', 'run'], ['swim', 'Swim', 'swim'], ['kraft', 'Strength', 'kraft'], ['other', 'More sports', 'other']],
  edge: [['ride', 'Ride', 'ride'], ['other', 'More sports', 'other']] };
const ACT_N = Object.fromEntries(Object.values(ACTS).flat().map(([k, n]) => [k, n]));
const OPT_N = { segWarn: 'Segment alerts', autoLap: 'Auto lap', autoPause: 'Auto pause', vibrate: 'Vibration', drink: 'Drink reminder', eat: 'Eat reminder', pool: 'Pool length' };
const SVG = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const I_BACK = SVG('<path d="M15 5l-7 7 7 7"/>'), I_BIN = SVG('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'), I_L = SVG('<path d="M14 6l-6 6 6 6"/>'), I_R = SVG('<path d="M10 6l6 6-6 6"/>'), I_INFO = SVG('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>');

let C = null, st = { at: 0, dirty: false }, msg = '', bad = false, saveT = 0, scrT = 0, exList = [], nav = [], cur = 0;

async function api(method, body) { // own fetch: a 401 here must not sign the phone out (account.js does that)
  const r = await fetch('/api/watch/config', { method, cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-RF-Token': account()?.token || '', ...stravaHdr() }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Server is not answering.'), { status: r.status }); return j;
}
const keep = () => db.kvSet('watchCfg', { cfg: C, at: st.at, dirty: st.dirty }).catch(() => {});
/** a change: kept on the phone right away, sent after a short pause (several taps = one save) */
function changed() { st.dirty = true; keep(); msg = 'Saving …'; bad = false; status(); clearTimeout(saveT); saveT = setTimeout(save, 700); }
async function save() {
  clearTimeout(saveT); if (!st.dirty) return;
  const v = validate(C); if (v.error) { msg = v.error; bad = true; return status(); }
  try { const r = await api('PUT', C); st = { at: r.at, dirty: false }; msg = 'Saved ✓'; bad = false; }
  catch (e) { msg = e.status === 401 ? 'Sign in again to save.' : e.status ? e.message : 'Offline: kept on this phone.'; bad = true; }
  keep(); status();
}
async function load() {
  const L = await db.kvGet('watchCfg').catch(() => null);
  C = L && validate(L.cfg).cfg || defaults(); st = { at: L?.at || 0, dirty: !!L?.dirty }; // a copy of an older phone (v 1): migrated
  exList = await exercises();
  if (st.dirty) { msg = 'Sending …'; return save(); }
  try { const r = await api('GET'); C = validate(r.config).cfg || defaults(); st = { at: r.at, dirty: false }; keep(); msg = r.stored ? 'Saved ✓' : 'Defaults'; bad = false; }
  catch (e) { msg = e.status === 401 ? 'Sign in again.' : 'Offline: the copy on this phone.'; bad = !!e.status; }
}
/** every exercise of the app: catalogue, own ones (kv 'kraftEx' and the settings), whatever a session used; then the top 20 */
async function exercises() {
  const S = (await db.kvGet('settings').catch(() => null)) || {}, own = [...((await db.kvGet('kraftEx').catch(() => null)) || []), ...(S.kraftEx || [])];
  const m = new Map(CATALOG.map(e => [e.k, { k: e.k, n: e.n, t: e.t, g: e.g }]));
  for (const e of own) if (e?.k && !m.has(e.k)) m.set(e.k, { k: e.k, n: e.n || e.k, t: e.t || 'w', g: 'Custom', own: true });
  for (const w of (await db.kvGet('kraft').catch(() => null)) || []) for (const x of w.ex || []) if (x?.k && !m.has(x.k)) m.set(x.k, { k: x.k, n: x.n || x.k, t: x.t || 'w', g: 'Custom', own: true }); // done on another device
  for (const e of TOP) if (!m.has(e.id)) m.set(e.id, { k: e.id, n: e.n, t: e.t, g: 'Other' });
  return [...m.values()];
}
const exOf = k => exList.find(e => e.k === k) || { k, n: k, t: 'w', g: '' };

/** the row in Settings → Watch: signed in it opens the devices; signed out one line says what is set up here after signing in
 *  (23.11.: the owner did not find it; the start page also has it once a watch is paired, js/handy.js) */
export function cfgRow(box) {
  if (!box) return;
  if (!account()) { box.innerHTML = '<p class="phint" id="wcSignedOut">After signing in, you set up the watch screens (data fields per sport) and workouts here.</p>'; return; }
  box.innerHTML = `<button class="hrow hlink wcrow" id="wcOpen">${icon('watch', 'rico')}<div><b>Screens & workouts</b><small>Watch · Bike computer</small></div><i>›</i></button>`;
  $('#wcOpen', box).onclick = () => openEditor();
}

/* ---- the sheet: one view at a time (Back top left, the title once), the save state at the bottom ---- */
let sh = null;
/** first: '' = the devices; 'kraft' = straight to the watch's strength workouts (js/workoutspage.js); a sport = its screens on the watch */
export async function openEditor(first = '') {
  nav = [{ v: 'dev' }]; if (first) { nav.push({ v: 'acts', d: 'watch' }); nav.push(first === 'kraft' ? { v: 'kraft' } : { v: 'scr', d: 'watch', a: first }); }
  cur = 0; msg = 'Loading …'; bad = false;
  sh = document.createElement('div'); sh.className = 'psheet'; sh.id = 'wcSheet'; document.body.append(sh);
  sh.innerHTML = `<div class="psheetin wcfg"><div class="wchead"><button class="wcback" id="wcBack" aria-label="Back">${I_BACK}</button><h2 id="wcTitle"></h2><span id="wcHx"></span></div>
    <div id="wcBody" class="wcbody"></div><p class="phint" id="wcState" role="status"></p></div>`;
  sh.onclick = e => { if (e.target === sh) close(); }; $('#wcBack', sh).onclick = back;
  C = defaults(); draw(); await load(); if (sh) draw();
}
function close() { save(); if (sh) sh.remove(); sh = null; }
function back() { if (nav.length <= 1) return close(); const was = nav.pop(); cur = was.v === 'opts' ? cur : 0; draw(); $('.psheetin', sh).scrollTop = 0; }
function go(v) { nav.push(v); cur = 0; draw(); $('.psheetin', sh).scrollTop = 0; }
function status() { const p = sh && $('#wcState', sh); if (p) { p.textContent = msg; p.classList.toggle('perr', bad); p.classList.toggle('wcok', /✓/.test(msg)); } }
function draw() {
  if (!sh) return; clearTimeout(scrT); // a swipe's pending card of the cards drawn before
  const m = MODES.world; // the screens stay orange (the main colour), whatever the phone's mode colours are
  sh.style.setProperty('--accent', document.documentElement.dataset.theme === 'light' ? m.light : m.color);
  const V = nav[nav.length - 1], body = $('#wcBody', sh), t = $('#wcTitle', sh), hx = $('#wcHx', sh); hx.innerHTML = ''; body.className = 'wcbody wcv-' + V.v;
  if (V.v === 'dev') { t.textContent = 'Devices'; devView(body); }
  else if (V.v === 'acts') { t.textContent = DEVS[V.d].n; actsView(body, V.d); }
  else if (V.v === 'scr') { t.textContent = ACT_N[V.a]; scrView(body, V.d, V.a, hx); }
  else if (V.v === 'opts') { t.textContent = 'Options'; optsView(body, V.a); }
  else if (V.v === 'kraft') { t.textContent = 'Strength'; strengthTab(body); }
  else if (V.v === 'more') { t.textContent = 'Sports'; moreView(body); }
  status();
}
const tintSub = p => { const a = sh && sh.style.getPropertyValue('--accent'); if (a) p.style.setProperty('--accent', a); }; // the sheets on top keep the colour

/* -- the devices and their activities -- */
function devView(body) {
  body.innerHTML = Object.entries(DEVS).map(([k, d]) => `<button class="wcdev" data-dev="${k}"><span class="wcdevpic ${d.kind}">${icon(d.ico, 'rico')}</span><span><b>${d.n} · ${d.sub}</b>
    <small>${count(k)}</small></span>${d.soon ? '<em class="wcsoon">soon</em>' : ''}<i>›</i></button>`).join('');
  body.querySelectorAll('[data-dev]').forEach(b => b.onclick = () => go({ v: 'acts', d: b.dataset.dev }));
}
const count = d => { const n = ACTS[d].filter(([k]) => C.sports[k]).reduce((a, [k]) => a + scrOf(d, k).length, 0); return `${n} screens`; };
function actsView(body, d) {
  body.innerHTML = ACTS[d].map(([k, n, ic]) => `<button class="hrow hlink wcact" data-act="${k}">${icon(ic, 'rico')}<div><b>${n}</b><small>${actSub(d, k)}</small></div><i>›</i></button>`).join('');
  body.querySelectorAll('[data-act]').forEach(b => b.onclick = () => { const k = b.dataset.act; go(k === 'kraft' ? { v: 'kraft' } : { v: 'scr', d, a: k }); });
}
function actSub(d, k) {
  if (k === 'kraft') return `${C.workouts.length} ${C.workouts.length === 1 ? 'workout' : 'workouts'}`;
  if (k === 'trainer') return `${trOn().length + 1} screens`;
  const n = scrOf(d, k).length; return `${n} ${n === 1 ? 'screen' : 'screens'}${k === 'other' && d === 'watch' ? ` · ${C.more.length} sports` : ''}`;
}

/* -- the screens of an activity: d = device, a = activity -- */
const kindOf = d => DEVS[d].kind;
/** the screens shown (an Edge without its own: the watch's, laid out again) */
const scrOf = (d, a) => kindOf(d) === 'rect' ? rectOf(C.sports[a]) : C.sports[a].scr;
/** the screens to change: an Edge's first edit makes its own set (from the watch's) */
function own(d, a) { const s = C.sports[a]; if (kindOf(d) === 'rect' && !s.rect) s.rect = rectOf(s); return kindOf(d) === 'rect' ? s.rect : s.scr; }
const trOn = () => (C.trainer && Array.isArray(C.trainer.pages) ? C.trainer.pages : TRAINER_DEF).filter(k => TRAINER_PAGES[k]);
/** a screen kept inside the rules (js/watchfields.js fieldsOk) after a change: the map alone, one graphic, none on top of a round one, none on 6 */
function tidy(sc, kind, sp, keepAt = -1) {
  const F = FIELDS[sp], free = () => Object.keys(F).find(k => !F[k].w && !sc.f.includes(k));
  if (sc.f.includes('map') && sc.f.length > 1) sc.f = sc.f.map(x => x === 'map' ? free() : x);
  const w = sc.f.map((x, i) => isWidget(x) ? i : -1).filter(i => i >= 0);
  for (const i of w) if (w.length > 1 && i !== keepAt && i !== w[w.length - 1]) sc.f[i] = free(); // a second graphic: the older one goes
  if (kind === 'round' && sc.f.length === 6) sc.f = sc.f.map(x => isWidget(x) ? free() : x);
  if (kind === 'round' && sc.f.length > 1 && isWidget(sc.f[0])) [sc.f[0], sc.f[1]] = [sc.f[1], sc.f[0]];
  sc.lay = sc.f.length; return sc;
}
/** layout n for screen sc: fewer = the first n stay; more = values not on this screen (those on no other screen first) */
function relay(d, a, sc, n) {
  const F = FIELDS[a], used = new Set(own(d, a).flatMap(x => x.f)), keys = Object.keys(F).filter(k => !F[k].w);
  if (sc.f[0] === 'map') sc.f = [];
  const pool = [...keys.filter(k => !used.has(k)), ...keys.filter(k => used.has(k))].filter(k => !sc.f.includes(k));
  sc.f = n <= sc.f.length ? sc.f.slice(0, n) : [...sc.f, ...pool.slice(0, n - sc.f.length)];
  return tidy(sc, kindOf(d), a);
}
function scrView(body, d, a, hx) {
  const tr = a === 'trainer', kind = kindOf(d), L = tr ? ['target', ...trOn()] : scrOf(d, a), n = L.length, max = tr ? TRAINER_DEF.length + 1 : MAX_PAGES, canAdd = tr ? n < max : n < MAX_PAGES;
  cur = Math.max(0, Math.min(cur, n - (canAdd ? 0 : 1)));
  hx.innerHTML = `<button class="wcinfo" id="wcInfo" aria-label="How it works">${I_INFO}</button>`;
  $('#wcInfo', sh).onclick = () => { const p = $('.wctip', body); if (p) p.hidden = !p.hidden; };
  const isAdd = cur >= n, sc = isAdd ? null : L[cur], lays = LAYS[kind];
  body.innerHTML = `<p class="wctip" hidden>${tr ? 'Swipe through the screens. Target always comes first.' : 'Swipe through the screens, tap a value to change it.'}</p>
    <div class="wcc ${kind}" id="wcCards">${L.map((x, i) => `<div class="wccard" data-card="${i}"><canvas class="wccv ${kind}" data-i="${i}" aria-label="Screen ${i + 1}"></canvas></div>`).join('')}
      ${canAdd ? `<div class="wccard wcplus" data-card="${n}"><button id="wcAdd" class="${kind}" aria-label="Add a screen">+</button></div>` : ''}</div>
    <div class="wcdots">${L.map((x, i) => `<i class="${i === cur ? 'on' : ''}"></i>`).join('')}${canAdd ? `<i class="add${isAdd ? ' on' : ''}">+</i>` : ''}</div>
    <div class="wcbar2">${isAdd || tr ? '' : `<div class="wclays${lays.length > 6 ? ' two' : ''}" role="group" aria-label="Layout">${lays.map(k => `<button data-lay="${k}" class="${sc.lay === k ? 'on' : ''}">${k}</button>`).join('')}</div>`}
      ${isAdd ? '' : `<div class="wcmove"><button data-mv="-1" aria-label="Move left" ${cur <= (tr ? 1 : 0) || tr && cur === 0 ? 'disabled' : ''}>${I_L}</button><button data-mv="1" aria-label="Move right" ${cur >= n - 1 || tr && cur === 0 ? 'disabled' : ''}>${I_R}</button>
        <button id="wcDel" aria-label="Delete screen" ${n <= 1 || tr && cur === 0 ? 'disabled' : ''}>${I_BIN}</button></div>`}</div>
    ${tr ? '' : `<button class="hrow hlink wcopt" id="wcOpts"><div><b>Options</b><small>${optSub(a)}</small></div><i>›</i></button>`}
    ${a === 'other' && d === 'watch' ? `<button class="hrow hlink wcopt" id="wcSports"><div><b>Sports</b><small>${C.more.length} of ${MORE.length} on the watch</small></div><i>›</i></button>` : ''}`;
  const box = $('#wcCards', body);
  body.querySelectorAll('canvas[data-i]').forEach(cv => paint(cv, d, a, L[+cv.dataset.i], +cv.dataset.i, n));
  requestAnimationFrame(() => { const c = box.querySelector(`[data-card="${cur}"]`); if (c) box.scrollLeft = c.offsetLeft - (box.clientWidth - c.offsetWidth) / 2; });
  box.onscroll = () => { clearTimeout(scrT); scrT = setTimeout(() => { if (!box.isConnected) return; const cs = [...box.children], mid = box.scrollLeft + box.clientWidth / 2;
    const i = cs.reduce((b, c, k) => Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid) < Math.abs(cs[b].offsetLeft + cs[b].offsetWidth / 2 - mid) ? k : b, 0);
    if (i !== cur) { cur = i; draw(); } }, 90); };
  body.querySelectorAll('canvas[data-i]').forEach(cv => cv.onclick = e => { const i = +cv.dataset.i; if (i !== cur) { cur = i; return draw(); } if (tr) return;
    const r = cv.getBoundingClientRect(), k = cellAt(kind, L[i].f, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); if (k >= 0) valueSheet(d, a, i, k); });
  const add = $('#wcAdd', body); if (add) add.onclick = () => tr ? trAdd() : addScreen(d, a);
  body.querySelectorAll('[data-lay]').forEach(b => b.onclick = () => { relay(d, a, own(d, a)[cur], +b.dataset.lay); changed(); draw(); });
  body.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { const l = tr ? trOn() : own(d, a), j = tr ? cur - 1 : cur, k = j + +b.dataset.mv; [l[j], l[k]] = [l[k], l[j]]; if (tr) C.trainer = { pages: l }; cur += +b.dataset.mv; changed(); draw(); });
  const del = $('#wcDel', body); if (del) del.onclick = () => { if (tr) C.trainer = { pages: trOn().filter((x, i) => i !== cur - 1) }; else own(d, a).splice(cur, 1); cur = Math.max(0, cur - 1); changed(); draw(); };
  const op = $('#wcOpts', body); if (op) op.onclick = () => go({ v: 'opts', d, a });
  const spb = $('#wcSports', body); if (spb) spb.onclick = () => go({ v: 'more' });
}
const optSub = a => { const s = C.sports[a]; return [...OPTS[a].filter(k => s[k]).map(k => OPT_N[k]), ...(a === 'swim' ? [`${s.pool ?? POOL_DEF} m pool`] : [])].join(' · ') || 'All off'; };
/** a new screen: the last one's layout with values not shown yet (round: never 6 with a graphic, so numbers only) */
function addScreen(d, a) {
  const l = own(d, a), last = [...l].reverse().find(x => x.f[0] !== 'map'), sc = { lay: 0, f: [] };
  l.push(sc); relay(d, a, sc, last ? Math.min(last.lay, 4) : 4); cur = l.length - 1; changed(); draw();
}
function trAdd() { const off = TRAINER_DEF.filter(k => !trOn().includes(k)); if (!off.length) return;
  pickSheet('Add a screen', off.map(k => [k, TRAINER_PAGES[k][0], '']), null, k => { C.trainer = { pages: [...trOn(), k] }; cur = trOn().length; changed(); draw(); }); }
/** draws screen sc (i of n) of activity a into canvas cv the way device d does */
function paint(cv, d, a, sc, i, n) {
  const D = DEVS[d], E = EDGE[D.dev], W = E ? E.W : 260, H = E ? E.H : 260, dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const dc = new Dc({ dev: D.dev, g }), P = palette(false);
  if (a === 'trainer') { cv.dataset.fields = sc; g.save(); g.beginPath(); g.arc(W / 2, H / 2, W / 2, 0, Math.PI * 2); g.clip(); screen(dc, demoTrainer(sc), P, NOW, null, { hasTouch: true }); g.restore(); return; }
  cv.dataset.fields = sc.f.join(','); const F = demoFlow(a);
  if (E) { edgePage(dc, F, edgePalette(), sc.f, F.rec, NOW); return; }
  g.save(); g.beginPath(); g.arc(W / 2, H / 2, W / 2, 0, Math.PI * 2); g.clip();
  dataPage(dc, F, W, P, sc.f[0] === 'map' ? 'map' : sc.f, F.rec, NOW); recRing(dc, W, P, true); pageDots(dc, W, P, n, i); g.restore();
}
/** the field under a tap at x, y (fractions of the preview) on a screen with fields f, the rows as the device draws them; -1 none */
function cellAt(kind, f, x, y) {
  if (f[0] === 'map' || f.length === 1) return 0;
  const pick = (rows, wt, top, bot) => { const sw = wt.reduce((p, q) => p + q, 0); let y0 = top, k = 0;
    for (let i = 0; i < rows.length; i++) { const y1 = y0 + (bot - top) * wt[i] / sw; if (y < y1 || i === rows.length - 1) return k + (rows[i].length > 1 && x >= .5 ? 1 : 0); k += rows[i].length; y0 = y1; } return -1; };
  const ix = (rows, wt, top, bot, ids) => { const r = pick(rows, wt, top, bot); return ids.indexOf(rows.flat()[r]); };
  if (kind === 'rect') { const rows = rectRows(f); return ix(rows, rows.map((r, i) => isWidget(r[0]) ? 1.2 : (i === 0 && r.length === 1 && rows.length > 2 ? 1.45 : 1)), .065, 1, f); }
  const n = f.length;
  if (n === 6) return ix([[f[0]], [f[1], f[2]], [f[3], f[4]], [f[5]]], [.95, 1.05, 1.05, .95], .08, .92, f);
  if (n === 5 || f.some(isWidget)) { if (n === 5 && y < .19) return 0; const ids = n === 5 ? f.slice(1) : f, rows = bigRows(ids);
    return ix(rows, rows.map((r, i) => isWidget(r[0]) ? .8 : (i === 0 ? 1.45 : 1)), n === 5 ? .19 : .08, .91, f); }
  if (n === 2) return y < .5 ? 0 : 1;
  if (n === 3) return y < .48 ? 0 : x < .5 ? 1 : 2;
  return y < .355 ? 0 : y < .615 ? (x < .5 ? 1 : 2) : 3;
}
/** the values for field k of screen i, grouped; a value on the screen swaps places, Map makes it the map screen */
function valueSheet(d, a, i, k) {
  const kind = kindOf(d), sc = scrOf(d, a)[i], F = FIELDS[a], cur0 = sc.f[k], noW = kind === 'round' && (sc.f.length === 6 || sc.f.length > 1 && k === 0);
  const groups = GROUPS.map(([g, ids]) => [g, ids.filter(x => F[x] && !(noW && F[x].w && x !== 'map'))]).filter(([, ids]) => ids.length);
  pickSheet(F[cur0]?.l || 'Value', groups.map(([g, ids]) => [g, ids.map(x => [x, F[x].l, x === 'map' ? 'the whole screen' : F[x].w ? 'graphic' : [F[x].u, F[x].demo].filter(Boolean).join(' · ')])]), cur0, x => {
    const s = own(d, a)[i];
    if (x === 'map') { s.f = ['map']; s.lay = 1; }
    else { const at = s.f.indexOf(x); if (at >= 0) { s.f[at] = s.f[k]; s.f[k] = x; } else s.f[k] = x; tidy(s, kind, a, k); }
    changed(); draw();
  });
}
/** a bottom sheet of choices: list = [[group, [[key, name, sub]]]] or [[key, name, sub]]; on = the current key */
function pickSheet(title, list, on, pick) {
  const p = document.createElement('div'); p.className = 'psheet'; p.id = 'wcPick';
  const btn = ([k, n, s]) => `<button data-f="${k}" class="${k === on ? 'on' : ''}"><b>${esc(n)}</b>${s ? `<small>${esc(s)}</small>` : ''}</button>`;
  const grouped = Array.isArray(list[0]?.[1]);
  p.innerHTML = `<div class="psheetin wcpicks"><div class="wchead"><button class="wcback" id="wcPickX" aria-label="Back">${I_BACK}</button><h2>${esc(title)}</h2><span></span></div>
    ${grouped ? list.map(([g, l]) => `<h3 class="wcgh">${esc(g)}</h3><div class="ppick wcpick">${l.map(btn).join('')}</div>`).join('') : `<div class="ppick wcpick">${list.map(btn).join('')}</div>`}</div>`;
  document.body.append(p); tintSub(p); p.onclick = e => { if (e.target === p) p.remove(); }; $('#wcPickX', p).onclick = () => p.remove();
  p.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { p.remove(); pick(b.dataset.f); });
}

/* -- Options of an activity: the switches, the fuel reminder's minutes, the pool -- */
function optsView(body, a) {
  const s = C.sports[a], num = (k, v) => `<label class="prow wcnum2"><span><b>${OPT_N[k]}</b></span><span class="wcstep"><button data-dn="${k}" aria-label="Less">−</button><output data-o="${k}">${v}</output><button data-up="${k}" aria-label="More">+</button></span></label>`;
  const mins = v => v ? `${v} min` : 'Off';
  body.innerHTML = OPTS[a].map(k => `<label class="prow wcsw"><span><b>${OPT_N[k]}</b></span><input type="checkbox" class="toggle" data-sw="${k}" ${s[k] ? 'checked' : ''}></label>`).join('')
    + (a === 'ride' ? num('drink', mins(s.drink ?? FUEL_DEF.drink)) + num('eat', mins(s.eat ?? FUEL_DEF.eat)) : '')
    + (a === 'swim' ? `<div class="prow wcsw"><span><b>${OPT_N.pool}</b></span><div class="pseg wcpool">${[25, 33, 50].map(m => `<button data-pool="${m}" class="${(s.pool ?? POOL_DEF) === m ? 'on' : ''}">${m} m</button>`).join('')}</div></div>` : '');
  body.querySelectorAll('[data-sw]').forEach(i => i.onchange = () => { s[i.dataset.sw] = i.checked; changed(); });
  const step = (k, dlt) => { const [lo, hi] = NUMS.ride[k], v = Math.min(hi, Math.max(lo, (s[k] ?? FUEL_DEF[k]) + dlt)); s[k] = v; changed(); $(`[data-o="${k}"]`, body).textContent = mins(v); };
  body.querySelectorAll('[data-dn]').forEach(b => b.onclick = e => { e.preventDefault(); step(b.dataset.dn, -5); });
  body.querySelectorAll('[data-up]').forEach(b => b.onclick = e => { e.preventDefault(); step(b.dataset.up, 5); });
  body.querySelectorAll('[data-pool]').forEach(b => b.onclick = () => { s.pool = +b.dataset.pool; changed(); draw(); });
}

/* -- more: the other sports on the watch (their screens: the "More sports" screens) -- */
function moreView(body) {
  const groups = [...new Set(MORE.map(t => STRAVA[t][0]))];
  body.innerHTML = `<h3 class="ksec">On the watch <span class="wccount">${C.more.length} of ${MORE.length}</span></h3>
    ${groups.map(g => `<div class="wcgrp"><h4>${esc(MODES[g]?.name || g)}</h4>${MORE.filter(t => STRAVA[t][0] === g).map(t => `<label class="prow wcsp"><span>${esc(labelOf(t))}</span><input type="checkbox" class="toggle" data-sp="${t}" ${C.more.includes(t) ? 'checked' : ''}></label>`).join('')}</div>`).join('')}`;
  body.querySelectorAll('[data-sp]').forEach(i => i.onchange = () => { const t = i.dataset.sp; C.more = i.checked ? MORE.filter(x => x === t || C.more.includes(x)) : C.more.filter(x => x !== t); changed(); $('.wccount', body).textContent = `${C.more.length} of ${MORE.length}`; });
}

/* -- strength: the workouts for the watch -- */
const sets = w => w.items.reduce((a, x) => a + x.sets, 0);
function strengthTab(body) {
  body.innerHTML = `<div class="wclist">${C.workouts.length ? C.workouts.map((w, i) => `<button class="hrow hlink wcw" data-w="${i}"><div><b>${esc(w.name)}</b><small>${w.items.length} ${w.items.length === 1 ? 'exercise' : 'exercises'} · ${sets(w)} sets</small></div><i>›</i></button>`).join('')
      : '<p class="phint">No workouts yet.</p>'}</div>
    ${C.workouts.length < MAX_WORKOUTS ? '<button class="btn ghost" id="wcNewW">New workout</button>' : `<p class="phint">Up to ${MAX_WORKOUTS} workouts.</p>`}`;
  body.querySelectorAll('[data-w]').forEach(b => b.onclick = () => workoutSheet(C.workouts[+b.dataset.w]));
  const nw = $('#wcNewW', body); if (nw) nw.onclick = () => { const w = { id: 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: `Workout ${C.workouts.length + 1}`, items: [] }; C.workouts.push(w); changed(); draw(); workoutSheet(w, true); };
}
function workoutSheet(w, fresh = false) {
  const p = document.createElement('div'); p.className = 'psheet'; p.id = 'wcWork'; document.body.append(p); tintSub(p);
  const done = () => { p.remove(); draw(); };
  const paint = () => {
    p.innerHTML = `<div class="psheetin"><div class="label">Workout</div>
      <label class="wcname"><span>Name</span><input type="text" id="wcWName" maxlength="40" value="${esc(w.name)}" autocomplete="off"></label>
      <div class="wcitems">${w.items.map((it, i) => { const e = exOf(it.ex); return `<div class="wci"><span class="wcno">${i + 1}</span><button class="wcit" data-it="${i}"><b>${esc(e.n)}</b><small>${itemTxt(it, e)}</small></button>
        <span class="wcmv"><button data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button><button data-dn="${i}" aria-label="Move down" ${i < w.items.length - 1 ? '' : 'disabled'}>↓</button><button data-del="${i}" aria-label="Remove">×</button></span></div>`; }).join('')
        || '<p class="phint">Add the exercises in the order you train them.</p>'}</div>
      ${w.items.length < MAX_ITEMS ? '<button class="btn ghost" id="wcAddEx">+ Exercise</button>' : `<p class="phint">Up to ${MAX_ITEMS} exercises.</p>`}
      <div class="pfoot"><button class="btn danger" id="wcWDel">Delete</button><button class="btn" id="wcWOk">Done</button></div></div>`;
    const nm = $('#wcWName', p); nm.oninput = () => { const v = nm.value.replace(/[<>]/g, '').trim(); if (v) { w.name = v.slice(0, 40); changed(); } };
    if (fresh) { fresh = false; nm.select?.(); }
    p.querySelectorAll('[data-it]').forEach(b => b.onclick = () => itemSheet(w.items[+b.dataset.it], paint));
    p.querySelectorAll('[data-up],[data-dn]').forEach(b => b.onclick = () => { const i = +(b.dataset.up ?? b.dataset.dn), j = b.dataset.up != null ? i - 1 : i + 1; [w.items[i], w.items[j]] = [w.items[j], w.items[i]]; changed(); paint(); });
    p.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { w.items.splice(+b.dataset.del, 1); changed(); paint(); });
    const add = $('#wcAddEx', p); if (add) add.onclick = () => exPicker(k => { const e = exOf(k), it = { ex: k, sets: 3, reps: e.t === 'time' ? 60 : e.t === 'bw' ? 10 : 8, kg: e.t === 'w' ? 20 : 0, rest: e.t === 'time' ? 60 : 90 }; w.items.push(it); changed(); paint(); itemSheet(it, paint); });
    $('#wcWDel', p).onclick = () => { if (!confirm(`Delete "${w.name}"?`)) return; C.workouts.splice(C.workouts.indexOf(w), 1); changed(); done(); };
    $('#wcWOk', p).onclick = done;
  };
  p.onclick = e => { if (e.target === p) done(); }; paint();
}
const itemTxt = (it, e) => `${it.sets} × ${e.t === 'time' ? mmss(it.reps) : it.reps + ' reps'}${it.kg ? ` · ${it.kg} kg` : e.t === 'bw' ? ' · body weight' : ''} · rest ${mmss(it.rest)}`;
function itemSheet(it, back) {
  const e = exOf(it.ex), p = document.createElement('div'); p.className = 'psheet'; p.id = 'wcItem'; document.body.append(p); tintSub(p);
  const row = (k, l, v, lim, step) => `<label class="prow wcnum"><span>${l}</span><input type="number" inputmode="${step < 1 ? 'decimal' : 'numeric'}" data-n="${k}" min="${lim[0]}" max="${lim[1]}" step="${step}" value="${v}"></label>`;
  p.innerHTML = `<div class="psheetin"><div class="label">${esc(e.n)}</div>
    ${row('sets', 'Sets', it.sets, LIM.sets, 1)}${row('reps', e.t === 'time' ? 'Seconds' : 'Reps', it.reps, e.t === 'time' ? [5, 100] : LIM.reps, e.t === 'time' ? 5 : 1)}
    ${e.t === 'time' ? '' : row('kg', e.t === 'bw' ? 'Extra kg' : 'Weight kg', it.kg, LIM.kg, .25)}
    <label class="prow wcnum"><span>Rest</span><select data-n="rest">${[0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 420, 600].map(s => `<option value="${s}" ${s === it.rest ? 'selected' : ''}>${s ? mmss(s) : 'none'}</option>`).join('')}</select></label>
    <div class="pfoot"><button class="btn" id="wcItOk">Done</button></div></div>`;
  const ok = () => { p.querySelectorAll('[data-n]').forEach(i => { const k = i.dataset.n; it[k] = k === 'kg' ? clampN(i.value, LIM.kg, .25) : k === 'reps' && e.t === 'time' ? clampN(i.value, [5, 100], 5) : clampN(i.value, LIM[k]); }); changed(); p.remove(); back(); };
  p.querySelectorAll('[data-n]').forEach(i => i.onchange = () => {}); $('#wcItOk', p).onclick = ok; p.onclick = ev => { if (ev.target === p) ok(); };
}
function exPicker(pick) {
  const p = document.createElement('div'); p.className = 'psheet'; p.id = 'wcEx'; document.body.append(p); tintSub(p);
  const groups = [...new Set(exList.map(e => e.own ? 'Your exercises' : GROUP[e.g] || e.g))].sort((a, b) => (b === 'Your exercises') - (a === 'Your exercises'));
  p.innerHTML = `<div class="psheetin"><div class="label">Add exercise</div><input type="search" class="wcsearch" id="wcQ" placeholder="Search" autocomplete="off" aria-label="Search exercises">
    <div class="wcexl">${groups.map(g => `<h3 class="ksec" data-g>${esc(g)}</h3>${exList.filter(e => (e.own ? 'Your exercises' : GROUP[e.g] || e.g) === g).map(e => `<button class="wcex" data-ex="${esc(e.k)}" data-q="${esc(e.n.toLowerCase())}"><b>${esc(e.n)}</b><small>${e.t === 'time' ? 'time' : e.t === 'bw' ? 'body weight' : 'weight'}</small></button>`).join('')}`).join('')}</div>
    <div class="pfoot"><button class="btn ghost" id="wcExX">Cancel</button></div></div>`;
  const q = $('#wcQ', p); q.oninput = () => { const t = q.value.trim().toLowerCase(); p.querySelectorAll('[data-q]').forEach(b => b.hidden = !!t && !b.dataset.q.includes(t)); p.querySelectorAll('[data-g]').forEach(h => { let n = h.nextElementSibling, any = false; while (n && !n.matches('[data-g]')) { any ||= !n.hidden; n = n.nextElementSibling; } h.hidden = !any; }); };
  p.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { p.remove(); pick(b.dataset.ex); });
  $('#wcExX', p).onclick = () => p.remove(); p.onclick = e => { if (e.target === p) p.remove(); };
}

export const _test = { get C() { return C; }, save }; // for the UI test (tools/watchcfg-ui.cjs)
