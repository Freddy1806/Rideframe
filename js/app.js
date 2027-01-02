import { trainingView } from './training.js';
import { markHome } from './util.js';
markHome('desktop'); // the phone pages' back arrow returns here (js/util.js appHome)
import { account, accountsAvailable, syncAccount, settingsChanged, accountModal, syncNumbers } from './account.js';
import { db, uid } from './db.js';
import { readGoProGPS } from './gpmf.js';
import { buildTrack, improveElevation, parseGPX, STEP, eleAt } from './track.js';
import { Trainer, HeartRate, heartNow, chooserHint } from './trainer.js';
import { makeDemoTrack, demoThumb } from './demo.js';
import { makeCoastTrack, loadRealTrack, makeBuiltinTrack, DESIGNED } from './routes.js';
import { gearsFrom, CASSETTE_NAMES, cogSettings, parseRings } from './gears.js';
import { profileSVG, drawDetailProfile } from './profile.js';
import { RideSession, simulateRide } from './ride.js';
import { findSegments, segmentBests, SEG_KIND } from './segments.js';
import { dashboardHTML, wireDashboard } from './dashboard.js';
import { gameVersion } from './uebridge.js';
import { fovOf, FOV_MIN, FOV_MAX } from './fov.js';
import { fmtTime, fmtKm, fmtNum, esc, bestAvg } from './util.js';
import { stampNumbers, mergeNumbers, GROUPS, TESTS } from './numbers.js'; // FTP, heart rate, weight: one set for laptop and phone, the newest value counts
import { openControllerTest, PAD_RIDE, PAD_MENU, KEYS_RIDE, KEYS_MENU } from './controller.js';
import { initRemote, openRemote, miniRemote } from './remotepad.js';
import { click } from './zwiftclick.js';
import { stravaButton } from './stravaup.js';
import { routeFns } from './tcx.js';
import { hudPrefs, hudControlsHTML, wireHudControls } from './hudprefs.js';
import { allWorkouts, setMyWorkouts, workoutById, workoutDuration, workoutSVG, setFtp } from './workouts.js';
import { lastRideHTML, ridePageHTML, mountRidePage, wireRideLinks } from './ridepage.js';
import { loadShared, sharedFor, shareRide, importShared, groupModal } from './share.js';
import { workoutOptions, wireRoutePick } from './myworkouts-ui.js';
import { loadPersonal } from './myworkouts-store.js';
import { loadCoach } from './coachworkouts.js';
import { DRAFT_KEY, draftOn, draftUsable, draftRidden } from './ridedraft.js';
import { knownDevices, rememberedDevice } from './rejoin.js';
import { watchTitle } from './watchtitle.js';
import { trainerName, renameBtn, renameForm, knownRows, wireNames, renaming, endRename, syncTrainers } from './trainernames.js';

const $ = s => document.querySelector(s);
const main = $('#main');

export const state = {
  settings: { riderKg: 75, bikeKg: 8.5, ftp: 250, cadence: 90, shiftMode: 'real', chainrings: '50,34', cassette: '11-34', wheel: 2105, realGear: '50x17', profileDone: false, difficulty: 100, downhill: 50, accent: 'orange', muteVideo: true, improveEle: true, ghost: 'best' },
  routes: [],
  rides: [],
  trainer: new Trainer(),
  hr: null,
  view: 'library',
};

const ACCENTS = { orange: '#ff5a1f', volt: '#d9ff3f', violet: '#8b6cff' };

// ---------------- built-in routes (no video) ----------------
const builtins = {};
const BUILTIN = {
  coast: () => { const track = makeCoastTrack(); return { id: 'coast', name: 'Rocky Coast', place: 'Threshold intervals · 4 climbs of 8–12 min · medieval villages by the sea', source: 'demo', parts: [], track, createdAt: 1, thumb: demoThumb(track, 1200) }; },
  demo: () => { const track = makeDemoTrack(); return { id: 'demo', name: 'Passo Demo', place: 'Built-in demo route · no video', source: 'demo', parts: [], track, createdAt: 0, thumb: demoThumb(track) }; },
};
Object.entries(DESIGNED).forEach(([id, D], k) => { BUILTIN[id] = () => { const track = makeBuiltinTrack(id);
  return { id, name: D.name, place: `${D.place} · ${(track.length / 1000).toFixed(0)} km · ${track.gain} m climb`, source: 'demo', parts: [], track, createdAt: 1.1 + k * 0.1, thumb: demoThumb(track, 1200) }; }; });
function getBuiltin(id) { return builtins[id] ||= BUILTIN[id](); }
function getDemoRoute() { return getBuiltin('demo'); }

// ---------------- boot ----------------
async function boot() {
  const saved = await db.kvGet('settings').catch(() => null);
  state.defaults = structuredClone(state.settings); // what an account without settings starts with (js/account.js enter)
  if (saved) Object.assign(state.settings, saved);
  setFtp(state.settings.ftp);
  state.trainer.pmOnly = state.settings.powerSource === 'pm'; // power meter only (js/ridesetup.js): RIDEFRAME never controls the trainer
  setMyWorkouts(state.settings.myWorkouts);
  const hasAcc = await accountsAvailable();
  if (hasAcc && account()) await syncAccount(state).catch(e => console.warn('Konto-Abgleich:', e.message)); // also sends the rides saved while offline
  seeNumbers(); setFtp(state.settings.ftp);
  setMyWorkouts(state.settings.myWorkouts); // the account may have brought own workouts from another device
  await loadPersonal(); // personal workouts (js/myworkouts-store.js): the account's, or this browser's when signed out
  await loadCoach(); // coach workouts from coach/workouts.json on the host (js/coachworkouts.js): new ones without a new app version
  const params = new URLSearchParams(location.search);
  if (params.get('accent')) state.settings.accent = params.get('accent');
  applyAccent();
  // real Lofoten roads on their real terrain, present once the Mac has built them (assets/dem/<id>.json + .bin)
  const REAL = { kueste60: 'real coast road · almost flat, gently rolling', reine_aa: 'Lofoten classic · fishing villages, bridges, tunnels' };
  // the open-world island (tools/island.mjs, Freddy 18.11., live 19.11.): fixed tours until the junction choice is in; ?noinsel hides them
  if (!params.has('noinsel')) Object.assign(REAL, { insel_koenig: 'island · North Pass, castle summit, lighthouse', insel_feierabend: 'island · East Saddle and the cliffs',
    insel_suedsattel: 'island · river valley, South Saddle, beach', insel_westpass: 'island · monastery and the West Pass', insel_bruecke: 'island · 5 km bridge over the sea to Seal Isle', insel_runde: 'island · the whole coast ring' });
  REAL.highlands70 = 'real Highland road · viaduct, lochs, Glen Coe'; // Highland Crossing (tools/highlands/augment.py): its own world of models
  REAL.highlands_leven = 'loop round Loch Leven · Glencoe, Kinlochleven, Ballachulish Bridge'; // the same Highland world, json "hl" settings
  REAL.alnwick_loop = 'Northumberland loop · Alnwick castle, Alnmouth coast, Warkworth'; // lowland look of the Highland world (json "hl".look)
  await Promise.all(Object.entries(REAL).map(async ([id, what], k) => { const real = await loadRealTrack(id); if (!real) return;
    BUILTIN[id] = () => ({ id, name: ({ kueste60: 'Coast Road', highlands70: 'Highland Crossing', highlands_leven: 'Loch Leven Loop', alnwick_loop: 'Castle Loop Northumberland' })[id] || real.name || id, place: `${(real.length / 1000).toFixed(0)} km ${what} · ${real.gain} m climb`, source: 'demo', parts: [], track: real, createdAt: 2 + k, thumb: demoThumb(real, 1200) }); }));
  await reload();
  await loadShared();
  if (params.has('seed')) await seedDemoRides();
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => go(t.dataset.view)));
  $('#trainerPill').addEventListener('click', connectTrainer);
  $('#hrPill').addEventListener('click', connectHR);
  state.trainer.addEventListener('link', () => updateTrainerPill());
  state.trainer.addEventListener('status', () => { updateTrainerPill(); const e = document.querySelector('#trState'), b = document.querySelector('#trBtn'); if (e) e.textContent = trState(); trNames(); if (b) b.textContent = state.trainer.connected ? 'Disconnect' : 'Connect'; });
  $('#fileInput').addEventListener('change', e => { importFiles([...e.target.files]); e.target.value = ''; });
  document.addEventListener('dragover', e => { e.preventDefault(); document.querySelector('.add-card')?.classList.add('drag'); });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.querySelector('.add-card')?.classList.remove('drag'); });
  document.addEventListener('drop', e => { e.preventDefault(); document.querySelector('.add-card')?.classList.remove('drag'); if (e.dataTransfer.files.length) importFiles([...e.dataTransfer.files]); });
  updateTrainerPill();
  reopenDevices(); // Chrome: the trainer and strap of the last session come back without a chooser (js/rejoin.js)
  window.addEventListener('online', () => { import('./account.js').then(a => a.retryPushes()).catch(() => {}); stravaAuto(); }); // rides saved offline go to the account when the line is back
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { stravaAuto(); freshNumbers(); } }); // back at the laptop: what Garmin / Wahoo sent to Strava meanwhile
  // a ride that did not end (reload, crash, closed tab: js/ridedraft.js): its sheet comes first, even on a ?view=ride link
  const draft = draftOn() && !params.has('auto') ? await db.kvGet(DRAFT_KEY).catch(() => null) : null;
  const v = draftUsable(draft) && params.get('view') === 'ride' ? 'library' : params.get('view');
  if (v === 'detail') go('detail', params.get('id') || 'demo');
  else if (v === 'ride' && params.get('open')) { const [a, b] = params.get('open').split('-'); startOpenWorld(a, b); }
  else if (v === 'ride') startRide(params.get('id') || 'demo', { autopilot: params.has('auto'), at: +params.get('at') || 0 });
  else go(v || 'library');
  if (hasAcc) startOnline();
  if (hasAcc) syncTrainers().then(ch => { if (ch) { updateTrainerPill(); trNames(); } }); // the trainers' names of the account
  if (hasAcc) { $('#accPill').hidden = false; $('#accPill').addEventListener('click', () => accountModal(state)); updateAccPill(); }
  (async () => {
    if (draftUsable(draft)) await offerResume(draft); else if (draft) db.kvDel(DRAFT_KEY).catch(() => {});
    if (hasAcc && !account() && !state.settings.accountAsked && !params.has('noprofile') && v !== 'ride') {
      state.settings.accountAsked = true; saveSettings(); await accountModal(state, { first: true });
    }
    if (!state.settings.profileDone && !params.has('noprofile') && v !== 'ride') profileModal();
    else if (params.get('join')) groupModal({ code: params.get('join'), startRide });
    else if (/^[0-9a-f]{12}$/.test(params.get('live') || '')) liveJoinById(params.get('live')); /* "Copy link" on the phone's "Riding now" */
  })();
  setTimeout(stravaAuto, 1500); // owner 23.11.: new Strava activities without a click, after the start has settled (never blocks it)
  db.persist();
  showVersion();
  initRemote(state); // phone remote (js/remotepad.js): keeps its session over a reload, findable by the account
}

/** version next to the logo; checks every 10 min whether the host has a newer one (then: click to reload) */
async function showVersion() {
  const tag = $('#verTag'); if (!tag) return;
  const read = () => fetch('version.json', { cache: 'no-store' }).then(r => r.json()).then(j => j.version).catch(() => null);
  const mine = await read(); if (!mine) return;
  tag.textContent = 'v' + mine; tag.title = 'RIDEFRAME Version ' + mine;
  tag.onclick = () => toast('RIDEFRAME Version ' + mine, 3000);
  setInterval(async () => {
    const now = await read();
    if (now && now !== mine && !document.querySelector('.ride')) {
      tag.textContent = 'Update ' + now + ' · reload'; tag.classList.add('new'); tag.title = 'New version on the server, click to load';
      tag.onclick = () => location.reload();
    }
  }, 10 * 60e3);
}

async function reload() {
  state.routes = (await db.all('routes')).sort((a, b) => b.createdAt - a.createdAt);
  state.rides = (await db.all('rides')).filter(r => !r.source).sort((a, b) => b.date - a.date); // activities from Strava, files or by hand live in the phone feed (aktivitaeten.html), not in the ride history
}

/* ---- Strava without a click (owner 23.11.): this browser's own import (js/actimport.js autoImport, at most every 5 min) and what
   the server imported in the background for the account (tools/strava-auto.mjs, arrives with pullRides); one quiet line, no dialog ---- */
let stvNews = null, stvBusy = false;
function newsHTML() { if (!stvNews) return ''; const l = stvNews.names.slice(0, 3).map(esc).join(', ') + (stvNews.names.length > 3 ? ' …' : '');
  return `<p class="hint stvnew" id="stvNew" role="status">${stvNews.n} new ${stvNews.n === 1 ? 'activity' : 'activities'} from Strava${l ? ': ' + l : ''} · <a href="aktivitaeten.html">Activities ›</a></p>`; }
async function stravaAuto() {
  if (stvBusy || state.view === 'ride' || document.querySelector('.ride')) return; stvBusy = true; // never during a ride
  try {
    const before = new Set((await db.all('rides').catch(() => [])).map(r => r.id)), a = account() ? await import('./account.js') : null;
    if (a) await a.pullRides().catch(() => 0);
    await (await import('./actimport.js')).autoImport(state.settings);
    const fresh = (await db.all('rides').catch(() => [])).filter(r => !before.has(r.id) && r.source === 'strava').sort((x, y) => y.date - x.date);
    if (!fresh.length) return;
    a?.syncPoints().catch(() => {}); // outdoor rides among them earn Wizard points
    stvNews = { n: fresh.length + (stvNews && Date.now() - stvNews.at < 36e5 ? stvNews.n : 0), names: [...fresh.map(r => r.workout || 'Activity'), ...(stvNews?.names || [])], at: Date.now() };
    await reload(); const t = `${fresh.length} new ${fresh.length === 1 ? 'activity' : 'activities'} from Strava`;
    if (state.view === 'history') history(); else toast(t, 4000);
  } catch {} finally { stvBusy = false; }
}

/** rides were deleted or changed elsewhere (profile, end screen): reload and redraw the history tab */
export async function ridesChanged() { await reload(); if (state.view === 'history') history(); }

let numSeen = null; const seeNumbers = () => { numSeen = structuredClone(Object.fromEntries(Object.values(GROUPS).flat().map(k => [k, state.settings[k]]))); }; // the numbers as this page last knew them
/** numbers changed on the phone (or in another tab) come in here: after boot and when this window is looked at again, not in a ride */
async function freshNumbers() { if (!account() || document.querySelector('.ride')) return; const st = await syncNumbers().catch(() => null); if (st && mergeNumbers(state.settings, st)) { seeNumbers(); setFtp(state.settings.ftp); if (state.view === 'settings' || state.view === 'training') go(state.view); } }
export async function saveSettings() { if (numSeen) stampNumbers(state.settings, numSeen); mergeNumbers(state.settings, await db.kvGet('settings').catch(() => null)); seeNumbers(); await db.kvSet('settings', state.settings); settingsChanged(state.settings); }
function updateAccPill() { const a = account(), p = $('#accPill'); p.classList.toggle('on', !!a); p.querySelector('.t').textContent = a ? a.name : 'Sign in'; }
/** green dot for my friends while RIDEFRAME is open here (js/live.js); an invite in the answer redraws the friends strip at once */
function startOnline() { if (!account()) return; import('./live.js').then(l => l.startOnline({ show: () => state.settings.liveShow !== false, onBeat: j => { if (j.invites?.length && $('#live')?.isConnected) liveDraw?.(); } })).catch(() => {}); }
function applyAccent() {
  document.documentElement.style.setProperty('--accent', ACCENTS[state.settings.accent] || ACCENTS.orange);
}

export function allRoutes() { return [...state.routes, ...Object.keys(BUILTIN).filter(id => id !== 'insel_frei' && (id !== 'demo' || new URLSearchParams(location.search).has('demo'))).map(getBuiltin)]; } /* Passo Demo hidden from the list (Freddy 12.11.); it stays as an internal fallback (routeById, ?view=ride default, ?demo shows it) */
const routeName = id => id === 'pure' ? 'Indoor' : id === 'outdoor' ? 'Outdoors' : routeById(id)?.name;
/** where a workout without a chosen route runs: the flat Coast Road, else the flattest route there is (never the hidden Passo Demo: 10 % climbs) */
export const workoutRoute = () => routeById('kueste60') ? 'kueste60' : allRoutes().filter(r => r.track?.length > 5000).sort((a, b) => a.track.gain / a.track.length - b.track.gain / b.track.length)[0]?.id || 'demo';
export function routeById(id) { return BUILTIN[id] ? getBuiltin(id) : state.routes.find(r => r.id === id); }
export function ridesFor(id) { return state.rides.filter(r => r.routeId === id); }
export function bestRide(id) { return ridesFor(id).filter(r => r.complete).sort((a, b) => a.duration - b.duration)[0]; }

export function toast(msg, ms = 2600) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

window.addEventListener('rf-points', async e => { toast((await import('./wizpoints.js')).creditText(e.detail), 5000); const b = $('#shopBalLib'); if (b) b.textContent = await (await import('./shop-ui.js')).shopLabel(); }); // recorded rides just paid (js/account.js syncStory)

// ---------------- router ----------------
/** a workout's Start (Training, start page): on the workout route, or without a route on the Indoor page (settings.noRoute, the switch in Training) */
async function startWorkout(id) {
  state.settings.workout = id; await saveSettings();
  if (state.settings.noRoute) location.href = 'pure.html?free&workout=' + encodeURIComponent(id); else startRide(workoutRoute());
}
export function go(view, arg) {
  state.view = view;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === view || (view === 'detail' && t.dataset.view === 'library') || (view === 'rideview' && t.dataset.view === 'history')));
  main.scrollTop = 0;
  ({ library, detail, history, rideview, settings, training: () => trainingView(main, { state, saveSettings, startRide, startWorkout, routeById, workoutRoute }) })[view](arg);
}

// ---------------- library ----------------
/** own workouts in the routes feed (Freddy 16.11.): start right here, build and edit in the Training tab */
function myWorkoutsRow() {
  const my = allWorkouts().filter(w => w.mine);
  if (!my.length) return ''; // building one has its home on the Workouts page
  return `<div class="mywk"><div class="mywkhead"><h2 class="section">My workouts</h2><button class="btn ghost small" data-wtab="1">Edit</button></div>
    <div class="wgrid">${my.map(w => `<div class="panel wcard"><div class="label">${Math.round(workoutDuration(w) / 60)} min</div><h3>${esc(w.name)}</h3>${workoutSVG(w)}<button class="btn small" data-wgo="${w.id}">Start ▸</button></div>`).join('')}</div></div>`;
}
function library() {
  const routes = allRoutes();
  main.innerHTML = `
  <section class="view">
    <div id="live" class="live" aria-live="polite"></div>
    <div class="freeride"><span><b class="display">Ride without a route</b><small>Just your trainer and big numbers</small></span><span class="frbtns"><a class="btn" id="freeRide" href="pure.html?free">Ride free ▸</a><a class="btn ghost" id="freeWork" href="pure.html?free&pick">Ride a workout ▸</a></span></div>
    <div id="islandHero"></div>
    <div class="view-head">
      <div>
        <h1 class="display">Routes</h1>
        <div class="meta">${routes.length} ${routes.length === 1 ? 'route' : 'routes'} · ${fmtKm(routes.reduce((s, r) => s + r.track.length, 0))} km · ${fmtNum(routes.reduce((s, r) => s + r.track.gain, 0))} m climbing</div>
      </div>
      <div class="libside"><div id="rmMiniBox"></div>
      <div class="libacts"><button class="btn ghost" id="wishBtnLib" hidden>Wish list</button><button class="btn ghost" id="lookBtnLib">My rider</button><button class="btn ghost" id="groupBtnLib">Ride together</button><button class="btn ghost" id="shopBtnLib" title="Spend your Wizard points on looks for your rider">Shop <span class="shopbtnbal" id="shopBalLib">🧙</span></button></div></div>
    </div>
    <div id="board" hidden></div>
    ${myWorkoutsRow()}
    <div class="grid">
      ${routes.map(card).join('')}
      <button class="add-card" id="addCard">
        <div class="plus">+</div>
        <div><h3 class="display">Drop a GoPro<br>video here</h3>
        <p>MP4 with GPS, several chapters at once, or a GPX file</p></div>
      </button>
    </div>
  </section>`;
  $('#addCard').onclick = () => $('#fileInput').click();
  miniRemote($('#rmMiniBox')); // phone remote: the QR code is simply there (js/remotepad.js)
  $('#groupBtnLib').onclick = () => groupModal({ startRide });
  $('#lookBtnLib').onclick = () => import('./avatar-ui.js').then(x => x.avatarModal());
  const shopBal = () => import('./shop-ui.js').then(x => x.shopLabel()).then(t => { const e = $('#shopBalLib'); if (e) e.textContent = t; }).catch(() => {});
  $('#shopBtnLib').onclick = () => import('./shop-ui.js').then(x => x.shopModal({ onClose: shopBal })); shopBal(); // Wizard points shop (owner 19.11.)
  accountsAvailable().then(ok => { const b = $('#wishBtnLib'); if (!ok || !b) return; b.hidden = false; b.onclick = () => import('./wishes.js').then(x => x.wishModal(state)); }); /* wish list: only where RIDEFRAME is hosted with accounts */
  main.querySelectorAll('.card').forEach(c => c.addEventListener('click', () => go('detail', c.dataset.id)));
  main.querySelectorAll('[data-wgo]').forEach(b => b.onclick = () => startWorkout(b.dataset.wgo));
  main.querySelectorAll('[data-wtab]').forEach(b => b.onclick = () => go('training'));
  showBoard();
  showLive();
  showIsland();
}

/* the open-world island big on the start page (Freddy 20.11.): who is where, click to join, click a place to start there */
async function showIsland() {
  const el = $('#islandHero'); if (!el || new URLSearchParams(location.search).has('noinsel') || !routeById('insel_runde')) return;
  const [{ islandHero }, live, prof] = await Promise.all([import('./islandhero.js'), import('./live.js'), import('./profiles.js').catch(() => null)]);
  islandHero(el, { routeById, startRide, startOpenWorld, liveJoin, signedIn: () => !!account(),
    friendsNow: async () => { const F = await live.friendsNow(); return F?.friends ? F.friends.filter(f => f.state === 'riding' && f.ride).map(live.asRider) : null; },
    face: r => live.avatar(r, prof?.faceImg), fillFaces: el => prof?.fillFaces(el) });
}

/* "Riding now" (owner 17.11.: "he is online, I can just join") and the friends with a green dot ("like on the PlayStation"):
   every account of this host, riding ones as cards with Join, the others as slim chips, invites on top (js/live.js, tools/live-api.mjs) */
let liveRiders = [], liveFriends = [], liveDraw = null;
const FR_CHIPS = 8;
async function showLive() {
  if (!account()) return;
  const el = $('#live'), hint = $('#liveHint'), host = el || hint; if (!host) return;
  const [live, prof] = await Promise.all([import('./live.js'), el ? import('./profiles.js').catch(() => null) : null]);
  const face = prof?.faceImg;
  const draw = liveDraw = async () => {
    const F = await live.friendsNow(); if (!F) return;
    liveFriends = F.friends; const rs = liveRiders = F.friends.filter(f => f.state === 'riding' && f.ride).map(live.asRider);
    if (el?.isConnected) {
      const rest = F.friends.filter(f => f.state !== 'riding'), chips = rest.slice(0, FR_CHIPS), more = rest.length - chips.length;
      live.reveal(el, F.friends.length || F.invites.length ? `${F.invites.map(v => live.inviteCard(v, false)).join('')}${live.headHTML(F.friends, '<button type="button" class="frall" id="frAll">All friends</button>')}
        ${live.ridersGrid(rs, { face, have: r => !!routeById(r.routeId) })}
        ${chips.length ? `<div class="frline">${chips.map(f => live.friendChip(f, face)).join('')}${more > 0 ? `<button type="button" class="frchip frmore" id="frMore">+${more} more</button>` : ''}</div>` : ''}` : '');
      if (prof) prof.fillFaces(el); wireLive(el, F, live, face, prof);
    }
    if (hint?.isConnected) { const here = rs.filter(r => r.routeId === hint.dataset.route);
      hint.innerHTML = here.slice(0, 3).map(r => `<div class="livehint" data-sid="${esc(r.id)}"><i class="lvdot" aria-hidden="true"></i><span><b>${esc(r.name)}</b> is riding this now · ${live.progress(r)}</span><button class="btn small lvjoin" type="button">Join</button></div>`).join('');
      hint.hidden = !here.length; wireLive(hint, F, live); }
  };
  live.every15(host, draw);
}
function wireLive(root, F, live, face, prof) {
  root.querySelectorAll('.lvjoin').forEach(b => b.onclick = e => { e.stopPropagation(); const r = liveRiders.find(x => x.id === b.closest('[data-sid]')?.dataset.sid); if (r) liveJoin(r); });
  root.querySelectorAll('[data-inv]').forEach(c => { const v = F?.invites.find(x => x.id === c.dataset.inv); if (!v) return;
    c.querySelector('.lvijoin').onclick = () => { live.dismissInvite(v.id); c.remove(); groupModal({ code: v.code, startRide }); };
    c.querySelector('.lvix').onclick = () => { live.dismissInvite(v.id); c.remove(); }; });
  const all = () => friendsModal(live, face, prof);
  root.querySelector('#frAll')?.addEventListener('click', all); root.querySelector('#frMore')?.addEventListener('click', all);
  root.querySelectorAll('.frchip[data-key]').forEach(b => b.onclick = all);
}
/** every friend on this host: riding (Join), online, offline with "last seen" */
function friendsModal(live, face, prof) {
  const m = document.createElement('div'); m.className = 'modal'; m.id = 'frModal';
  const draw = () => { m.innerHTML = `<div class="box frbox"><div class="label">${live.onlineCount(liveFriends)} online</div><h2 class="display">Friends</h2>
    <div class="frlist">${liveFriends.map(f => live.friendRow(f, face, f.state === 'riding' && f.ride ? `<span data-sid="${esc(f.ride.id)}"><button class="btn small lvjoin" type="button">Join</button></span>` : '')).join('') || '<p class="hint">No other accounts on this RIDEFRAME yet.</p>'}</div>
    <div class="actions"><button class="btn" id="frOk">Close</button></div></div>`;
    prof?.fillFaces(m); m.querySelector('#frOk').onclick = () => m.remove();
    m.querySelectorAll('.lvjoin').forEach(b => b.onclick = () => { const r = liveRiders.find(x => x.id === b.closest('[data-sid]')?.dataset.sid); m.remove(); if (r) liveJoin(r); }); };
  m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  document.body.append(m); draw();
}
/** Join: a group is open (and he lets friends in) = straight into the group with its code, else ask him and wait (max. 45 s) */
async function liveJoin(r) {
  if (r.code) return groupModal({ code: r.code, startRide });
  const live = await import('./live.js'), ac = new AbortController();
  const m = document.createElement('div'); m.className = 'modal'; m.id = 'liveAsk';
  m.innerHTML = `<div class="box lvask"><div class="label"><i class="lvdot" aria-hidden="true"></i>Riding now · ${esc(r.routeName)}</div><h2 class="display">Asking ${esc(r.name)}<br>to let you in …</h2>
    <p>${r.ask ? `${esc(r.name)} gets a short question in the ride and taps Accept.` : `${esc(r.name)}'s ride opens a group for you. You start right next to ${esc(r.name)}.`} This takes a few seconds.</p>
    <div class="lvwait"><i></i></div><div class="actions"><button class="btn ghost" id="laCancel">Cancel</button></div></div>`;
  document.body.append(m);
  m.querySelector('#laCancel').onclick = () => { ac.abort(); m.remove(); };
  const res = await live.askToJoin(r, { signal: ac.signal });
  if (!m.isConnected || res.state === 'cancelled') return;
  if (res.state === 'ready' && res.code) { m.remove(); return groupModal({ code: res.code, startRide }); }
  const [h, p] = live.askResult(res);
  m.querySelector('.box').innerHTML = `<div class="label">Riding now</div><h2 class="display" id="laMsg">${h}</h2><p>${p}</p><div class="actions"><button class="btn" id="laOk">OK</button></div>`;
  m.querySelector('#laOk').onclick = () => m.remove();
}
async function liveJoinById(id) {
  if (!account()) return toast('Sign in to join your friend.', 4000);
  const live = await import('./live.js'), F = await live.friendsNow(), r = F?.friends.filter(f => f.ride?.id === id).map(live.asRider)[0];
  if (r) liveJoin(r); else toast('Your friend is not riding any more.', 4000);
}

/* friends leaderboard: every account on this host, this week (Monday to Sunday) */
const BOARD_SORT = { km: ['km', 'km'], hm: ['Climb', 'Climbing'], pts: ['Points', 'Wizard points'] };
async function showBoard() {
  if (!account()) return;
  const { loadBoard } = await import('./account.js'), { faceImg, fillFaces, profileModal } = await import('./profiles.js'), b = await loadBoard(), el = $('#board');
  if (!b?.rows?.length || !el || !el.isConnected) return;
  const tot = r => +r.wp || 0; // this week's Wizard points (one number per rider)
  const draw = () => {
    const k = state.settings.boardSort || 'km', val = r => k === 'km' ? r.km : k === 'hm' ? r.hm : tot(r);
    const rows = [...b.rows].sort((x, y) => val(y) - val(x) || y.km - x.km);
    el.innerHTML = `<div class="board">
      <div class="board-head"><div class="label">Leaderboard this week <button class="betinfo" id="betInfoBtn" title="How do Wizard points work?">?</button></div>
        <div class="board-tabs">${Object.entries(BOARD_SORT).map(([id, [t]]) => `<button class="${id === k ? 'on' : ''}" data-k="${id}">${t}</button>`).join('')}</div></div>
      <table><tbody>${rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}" data-key="${esc(r.key || '')}" title="View profile" tabindex="0"><td class="rank">${i + 1}</td><td class="nm"><span class="who">${faceImg(r.look)}${esc(r.name)}</span></td>
        <td>${fmtNum(r.km, 1)} km</td><td>${fmtNum(r.hm)} m</td><td class="dim">${r.days} ${r.days === 1 ? 'day' : 'days'}</td>
        <td class="pts">${r.wp != null ? `<span class="wpn" title="Wizard points this week">🧙 ${fmtNum(r.wp)}</span>` : '<span class="dim">–</span>'}</td></tr>`).join('')}</tbody></table></div>`;
    el.querySelector('#betInfoBtn')?.addEventListener('click', () => import('./story.js').then(m => m.betInfo()));
    el.querySelectorAll('.board-tabs button').forEach(x => x.onclick = () => { state.settings.boardSort = x.dataset.k; saveSettings(); draw(); });
    el.querySelectorAll('tr[data-key]').forEach(tr => tr.onclick = () => tr.dataset.key && profileModal(tr.dataset.key, routeName));
    fillFaces(el);
  };
  el.hidden = false; draw();
}

function card(r) {
  const best = bestRide(r.id);
  const t = r.track;
  return `<div class="card" data-id="${r.id}" tabindex="0" role="button">
    <div class="thumb" style="background-image:url('${r.thumb || ''}')">
      ${best ? `<span class="badge">PB ${fmtTime(best.duration)}</span>` : ''}
      <span class="go"><svg width="18" height="18" viewBox="0 0 24 24"><path d="M7 4l12 8-12 8z" fill="currentColor"/></svg></span>
      ${profileSVG(t)}
    </div>
    <div class="body">
      <h3>${esc(r.name)}</h3>
      <div class="place">${esc(r.place || '')}</div>
      <div class="stats">
        <div class="stat"><div class="label">Distance</div><div class="v">${fmtKm(t.length)}<small>km</small></div></div>
        <div class="stat"><div class="label">Climb</div><div class="v">${fmtNum(t.gain)}<small>m</small></div></div>
        <div class="stat"><div class="label">Max</div><div class="v">${fmtNum(t.maxGrade, 1)}<small>%</small></div></div>
        <div class="stat"><div class="label">Rides</div><div class="v">${ridesFor(r.id).length}</div></div>
      </div>
    </div>
  </div>`;
}

// ---------------- detail ----------------
function detail(id) {
  const r = routeById(id); if (!r) return go('library');
  const t = r.track;
  const rides = ridesFor(id);
  const ranked = rides.filter(x => x.complete).sort((a, b) => a.duration - b.duration);
  const best = ranked[0];
  main.innerHTML = `
  <section class="view">
    <button class="back" id="back">← All routes</button>
    <div class="detail">
      <div>
        <div class="hero" style="background-image:url('${r.thumb || ''}')"></div>
        <div class="profile-wrap">
          <div class="label" style="margin-bottom:14px">Elevation profile · ${t.eleSource === 'dem' ? 'terrain model' : 'GPS altitude'}</div>
          <canvas id="detailProfile"></canvas>
        </div>
      </div>
      <div>
        <div class="label">${esc(r.place || 'Route')}</div>
        <h1 class="display" style="margin-top:14px">${esc(r.name)}</h1>
        <div class="bigstats">
          <div><div class="label">Distance</div><div class="v">${fmtKm(t.length)}<small>km</small></div></div>
          <div><div class="label">Climb</div><div class="v">${fmtNum(t.gain)}<small>m</small></div></div>
          <div><div class="label">Max grade</div><div class="v">${fmtNum(t.maxGrade, 1)}<small>%</small></div></div>
          <div><div class="label">Best time</div><div class="v ${best ? 'accent' : ''}">${best ? fmtTime(best.duration) : '–'}</div></div>
          <div><div class="label">${r.source === 'demo' ? 'Approx. time' : 'Video'}</div><div class="v">${fmtTime(t.duration)}</div></div>
          <div><div class="label">Rides</div><div class="v">${rides.length}</div></div>
        </div>
        <div id="liveHint" class="livehints" data-route="${esc(id)}" hidden></div>
        <div class="row-actions">
          <button class="btn" id="rideBtn">Ride ▸</button>
          <button class="btn ghost" id="groupBtn">Ride together</button>
          ${t.world ? '<a class="btn ghost" href="preview.html?route=' + id + '" style="text-decoration:none">Preview ▸</a>' : ''}
          <div class="field" style="border:0;padding:0;gap:10px">
            <span class="label">Opponent</span>
            <select id="ghostSel" style="width:auto">
              <option value="best">Best time</option><option value="last">Last ride</option><option value="none">None</option>
              ${sharedFor(id).map(x => `<option value="s:${x.id}">${esc(x.rider)} · ${fmtTime(x.duration)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="panel workout-pick" style="margin-top:22px">
          <div class="field" style="border:0;padding:0;gap:10px;flex-wrap:wrap;justify-content:flex-start">
            <span class="label" style="min-width:130px">Workout</span>
            <span class="mwpick"><select id="workSel" style="width:auto">${workoutOptions(id)}</select><button type="button" class="btn ghost small" id="wCustom" title="Adjust the chosen workout for this route and save it under your name">Customise</button></span>
            <label style="display:flex;gap:8px;align-items:center;margin-left:auto" title="The trainer holds the target watts itself, however steep the route is"><input type="checkbox" class="toggle" id="ergChk" ${state.settings.erg !== false ? 'checked' : ''}> ERG (trainer holds the watts)</label>
          </div>
          <div id="workInfo"></div><div class="mwfitinfo" id="mwFitInfo"></div>
          <div class="field" style="border:0;padding:10px 0 0;gap:10px;flex-wrap:wrap;justify-content:flex-start" title="At the finish you start again from the start until all laps are done (not in group rides)">
            <span class="label" style="min-width:130px">Laps</span>
            <select id="lapSel" style="width:auto">${[1, 2, 3, 4, 5, 10].map(n => `<option value="${n}">${n === 1 ? '1 lap' : n + ' laps'} · ${fmtKm(t.length * n)} km</option>`).join('')}</select>
          </div>
          <details class="moreopt" id="moreOpt"><summary>More options</summary>
          <div class="field" id="chRow" style="border:0;padding:10px 0 0;gap:10px;flex-wrap:wrap;justify-content:flex-start" title="Along the way a knight, a granny, a gull, a sea eagle or a kid challenges you to short races. To accept, just attack (or press K). Never during a workout.">
            <span class="label" style="min-width:130px">Challenges</span>
            <select id="chSel" style="width:auto">${[0, 2, 3, 4, 6, 8].map(n => `<option value="${n}">${n ? n + ' per ride' : 'off'}</option>`).join('')}</select>
          </div>
          <div class="field" style="border:0;padding:10px 0 0;gap:10px;flex-wrap:wrap;justify-content:flex-start" title="The sun sets during the ride: on the horizon at halfway, dusk at the end">
            <span class="label" style="min-width:130px">Light</span>
            <select id="lightSel" style="width:auto"><option value="sunset">Sunset during the ride</option><option value="fest">Evening sun (stays)</option><option value="overcast">Overcast, low grey light</option></select>
          </div>
</details>
        </div>
        ${t.intervals?.length ? intervalPlan(t) : ''}
        ${segmentTable(t, ridesFor(r.id))}
        <h2 class="section" style="margin-top:44px">Your times</h2>
        ${ranked.length ? `<table class="table">
          <tr><th class="label">#</th><th class="label">Date</th><th class="label">Time</th><th class="label">Avg W</th><th class="label">Avg km/h</th><th class="label"></th></tr>
          ${ranked.slice(0, 8).map((x, i) => `<tr class="${i === 0 ? 'pb' : ''}"><td class="rank">${i + 1}</td><td>${new Date(x.date).toLocaleDateString('en-GB')}</td><td>${fmtTime(x.duration)}</td><td>${x.avgPower > 0 ? x.avgPower + ' W' : '–'}</td><td>${fmtNum(x.distance / x.duration * 3.6, 1)}</td><td><button class="btn ghost small share" data-id="${x.id}" title="Send as a file to friends so they can race against you">Share</button></td></tr>`).join('')}
        </table>` : '<div class="empty">No complete ride yet. Your first time will be your best time.</div>'}
        <div class="row-actions" style="margin-top:32px">
          ${r.source !== 'demo' ? `<button class="btn ghost small" id="renameBtn">Rename</button>
          ${r.track.eleSource !== 'dem' ? '<button class="btn ghost small" id="eleBtn">Improve elevation data</button>' : ''}
          <button class="btn danger small" id="delBtn">Delete</button>` : ''}
        </div>
      </div>
    </div>
  </section>`;
  $('#back').onclick = () => go('library');
  $('#ghostSel').value = state.settings.ghost; if (!$('#ghostSel').value) $('#ghostSel').value = 'best';
  $('#groupBtn').onclick = () => groupModal({ routeId: id, startRide });
  const showWork = () => { setFtp(state.settings.ftp || 200); const w = workoutById(state.settings.workout); $('#workInfo').innerHTML = w ? `<p style="margin:6px 0">${esc(w.what)} Target watts from your FTP (${state.settings.ftp || 200} W).</p>${workoutSVG(w)}` : ''; $('#rideBtn').textContent = w ? 'Start workout ▸' : 'Ride ▸'; $('#chRow').hidden = !!w; };
  $('#workSel').value = workoutById(state.settings.workout) ? state.settings.workout : ''; showWork();
  $('#workSel').onchange = e => { state.settings.workout = e.target.value; saveSettings(); showWork(); };
  wireRoutePick(main, { route: r, state, saveSettings, rerender: () => detail(id), routes: allRoutes, openRoute: rid => go('detail', rid) });
  $('#ergChk').onchange = e => { state.settings.erg = e.target.checked; saveSettings(); };
  $('#chSel').value = String(state.settings.challenges ?? 4);
  $('#lapSel').value = String(state.settings.laps || 1);
  $('#lapSel').onchange = e => { state.settings.laps = +e.target.value; saveSettings(); };
  $('#lightSel').value = ['fest', 'overcast'].includes(state.settings.light) ? state.settings.light : 'sunset';
  $('#lightSel').onchange = e => { state.settings.light = e.target.value; saveSettings(); };
  $('#chSel').onchange = e => { state.settings.challenges = +e.target.value; saveSettings(); };
  wireDashboard(main, { state, saveSettings, toast, rerender: history,
    openTests: () => { go('training'); main.querySelector('[data-wid=easy]')?.scrollIntoView({ block: 'center' }); },
    deleteRides: async list => { const { deleteRideRemote } = await import('./account.js'); let n = 0;
      for (const x of list) { try { await deleteRideRemote(x.id); await db.del('rides', x.id); db.kvDel('photo:' + x.id).catch(() => {}); n++; } catch (e) { toast('Server: ' + e.message); break; } }
      await reload(); toast(`${n} ${n === 1 ? 'ride' : 'rides'} deleted`); } });
  main.querySelectorAll('.share').forEach(b => b.onclick = () => shareRide(rides.find(r => r.id === b.dataset.id)));
  $('#ghostSel').onchange = e => { state.settings.ghost = e.target.value; saveSettings(); };
  $('#rideBtn').onclick = () => startRide(id);
  showLive();
  const prof = $('#detailProfile');
  requestAnimationFrame(() => drawDetailProfile(prof, t));
  if ($('#renameBtn')) $('#renameBtn').onclick = async () => {
    const name = prompt('Route name', r.name); if (!name) return;
    r.name = name; await db.put('routes', r); detail(id);
  };
  if ($('#delBtn')) $('#delBtn').onclick = async () => {
    if (!confirm(`Delete “${r.name}” with its video and all rides?`)) return;
    await db.deleteRoute(id); await reload(); go('library');
  };
  if ($('#eleBtn')) $('#eleBtn').onclick = async () => {
    try { r.track = await improveElevation(r.track); await db.put('routes', r); toast('Elevation taken from the terrain model'); detail(id); }
    catch (e) { toast('Did not work: ' + e.message); }
  };
}

// ---------------- history & records ----------------
function history() {
  const rides = state.rides;
  const totalKm = rides.reduce((s, r) => s + r.distance, 0);
  const best20 = Math.max(0, ...rides.map(r => r.best20 || 0));
  const best20Ride = best20 ? rides.find(r => r.best20 === best20) : null;
  const mostGain = rides.slice().sort((a, b) => b.gain - a.gain)[0];
  const longest = rides.slice().sort((a, b) => b.distance - a.distance)[0];
  main.innerHTML = `
  <section class="view">
    <div class="view-head"><div><h1 class="display">Rides &amp; records</h1>${newsHTML()}</div></div>
    ${rides[0] ? `<h2 class="section">Last ride</h2>${lastRideHTML(rides, rideCtx())}` : ''}
    <h2 class="section">All rides</h2>
    ${rides.length ? `<table class="table">
      <tr><th class="label">Date</th><th class="label">Route</th><th class="label">Time</th><th class="label">Distance</th><th class="label">Climb</th><th class="label">Avg W</th><th class="label">Avg km/h</th><th class="label"></th><th class="label"></th></tr>
      ${rides.map(x => { const pb = x.routeId !== 'pure' && x.routeId !== 'outdoor' && bestRide(x.routeId)?.id === x.id; return `<tr class="rrow${pb ? ' pb' : ''}" data-ride="${x.id}" tabindex="0"><td>${new Date(x.date).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${esc(rideName(x))}</td><td>${fmtTime(x.duration)}</td><td>${fmtKm(x.distance)} km</td><td>${fmtNum(x.gain)} m</td><td>${x.avgPower > 0 ? x.avgPower + ' W' : '–'}</td><td>${fmtNum(x.distance / x.duration * 3.6, 1)}</td><td>${pb ? 'BEST TIME' : x.complete ? '' : '<span style="color:var(--muted)">stopped</span>'}</td><td class="rgo">›</td></tr>`; }).join('')}
    </table>` : '<div class="empty">No rides yet. Pick a route and start riding.</div>'}
    <h2 class="section">Fitness</h2>
    ${dashboardHTML(rides, state.settings)}
    <h2 class="section">Records</h2>
    <div class="records">
      <div class="record"><div class="label">Best 20 minutes</div><div class="v">${best20 || '–'}<small>W</small></div><div class="s">${best20Ride ? esc(routeName(best20Ride.routeId) || '') + ' · ' + new Date(best20Ride.date).toLocaleDateString('en-GB') : 'Ride at least 20 minutes'}</div></div>
      <div class="record"><div class="label">Total</div><div class="v">${fmtKm(totalKm)}<small>km</small></div><div class="s">${rides.length} ${rides.length === 1 ? 'ride' : 'rides'} · ${(t => t >= 3600 ? `${Math.floor(t / 3600)} h ${Math.round(t % 3600 / 60)} min` : `${Math.round(t / 60)} min`)(rides.reduce((s, r) => s + r.duration, 0))}</div></div>
      <div class="record"><div class="label">Most climbing</div><div class="v">${mostGain ? fmtNum(mostGain.gain) : '–'}<small>m</small></div><div class="s">${mostGain ? esc(routeName(mostGain.routeId) || '') : ''}</div></div>
      <div class="record"><div class="label">Longest ride</div><div class="v">${longest ? fmtKm(longest.distance) : '–'}<small>km</small></div><div class="s">${longest ? fmtTime(longest.duration) : ''}</div></div>
    </div>
    <h2 class="section">Intervals over time</h2>
    <div id="ivHist"></div>
    <h2 class="section">Heart rate vs power</h2>
    <div id="hrpHist"></div>
  </section>`;
  stravaAuto(); // opening Rides & records looks for new Strava activities too (at most every 5 min, quietly)
  import('./ivview.js').then(m => m.mountIvHistory(main.querySelector('#ivHist'), rides, { kg: state.settings.riderKg })).catch(() => {}); // ivview.js: the ridden watts per interval kind
  import('./hrpview.js').then(m => m.mountHrpHistory(main.querySelector('#hrpHist'), rides)).catch(e => console.warn('hrp', e)); // hrpview.js: heart rate vs power, recovery index over the rides of a workout
  wireDashboard(main, { state, saveSettings, toast, rerender: history,
    openTests: () => { go('training'); main.querySelector('[data-wid=easy]')?.scrollIntoView({ block: 'center' }); },
    deleteRides: async list => { const { deleteRideRemote } = await import('./account.js'); let n = 0;
      for (const x of list) { try { await deleteRideRemote(x.id); await db.del('rides', x.id); db.kvDel('photo:' + x.id).catch(() => {}); n++; } catch (e) { toast('Server: ' + e.message); break; } }
      await reload(); toast(`${n} ${n === 1 ? 'ride' : 'rides'} deleted`); } });
  wireRideLinks(main, id => go('rideview', id)); wireRideActions(rides);
}

const rideCtx = () => ({ name: rideName, settings: state.settings, best: x => x.routeId !== 'pure' && x.routeId !== 'outdoor' && bestRide(x.routeId)?.id === x.id });
const rideName = x => { const r = routeName(x.routeId), wt = watchTitle(x); if (wt) return wt; return (x.routeId === 'pure' || x.routeId === 'outdoor' || !r) && x.workout ? x.workout : r ? r + (x.workout ? ' · ' + x.workout : '') : x.routeId === 'run' ? 'Run' : 'Deleted route'; };
/** what you can do with a ride: Strava, share, image, delete (buttons with .strava / .share / .rimg / .rdel and data-id) */
function wireRideActions(rides) {
  main.querySelectorAll('.share').forEach(b => b.onclick = () => shareRide(rides.find(r => r.id === b.dataset.id)));
  main.querySelectorAll('.rdel').forEach(b => b.onclick = async () => { const x = rides.find(r => r.id === b.dataset.id); if (!x) return;
    if (!confirm(`Delete the ride from ${new Date(x.date).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })} (${fmtKm(x.distance)} km) for good?`)) return;
    try { const { deleteRideRemote } = await import('./account.js'); await deleteRideRemote(x.id); } catch (e) { toast('Server: ' + e.message); return; }
    await db.del('rides', x.id); db.kvDel('photo:' + x.id).catch(() => {}); await reload(); go('history'); toast('Ride deleted'); });
  main.querySelectorAll('.rimg').forEach(b => b.onclick = async () => { // share image later, also for older rides (then without photo: sky + route name)
    const x = rides.find(r => r.id === b.dataset.id), r = x && routeById(x.routeId); if (!r?.track) return toast('The route of this ride no longer exists.');
    const t = b.textContent; b.disabled = true; b.textContent = '…';
    try { const photo = await db.kvGet('photo:' + x.id).catch(() => null), { shareModal } = await import('./shareimg.js');
      await shareModal({ rec: x, route: r, track: r.track, photo: photo || null, pose: null, pb: x.routeId !== 'pure' && bestRide(x.routeId)?.id === x.id }); }
    catch (e) { toast('Image failed: ' + (e.message || e), 5000); }
    b.disabled = false; b.textContent = t; });
  main.querySelectorAll('.strava').forEach(b => b.onclick = () => { const x = rides.find(r => r.id === b.dataset.id); if (x?.samples?.length) { const r = routeById(x.routeId), t = r?.track; stravaButton(b, x, watchTitle(x) || routeName(x.routeId) || 'Ride', routeFns(t)); } else toast('This ride has no recorded data.'); });
}
/** one ride, everything about it (js/ridepage.js; opened from Rides & Records) */
function rideview(id) {
  const x = state.rides.find(r => r.id === id); if (!x) return go('history');
  main.innerHTML = ridePageHTML(x, rideCtx()); $('#rpBack').onclick = () => go('history');
  mountRidePage(main, x, state.rides, state.settings); wireRideActions(state.rides);
}

// ---- form controls: stepper (− value +) with optional "no answer", segmented switch ----
function stepper(id, value, { step = 1, min = 0, max = 9999, unit = '', optional = false } = {}) {
  const none = value == null || value === '';
  return `<div class="stepper-wrap"><div class="stepper ${none ? 'off' : ''}" data-step="${step}" data-min="${min}" data-max="${max}" id="${id}">
    <button type="button" class="sb" data-d="-1" aria-label="less">−</button>
    <span class="sv"><input type="text" inputmode="decimal" value="${none ? '' : String(value)}" placeholder="–">${unit ? `<small>${unit}</small>` : ''}</span>
    <button type="button" class="sb" data-d="1" aria-label="more">+</button></div>
    ${optional ? `<button type="button" class="nochip ${none ? 'on' : ''}" data-for="${id}">Not set</button>` : ''}</div>`;
}
function wireStepper(root, id, onChange, fallback) {
  const el = root.querySelector('#' + id), inp = el.querySelector('input'), chip = root.querySelector(`.nochip[data-for="${id}"]`);
  const st = +el.dataset.step, min = +el.dataset.min, max = +el.dataset.max;
  const read = () => { const v = parseFloat(inp.value.replace(',', '.')); return isFinite(v) ? Math.max(min, Math.min(max, v)) : null; };
  const set = v => { inp.value = v == null ? '' : String(Math.round(v * 10) / 10); el.classList.toggle('off', v == null); chip?.classList.toggle('on', v == null); onChange(v); };
  el.querySelectorAll('.sb').forEach(b => b.onclick = () => { const v = read() ?? fallback; set(Math.max(min, Math.min(max, Math.round((v + st * +b.dataset.d) * 10) / 10))); });
  inp.onchange = () => { const v = read(); if (v == null && !chip) return set(fallback); set(v); };
  if (chip) chip.onclick = () => set(chip.classList.contains('on') ? fallback : null);
}
function seg(id, value, opts) {
  return `<div class="seg" id="${id}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === value ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}
function wireSeg(root, id, onChange) {
  const el = root.querySelector('#' + id);
  el.querySelectorAll('button').forEach(b => b.onclick = () => { el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); onChange(b.dataset.v); });
}
const SHIFT_OPTS = [['real', 'On the bike'], ['virtual', 'Virtual']];
const UE_WEATHER_OPTS = [['auto', 'Auto'], ['clear', 'Clear'], ['fog', 'Fog'], ['rain', 'Rain'], ['storm', 'Thunderstorm'], ['clearing', 'Rainbow'], ['dramatic', 'Dramatic']];
const VIEW_OPTS = [['0', 'Rider'], ['1', 'Chase'], ['2', 'Look back']];

function shiftHint(m) {
  return m === 'virtual'
    ? 'The bike stays in one gear. You shift in the app and the KICKR changes the resistance.'
    : 'You shift on the bike as usual. The KICKR only sets the resistance of the gradient; you choose your own cadence.';
}

function profileModal() {
  const s = state.settings, tmp = { riderKg: s.riderKg, bikeKg: s.bikeKg, ftp: s.ftp, cadence: s.cadence, shiftMode: s.shiftMode };
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="box"><div class="label">Welcome</div><h2 class="display">Your profile</h2>
    <p>So that climbing speed and interval targets are right. Leave anything you do not know empty. You can change everything later in Settings.</p>
    <div class="form">
      <div class="field"><div>Body weight</div>${stepper('pKg', s.riderKg, { step: 0.5, min: 30, max: 200, unit: 'kg' })}</div>
      <div class="field"><div>Bike weight</div>${stepper('pBike', s.bikeKg, { step: 0.1, min: 4, max: 30, unit: 'kg' })}</div>
      <div class="field"><div>FTP<div class="hint">Threshold power. Without it there are no watt targets.</div></div>${stepper('pFtp', s.ftp, { step: 5, min: 80, max: 600, unit: 'W', optional: true })}</div>
      <div class="field"><div>Preferred cadence<div class="hint">For shifting tips.</div></div>${stepper('pCad', s.cadence, { step: 1, min: 50, max: 130, unit: 'rpm', optional: true })}</div>
      <div class="field"><div>Shifting</div>${seg('pShift', s.shiftMode, SHIFT_OPTS)}</div>
    </div>
    <div class="actions"><button class="btn" id="pOk">Save</button></div></div>`;
  document.body.append(m);
  wireStepper(m, 'pKg', v => tmp.riderKg = v, 75); wireStepper(m, 'pBike', v => tmp.bikeKg = v, 8.5);
  wireStepper(m, 'pFtp', v => tmp.ftp = v, 250); wireStepper(m, 'pCad', v => tmp.cadence = v, 90);
  wireSeg(m, 'pShift', v => tmp.shiftMode = v);
  m.querySelector('#pOk').onclick = () => { m.querySelectorAll('input').forEach(i => i.onchange?.()); Object.assign(s, tmp, { profileDone: true }); saveSettings(); m.remove(); go(state.view); };
}

function intervalPlan(t) {
  const s = state.settings, w = Math.min(...t.intervals.map(c => c.watt ?? 1)), lo = Math.round(s.ftp * w * .95), hi = Math.round(s.ftp * Math.max(...t.intervals.map(c => c.watt ?? 1)) * 1.05);
  const thr = w >= 1, mins = t.intervals.map(c => c.minutes), span = Math.min(...mins) === Math.max(...mins) ? `${mins[0]}` : `${Math.min(...mins)}–${Math.max(...mins)}`;
  const goal = s.ftp ? `Target: ${lo}–${hi} W (${thr ? '95–105 %' : `${Math.round(w * 95)}–${Math.round(Math.max(...t.intervals.map(c => c.watt ?? 1)) * 105)} %`} of your FTP of ${s.ftp} W).` : 'Enter your FTP in Settings and the app will show you watt targets.';
  return `<h2 class="section" style="margin-top:44px">Interval plan</h2>
  <p class="hint" style="margin:6px 0 14px">Each climb is built to take ${span} minutes ${thr ? 'at threshold' : 'in the sweet spot'}. ${goal} In between, ${thr ? 'descents and flat road' : 'short flat sections'} to recover.</p>
  <table class="table"><tr><th class="label">#</th><th class="label">Climb</th><th class="label">From km</th><th class="label">Length</th><th class="label">Avg</th><th class="label">Approx. time</th></tr>
  ${t.intervals.map((c, i) => `<tr><td class="rank">${i + 1}</td><td>${esc(c.name)}</td><td>${fmtKm(c.from)}</td><td>${fmtKm(c.to - c.from)} km</td><td>${fmtNum(c.grade, 1)} %</td><td>${c.minutes} min</td></tr>`).join('')}
  </table>`;
}

// ---------------- settings ----------------
let setRoot = null; // the settings rendered somewhere else than the page: the in-ride settings sheet (openRideSettings)
let setTab = 'general'; // General · Controller (owner 27.11. evening: the button layout in ONE place, its own tab, like in Minecraft)
const trState = () => { const t = state.trainer; return t.connected ? `✓ ${esc(trainerName(t.device?.name))} connected${t.mode === 'pm' ? ' · power meter only' : ''}` : 'Not connected · Chrome or Edge'; };
/** Settings outside the ride (in it: Pause → Devices): the connected trainer's Rename and the known trainers, under the trainer's row */
function trNames() {
  const el = $('#trNames'); if (!el) return; const t = state.trainer, bt = t.connected && !t.pmOnly ? t.device?.name || '' : '', nm = trainerName(bt);
  const me = bt ? `<div class="tnrow"><div><b>${esc(nm)}</b>${nm !== bt ? `<small>${esc(bt)}</small>` : ''}</div>${renameBtn(bt)}${renameForm(bt)}</div>` : '', known = knownRows(bt);
  el.innerHTML = me + (known ? `<div class="tnh">Known trainers</div><div class="tnlist">${known}</div>` : '');
  wireNames(el, () => { trNames(); const e = $('#trState'); if (e) e.textContent = trState(); updateTrainerPill(); });
}
/** Freddy 20.11. ("alles, was ich im Hauptmenü machen kann, auch während ich spiele"): the whole Settings page as a sheet over
 *  the ride, the same panels and switches, in the frame of the ride's windows ("‹ Back" top left, the title once, "Ride on ▸"
 *  bottom right). onClose(how): the ride takes the changes (view, FOV, bars, display, trainer); how = 'ride' rides on at once.
 *  tab: 'ctrl' opens the Controller tab (Devices → Button layout). */
export function openRideSettings(onClose, tab = 'general') {
  if (document.querySelector('.rideset')) return;
  if (state.view === 'settings') main.innerHTML = ''; // the ids must be unique: the page behind would answer first
  setTab = tab;
  const m = document.createElement('div'); m.className = 'modal rideset';
  m.innerHTML = `<div class="box rsetbox"><div class="rsethead"><button class="btn ghost rmback" id="rsetBack" type="button">‹ Back</button><h2 class="display">Settings</h2></div><div class="rsetbody view"></div>
    <div class="rsetfoot"><button class="btn rsgo" id="rsetGo" type="button">Ride on ▸</button></div></div>`;
  document.body.append(m); setRoot = m.querySelector('.rsetbody'); settings();
  const close = how => { setRoot = null; m.remove(); document.removeEventListener('keydown', esc_, true); if (state.view === 'settings') settings(); onClose?.(how); };
  const esc_ = e => { if (e.key === 'Escape' && !document.querySelector('.modal:not(.rideset)') && !(document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))) { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
  document.addEventListener('keydown', esc_, true);
  m.querySelector('#rsetBack').onclick = () => close();
  m.querySelector('#rsetGo').onclick = () => close('ride');
  m.addEventListener('click', e => { if (e.target === m) close(); });
  setTimeout(() => m.querySelector(tab === 'ctrl' ? '[data-stab="ctrl"]' : '#rsetGo')?.focus(), 30);
}
/** a sentence one may want but not always read, behind a small (i) (also the hover title). A span with role=button: inside a
 *  <label class="field"> a real button would take the label's clicks away from its switch. */
const plain = t => esc(String(t).replace(/<[^>]+>/g, ''));
const inf = (id, text) => `<span role="button" tabindex="0" class="ibtn" aria-expanded="false" aria-controls="i_${id}" aria-label="More about this" title="${plain(text)}">i</span><div class="hint itext" id="i_${id}" hidden>${text}</div>`;
function wireInf(root) {
  if (root._inf) return; root._inf = true;
  const flip = (e, b) => { e.preventDefault(); e.stopPropagation(); const on = b.getAttribute('aria-expanded') !== 'true', t = root.querySelector('#' + b.getAttribute('aria-controls'));
    b.setAttribute('aria-expanded', String(on)); if (t) t.hidden = !on; };
  root.addEventListener('click', e => { const b = e.target.closest?.('.ibtn'); if (b) flip(e, b); });
  root.addEventListener('keydown', e => { const b = e.target.closest?.('.ibtn'); if (b && (e.key === 'Enter' || e.key === ' ')) flip(e, b); });
}
const keyTable = rows => `<table class="ctab">${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
/** the Controller tab: the gamepad and the keyboard, in the ride and in the menus (js/controller.js), and the controller test */
const controllerHTML = () => `<div class="settings ctrlset">
      <div class="panel"><h3>Gamepad · riding</h3>${keyTable(PAD_RIDE)}</div>
      <div class="panel"><h3>Gamepad · menus</h3>${keyTable(PAD_MENU)}
        <div class="field"><div>Test controller<div class="hint">What each button sends · Swap A / B</div></div><button class="btn ghost small" id="ctBtn" type="button">Test</button></div></div>
      <div class="panel"><h3>Keyboard · riding</h3>${keyTable(KEYS_RIDE)}</div>
      <div class="panel"><h3>Keyboard · menus</h3>${keyTable(KEYS_MENU)}</div>
    </div>`;
/** connect the trainer from the ride's pause menu (same as the KICKR pill) */
export { connectTrainer };
function settings() {
  const s = state.settings, root = setRoot || main, inRide = !!setRoot; // in the ride (owner 27.11.): no device rows (Pause → Devices) and no shifting switch (Pause → Workout & mode)
  const tabs = `<div class="settabs" role="tablist" aria-label="Settings">${[['general', 'General'], ['ctrl', 'Controller']].map(([k, n]) => `<button type="button" role="tab" class="settab${setTab === k ? ' on' : ''}" aria-selected="${setTab === k}" data-stab="${k}">${n}</button>`).join('')}</div>`;
  const head = setRoot ? tabs : `<div class="view-head"><div><h1 class="display">Settings</h1></div></div>${tabs}`;
  wireInf(root);
  const wireTabs = () => root.querySelectorAll('[data-stab]').forEach(b => b.onclick = () => { if (setTab === b.dataset.stab) return; setTab = b.dataset.stab; settings(); root.querySelector(`[data-stab="${setTab}"]`)?.focus(); });
  if (setTab === 'ctrl') {
    root.innerHTML = `<section class="view">${head}${controllerHTML()}</section>`;
    wireTabs(); $('#ctBtn').onclick = openControllerTest;
    return;
  }
  root.innerHTML = `
  <section class="view">
    ${head}
    <div class="settings">
      ${setRoot ? `<div class="panel"><h3>Account &amp; more</h3>
        <div class="field"><div>Account<div class="hint">${account() ? 'Signed in as ' + esc(account().name) : 'Not signed in'}</div></div><button class="btn ghost small" id="rsAcc">${account() ? 'Account' : 'Sign in'}</button></div>
        <div class="field"><div>Wizard points shop</div><button class="btn ghost small" id="rsShop">Shop</button></div>
        <div class="field" id="rsWishRow" hidden><div>Wish list</div><button class="btn ghost small" id="rsWish">Wish list</button></div>
      </div>` : ''}
      <div class="panel"><h3>Rider</h3>
        <label class="field"><div>Body weight</div>${stepper('riderKg', s.riderKg, { step: 0.5, min: 30, max: 200, unit: 'kg' })}</label>
        <label class="field"><div>Bike weight</div>${stepper('bikeKg', s.bikeKg, { step: 0.1, min: 4, max: 30, unit: 'kg' })}</label>
        <label class="field"><div>FTP</div>${stepper('ftp', s.ftp, { step: 5, min: 80, max: 600, unit: 'W', optional: true })}</label>
        <label class="field"><div>Max heart rate ${inf('hrm', 'The base of your heart rate zones. Empty: the highest one measured in your rides.')}</div>${stepper('hrMax', s.hrMax, { step: 1, min: 120, max: 230, unit: 'bpm', optional: true })}</label>
        <label class="field"><div>Resting heart rate</div>${stepper('hrRest', s.hrRest, { step: 1, min: 30, max: 110, unit: 'bpm', optional: true })}</label>
        <label class="field"><div>Preferred cadence ${inf('cad', 'The app tells you when to shift easier or harder.')}</div>${stepper('cadence', s.cadence, { step: 1, min: 50, max: 130, unit: 'rpm', optional: true })}</label>
      </div>
      <div class="panel"><h3>${inRide ? 'Bike &amp; gears' : 'Shifting'}</h3>
        ${inRide ? '' : `<label class="field"><div>Mode<div class="hint" id="shiftHint">${shiftHint(s.shiftMode)}</div></div>
          ${seg('shiftMode', s.shiftMode, SHIFT_OPTS)}</label>`}
        <label class="field"><div>Chainrings</div><input type="text" id="chainrings" value="${esc(s.chainrings)}" style="width:110px"></label>
        <label class="field"><div>Cassette</div><select id="cassette" style="width:auto">${CASSETTE_NAMES.map(k => `<option ${k === s.cassette ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
        <label class="field" id="realGearRow" ${s.shiftMode === 'virtual' ? '' : 'hidden'}><div>Gear on the bike (stays fixed) ${inf('rg', 'Put the bike in this gear and shift only virtually.')}</div><input type="text" id="realGear" value="${esc(s.realGear)}" style="width:110px"></label>
        <label class="field"><div>Wheel circumference<div class="hint">mm · 700×28c = 2136 · 700×25c = 2105</div></div>${stepper('wheel', s.wheel, { step: 1, min: 1500, max: 2400, unit: 'mm' })}</label>
        <div class="field"><div>Gears<div class="hint">${gearsFrom(s).map(g => g.f + '×' + g.r).join(' · ')}</div></div></div>
      </div>
      <div class="panel"><h3>Trainer</h3>
        ${inRide ? '' : `<div class="field"><div>Smart trainer / power meter<div class="hint" id="trState">${trState()}</div></div><button class="btn ghost small" id="trBtn">${state.trainer.connected ? 'Disconnect' : 'Connect'}</button></div><div id="trNames"></div>`}
        <label class="field"><div>Gradient realism <b id="diffV">${s.difficulty}%</b> ${inf('diff', '100 % = the real gradient, 50 % = climbs feel half as steep.')}</div><input type="range" id="difficulty" min="0" max="100" step="5" value="${s.difficulty}"></label>
        <label class="field"><div>Descents <b id="downV">${s.downhill}%</b> ${inf('down', 'How much the trainer eases off downhill.')}</div><input type="range" id="downhill" min="0" max="100" step="5" value="${s.downhill}"></label>
        ${inRide ? '' : `<div class="field"><div>Phone remote ${inf('rm', 'Your phone as a gamepad, in the menus and in the ride: open remote.html on the phone and enter the code.')}</div><button class="btn ghost small" id="rmBtn">Connect phone</button></div>
        <div class="field"><div>Zwift Click ${inf('zc', 'Its + / − shift the virtual gears. Click v2: open it in the Zwift app once a day, or it drops after a minute.')}<div class="hint" id="zcState">${clickState()}</div></div><button class="btn ghost small" id="zcBtn">${click.device ? 'Disconnect' : 'Connect'}</button></div>
        <div class="field"><div>Heart rate strap</div><div style="display:flex;gap:8px"><button class="btn ghost small" id="hrAll" title="If the strap is missing in the normal search">All devices</button><button class="btn ghost small" id="hrBtn">${state.hr?.connected ? 'Connected' : 'Connect'}</button></div></div>`}
      </div>
      <div class="panel" id="stravaPanel" hidden><h3>Strava</h3>
        <div class="field"><div>Strava account<div class="hint" id="stvHint">…</div></div><button class="btn ghost small" id="stvConn">Connect</button></div>
        <div class="field"><div>Bring my Strava activities into RIDEFRAME<div class="hint" id="stvImpHint">They show up under Activities in the phone app.</div></div><div style="display:flex;gap:8px"><a class="btn ghost small" href="aktivitaeten.html" style="text-decoration:none">Activities</a><button class="btn ghost small" id="stvImp">Import now</button></div></div>
        <label class="field"><div>Import new activities automatically ${inf('stvi', 'Also on the server every 15 minutes while you are signed in. The same switch as in the phone app.')}</div><input type="checkbox" class="toggle" id="stvImpAuto" ${s.stravaImport !== false ? 'checked' : ''}></label>
      </div>
      <div class="panel"><h3>Video &amp; data</h3>
        <label class="field"><div>Mute video sound</div><input type="checkbox" class="toggle" id="muteVideo" ${s.muteVideo ? 'checked' : ''}></label>
        <label class="field"><div>Improve elevation data ${inf('ele', 'On import, the elevation comes from a terrain model (Open-Meteo): GoPro altitude is inaccurate.')}</div><input type="checkbox" class="toggle" id="improveEle" ${s.improveEle ? 'checked' : ''}></label>
        <div class="field"><div>Storage<div class="hint" id="usage">…</div></div></div>
      </div>
      <div class="panel"><h3>Your own music</h3>
        <div class="field"><div>Music folder on this computer ${inf('om', 'Your own songs instead of the game music; they stay on your computer. Subfolders decide when they play: welt (world), regen (rain), intervall, training, flug (flight), hoelle (hell), fest (festival), hochzeit (wedding), kirchenfest (church fair), beerdigung (funeral).')}<div class="hint" id="ownMusicV">Not set</div></div><div style="display:flex;gap:8px"><button class="btn ghost small" id="ownMusicBtn">Choose folder</button><button class="btn ghost small" id="ownMusicOff" hidden>Remove</button></div></div>
      </div>
      <div class="panel" id="livePanel"><h3>Friends &amp; riding now</h3>
        <label class="field"><div>Show me as online ${inf('lvs', 'Friends see a green dot, and while you ride your route and kilometre under “Riding now” (never your watts). Off = always offline.')}</div><input type="checkbox" class="toggle" id="liveShow" ${s.liveShow !== false ? 'checked' : ''}></label>
        <label class="field"><div>Friends can join me without asking ${inf('lva', 'Their Join opens a group in your ride and they start right next to you. Off = you are asked first.')}</div><input type="checkbox" class="toggle" id="liveAuto" ${s.liveAuto !== false ? 'checked' : ''}></label>
        ${account() ? '' : '<div class="hint" style="padding-top:10px">Needs an account: sign in at the top right.</div>'}
      </div>
      ${inRide ? '<div class="panel"><h3>My rider</h3><div class="field"><div>Clothes, bike, name</div><button class="btn ghost small" id="lookBtn">My rider</button></div></div>' : ''}
      <div class="panel"><h3>Display while riding</h3>
        <div id="hudBox">${hudControlsHTML(hudPrefs(s))}</div>
      </div>
      <div class="panel"><h3>3D world view</h3>
        ${inRide ? '' : `<label class="field"><div>Graphics ${inf('wm', 'Lower levels load fewer models: less memory, faster start, smoother on weaker laptops. In a group everyone has their own level.')}</div><select id="wmSel" style="width:auto">${[['voll', '4 · Full life'], ['ruhig', '3 · Fewer people and animals'], ['natur', '2 · Hardly any people or animals'], ['leer', '1 · Landscape only']].map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
        <label class="field"><div>Performance ${inf('gfx', 'Economy is built for laptops without a graphics card: simpler ground, fewer rocks and grass, the resolution follows the frame rate. Auto picks it by itself.')}</div><select id="gfxSel" style="width:auto"><option value="auto">Auto</option><option value="eco">Economy</option><option value="full">Full quality</option></select></label>`}
        <label class="field"><div>Field of view <b id="fovV">${fovOf(s)}°</b></div><input type="range" id="fov" min="${FOV_MIN}" max="${FOV_MAX}" step="1" value="${fovOf(s)}"></label>
        <label class="field"><div>Ride in Unreal (beta) ${inf('ue', 'The ride keeps running here (trainer, group, workout); the picture comes from the Unreal app, and the browser stops drawing its own 3D world.')}</div><input type="checkbox" class="toggle" id="ueBridge" ${s.ueBridge ? 'checked' : ''}></label>
        <label class="field"><div>Weather in Unreal ${inf('uew', 'Auto = the weather changes with the section of the route.')}</div>${seg('ueWeather', s.ueWeather || 'auto', UE_WEATHER_OPTS)}</label>
        <label class="field"><div>Keep the group together ${inf('tog', 'In a group ride, whoever falls behind gets a light tailwind (up to 20 % less air drag). Off = everyone on their own power only.')}</div><input type="checkbox" class="toggle" id="together" ${s.together !== false ? 'checked' : ''}></label>
        <label class="field"><div>Position via camera ${inf('pose', 'The camera in front of the bike sees whether you ride upright, aero or out of the saddle: aero saves drag, standing costs a little. The image stays on your computer. Calibrate once.')}<div class="hint" id="poseV"></div></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn ghost small" id="poseUp" type="button">Calibrate upright</button><button class="btn ghost small" id="poseAero" type="button">Calibrate aero</button><input type="checkbox" class="toggle" id="poseCam" ${s.poseCam ? 'checked' : ''}></div></label>
        <label class="field"><div>Eagle of Destiny ${inf('eag', 'Once per interval workout an eagle lands beside you in a hard interval with a few rude words (one swear word).')}</div><input type="checkbox" class="toggle" id="eagle" ${s.eagle !== false ? 'checked' : ''}></label>
        <label class="field"><div>Handlebars in view</div><input type="checkbox" class="toggle" id="cockpit" ${s.cockpit !== false ? 'checked' : ''}></label>
        <label class="field"><div>Camera</div>${seg('view3d', String(s.view3d || 0), VIEW_OPTS)}</label>
      </div>
      <div class="panel"><h3>Design</h3>
        <div class="field"><div>Accent colour</div><div class="swatches">${Object.entries(ACCENTS).map(([k, c]) => `<button class="swatch ${s.accent === k ? 'on' : ''}" data-acc="${k}" style="background:${c}"></button>`).join('')}</div></div>
      </div>
      <div class="panel"><h3>Sources</h3>
        <div class="field"><div>Lofoten terrain<div class="hint">Elevation model DTM 10 © Kartverket, CC BY 4.0. Distant terrain: Terrain Tiles (Mapzen / AWS Open Data).</div></div></div>
        <div class="field"><div>Coast road<div class="hint">Road course © OpenStreetMap contributors, ODbL 1.0. Terrain © Kartverket, CC BY 4.0. Satellite image Sentinel-2 cloudless © EOX, CC BY 4.0.</div></div></div>
        <div class="field"><div>Satellite colours<div class="hint">Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), CC BY 4.0.</div></div></div>
        <div class="field"><div>3D graphics<div class="hint">three.js (MIT). Ground textures Poly Haven (CC0). Figures and buildings partly Quaternius (CC0), partly own Blender and AI models.</div></div></div>
      </div>
      <div class="panel"><h3>Version</h3>
        <div class="field"><div>RIDEFRAME <span class="num" id="gameVer">…</span> ${inf('ver', 'The browser and the Unreal view always have the same number. If they do not match, Unreal tells you.')}</div></div>
      </div>
    </div>
  </section>`;
  wireTabs(); endRename(); trNames();
  if (!inRide) syncTrainers().then(ch => { if (ch && !renaming()) trNames(); });
  gameVersion().then(v => { const e = $('#gameVer'); if (e) e.textContent = v; });
  const num = (id, key) => $('#' + id).addEventListener('change', e => { s[key] = +e.target.value; saveSettings(); });
  const stp = (id, key, fb) => wireStepper(root, id, v => { s[key] = v; saveSettings(); }, fb);
  stp('riderKg', 'riderKg', 75); stp('bikeKg', 'bikeKg', 8.5); stp('ftp', 'ftp', 250); stp('hrMax', 'hrMax', 185); stp('hrRest', 'hrRest', 60); stp('cadence', 'cadence', 90); stp('wheel', 'wheel', 2105);
  wireHudControls($('#hudBox'), () => s, h => { s.hud = h; saveSettings(); $('#hudBox').innerHTML = hudControlsHTML(hudPrefs(s)); });
  if ($('#lookBtn')) $('#lookBtn').onclick = () => import('./avatar-ui.js').then(x => x.avatarModal());
  import('./ownmusic.js').then(async om => { // own music folder: pick, show what is in it, forget
    const v = $('#ownMusicV'), btn = $('#ownMusicBtn'), off = $('#ownMusicOff'); if (!v) return;
    const show = i => { off.hidden = !i; if (!i) return;
      v.textContent = i.locked ? `Folder “${i.name}” · click “Choose folder” to unlock it` : `Folder “${i.name}” · ${i.n} songs${i.moods.length ? ' · own music for: ' + i.moods.join(', ') : ''}`; };
    if (!om.ownMusicSupported()) { btn.disabled = true; v.textContent = 'Only works in Chrome or Edge.'; return; }
    show(await om.ownMusicInfo());
    btn.onclick = async () => { // a known but locked folder: just unlock it; otherwise pick a (new) one
      const before = await om.ownMusicInfo(); if (before?.locked) { const c = await om.ownMusicInfo(true); if (c && !c.locked) return show(c); }
      const p = await om.pickOwnMusic(); if (p) show(p); };
    off.onclick = async () => { await om.forgetOwnMusic(); off.hidden = true; v.textContent = 'No own folder, the game music plays.'; };
  });
  $('#cockpit').onchange = e => { s.cockpit = e.target.checked; saveSettings(); };
  $('#eagle').onchange = e => { s.eagle = e.target.checked; saveSettings(); };
  import('./stravaup.js').then(async su => { // Strava on the laptop (owner 20.11.): connect, import (uploading is chosen at the end of a ride, js/stravaup.js stravaChoice)
    const P = $('#stravaPanel'); if (!P) return; let st = await su.stravaStatus(); if (!st.configured) return; P.hidden = false;
    const paint = () => { const c = $('#stvConn'), h = $('#stvHint'); if (!c) return;
      c.textContent = !st.connected ? 'Connect' : st.canImport ? 'Disconnect' : 'Reconnect';
      h.textContent = !st.connected ? 'Not connected.' : st.canImport ? 'Connected ✓ Rides can be uploaded and your Strava activities can be imported.' : 'Connected for uploads only. Reconnect and leave reading activities allowed, then the import works too.'; };
    paint();
    $('#stvConn').onclick = async () => { if (st.connected && st.canImport) { if (confirm('Disconnect Strava?')) { await su.stravaDisconnect(); st = await su.stravaStatus(); paint(); } return; }
      $('#stvHint').textContent = 'Waiting for Strava …'; await su.stravaConnect(!!st.connected); st = await su.stravaStatus(); paint(); };
    $('#stvImpAuto').onchange = e => { s.stravaImport = e.target.checked; saveSettings(); }; // synced to the account: the server's background import reads it too
    $('#stvImp').onclick = async () => { const b = $('#stvImp'), h = $('#stvImpHint'); b.disabled = true; h.textContent = 'Reading Strava …';
      const r = await (await import('./actimport.js')).importStrava({ onState: t => { h.textContent = t; } }); b.disabled = false;
      if (r.connect || r.reconnect) { st = await su.stravaStatus(); paint(); }
      h.textContent = r.text + (r.added ? ' Open Activities to see them.' : ''); };
  }).catch(() => {});
  $('#liveShow').onchange = e => { s.liveShow = e.target.checked; saveSettings(); import('./live.js').then(l => l.putPrefs({ show: s.liveShow })).catch(() => {}).then(startOnline); };
  $('#liveAuto').onchange = e => { s.liveAuto = e.target.checked; saveSettings(); import('./live.js').then(l => l.putPrefs({ auto: s.liveAuto })).catch(() => {}); };
  $('#together').onchange = e => { s.together = e.target.checked; saveSettings(); };
  { const pv = $('#poseV'), cal = async which => { // 3-2-1, then 2.5 s of that posture in front of the camera
      const m = await import('./posecam.js'); const pc = new m.PoseCam(s.poseCalib || null);
      try { pv.textContent = 'Camera starting …'; await pc.start();
        for (const k of [3, 2, 1]) { pv.textContent = `Sit ${which === 'up' ? 'upright' : 'in aero'} … ${k}`; await new Promise(r => setTimeout(r, 1000)); }
        pv.textContent = 'Hold …'; s.poseCalib = await pc.calibrate(which); saveSettings();
        pv.textContent = s.poseCalib.up != null && s.poseCalib.aero != null ? 'Calibrated: upright and aero saved.' : `${which === 'up' ? 'Upright' : 'Aero'} saved, now do ${which === 'up' ? 'aero' : 'upright'}.`;
      } catch (e) { pv.textContent = 'Camera failed: ' + (e?.message || e); } finally { pc.stop(); } };
    $('#poseUp').onclick = e => { e.preventDefault(); cal('up'); }; $('#poseAero').onclick = e => { e.preventDefault(); cal('aero'); };
    $('#poseCam').onchange = e => { s.poseCam = e.target.checked; saveSettings(); }; }
  $('#ueBridge').onchange = e => { s.ueBridge = e.target.checked; saveSettings(); };
  if ($('#wmSel')) {
  $('#wmSel').value = state.settings.worldMode || 'leer';
  $('#wmSel').onchange = e => { state.settings.worldMode = e.target.value; saveSettings(); };
  $('#gfxSel').value = ['eco', 'full'].includes(state.settings.gfx) ? state.settings.gfx : 'auto';
  $('#gfxSel').onchange = e => { state.settings.gfx = e.target.value; saveSettings(); globalThis.__rfGfx = e.target.value; }; // takes effect with the next page load once a world was built (the world module decides once)
  }
  $('#fov').oninput = e => { s.fov = +e.target.value; s.lensMm = 0; $('#fovV').textContent = s.fov + '°'; saveSettings(); };
  wireSeg(root, 'ueWeather', v => { s.ueWeather = v; saveSettings(); });
  wireSeg(root, 'view3d', v => { s.view3d = +v; saveSettings(); });
  if (!inRide) wireSeg(root, 'shiftMode', v => { s.shiftMode = v; saveSettings(); settings(); });
  $('#cassette').onchange = e => { s.cassette = e.target.value; Object.assign(s, cogSettings(s)); saveSettings(); settings(); }; // Zwift Cog: virtual shifting, gear on the bike = big ring × 14
  const valid = { chainrings: v => parseRings(v), realGear: v => { const m = String(v).match(/^\s*(\d+)\s*[x×/\- ]\s*(\d+)\s*$/); return !!m && +m[1] >= 20 && +m[1] <= 60 && +m[2] >= 9 && +m[2] <= 40; } };
  const txt = (id) => $('#' + id).addEventListener('change', e => {
    if (!valid[id](e.target.value)) { toast(id === 'chainrings' ? 'Chainrings as numbers please, e.g. 50,34' : 'Gear like this please: 50x17', 3500); e.target.value = s[id]; return; }
    s[id] = e.target.value; if (id === 'chainrings') Object.assign(s, cogSettings(s)); saveSettings(); settings(); });
  txt('chainrings'); txt('realGear');
  $('#difficulty').oninput = e => { s.difficulty = +e.target.value; $('#diffV').textContent = s.difficulty + '%'; saveSettings(); };
  $('#downhill').oninput = e => { s.downhill = +e.target.value; $('#downV').textContent = s.downhill + '%'; saveSettings(); };
  $('#muteVideo').onchange = e => { s.muteVideo = e.target.checked; saveSettings(); };
  $('#improveEle').onchange = e => { s.improveEle = e.target.checked; saveSettings(); };
  root.querySelectorAll('.swatch').forEach(b => b.onclick = () => { s.accent = b.dataset.acc; applyAccent(); saveSettings(); settings(); });
  if (setRoot) { // in the ride: what the top bar and the library side offer
    $('#rsAcc').onclick = () => accountModal(state);
    $('#rsShop').onclick = () => import('./shop-ui.js').then(x => x.shopModal({}));
    accountsAvailable().then(ok => { const r = $('#rsWishRow'); if (!ok || !r) return; r.hidden = false; $('#rsWish').onclick = () => import('./wishes.js').then(x => x.wishModal(state)); });
  }
  if (!inRide) {
    $('#trBtn').onclick = async () => { await connectTrainer(); if (document.querySelector('#trBtn')) settings(); };
    $('#hrBtn').onclick = () => connectHR(false); $('#hrAll').onclick = () => connectHR(true);
    $('#rmBtn').onclick = openRemote;
    $('#zcBtn').onclick = connectClick;
  }
  db.usage().then(u => { if (u) $('#usage').textContent = `${fmtNum(u.usage / 1e9, 1)} GB used of ${fmtNum(u.quota / 1e9, 0)} GB available`; });
}

// ---------------- trainer ----------------
async function connectTrainer() {
  const t = state.trainer;
  if (!Trainer.supported()) return toast('Bluetooth only works in Chrome or Edge.', 4000);
  if (t.busy) return;
  if (t.connected) { if (confirm('Disconnect trainer?')) t.disconnect(true); return; }
  try { await t.connect(); await t.setSim({ riderKg: state.settings.riderKg, bikeKg: state.settings.bikeKg, crr: 0.004, cw: 0.51 }); }
  catch (e) { if (!t.connected) toast(chooserHint(e), 8000); } updateTrainerPill();
}
function updateTrainerPill() {
  const t = state.trainer, pill = $('#trainerPill');
  const on = t.connected;
  pill.classList.toggle('on', on);
  pill.querySelector('.t').innerHTML = on ? `✓ ${esc(trainerName(t.device.name))} connected <span class="sub">${t.mode === 'pm' ? 'power meter only' : t.mode === 'ftms' ? 'FTMS' : t.mode === 'wahoo' ? 'Wahoo' : 'watts only'}</span>` : t.busy ? 'Trainer · connecting …' : t.rejoining ? 'Trainer lost · reconnecting …' : t.pmOnly ? 'Power meter' : 'Trainer';
  pill.title = on ? 'Connected. Click to disconnect.' : 'Connect trainer via Bluetooth';
}
function updateHrPill() { // heart rate strap: its own Bluetooth connection, runs alongside the KICKR
  const h = state.hr, on = !!h?.connected, pill = $('#hrPill');
  pill.classList.toggle('on', on);
  const bat = h?.battery != null ? ` · battery ${h.battery} %` : '';
  pill.querySelector('.t').textContent = on ? (h.hr ? `♥ ${h.hr}${bat}` : `♥ connected, waiting for HR${bat}`) : h?.device && !h.closing ? 'Heart rate: connection lost …' : 'Heart rate';
  if (on && h.battery != null && h.battery <= 15 && !h._warned) { h._warned = true; toast(`HR strap battery only ${h.battery} %. Replace the battery soon (usually CR2032).`, 6000); }
}
async function connectHR(all) {
  if (all instanceof Event) all = false;
  if (!navigator.bluetooth) return toast('Bluetooth only works in Chrome or Edge (not Safari/Firefox).', 6000);
  if (state.hr?.connected) { if (confirm('Disconnect HR strap?')) { state.hr.disconnect(true); updateHrPill(); } return; }
  try { if (!state.hr) newHr(); // the same strap object: a closed device list leaves a dropped strap's quiet reconnect running
    await state.hr.connect(!!all); updateHrPill(); toast('HR strap connected' + (state.hr.battery != null ? ` · battery ${state.hr.battery} %` : '')); if (document.querySelector('#hrBtn')) settings(); }
  catch (e) {
    if (state.hr?.connected) return;
    if (e.name === 'NotFoundError' && /adapter|Bluetooth/i.test(e.message) && !/User cancelled|chooser/i.test(e.message)) return toast('Bluetooth is off or Chrome is not allowed to use it (Mac: System Settings > Privacy > Bluetooth > allow Chrome).', 8000);
    if (e.name !== 'NotFoundError') return toast('HR strap: ' + e.message, 7000);
    // nothing picked: most often the strap is asleep (not worn) or still paired with a watch/phone/bike computer
    if (!all) toast('No strap chosen? Put the strap on, wet the electrodes (it only sends while worn) and briefly turn off Bluetooth on your watch/phone/bike computer. Settings also has “All devices”.', 7000);
  }
}

function newHr() { const h = state.hr = new HeartRate(); h.addEventListener('hr', updateHrPill); h.addEventListener('change', updateHrPill); h.addEventListener('reconnected', () => toast('HR strap reconnected')); return h; }
export { connectHR };
/** after a reload (Freddy 20.11.: "wenn du neu startest, sind die Geräte nicht mehr gekoppelt"): Chrome's getDevices() lists the
 *  devices this site was allowed before; the remembered trainer and strap are opened again without a chooser. A few tries,
 *  then they connect when they advertise. Where the browser lacks it (Safari, Firefox, Bluefy, Chrome without the new
 *  Bluetooth permissions) nothing happens: the pause menu and the pills open the chooser with one tap. Never throws. */
async function reopenDevices() {
  try {
    const list = await knownDevices(); if (!list.length) return;
    const t = state.trainer, tr = rememberedDevice('trainer'), hr = rememberedDevice('hr');
    const td = tr && !t.connected && !t.device && !!tr.pm === !!t.pmOnly && list.find(d => d.id === tr.id);
    if (td) t.use(td, 6).then(ok => { updateTrainerPill(); if (ok) { t.setSim({ riderKg: state.settings.riderKg, bikeKg: state.settings.bikeKg, crr: 0.004, cw: 0.51 }).catch(() => {}); toast(`✓ ${trainerName(td.name)} reconnected`); } }).catch(() => {});
    const hd = hr && !state.hr?.connected && !state.hr?.device && list.find(d => d.id === hr.id);
    if (hd) newHr().use(hd, 6).then(ok => { updateHrPill(); if (ok) toast('✓ HR strap reconnected'); }).catch(() => {});
  } catch (e) { console.warn('reopen devices', e); }
}
/** the sheet for a ride that did not end: Continue (the same route and workout, paused where it stopped), Save as it is (the
 *  ride record as a finish would write it), Discard (asked twice). Escape keeps the draft for the next start. */
async function offerResume(dft) {
  const { ask } = await import('./myworkouts-ui.js');
  const route = dft.leg ? !!dft.ow : routeById(dft.routeId), w = dft.workout || dft.wDef; // open world: the road it was on
  const a = await ask({ title: 'Unfinished ride', text: `${dft.routeName || 'Ride'} · ${fmtKm(draftRidden(dft))} km · ${fmtTime(dft.elapsed || 0)}${w ? ' · ' + w.name : ''}. ${route ? 'Continue where it stopped (paused, so you can connect first), or keep it as it is.' : 'This route cannot be continued here; keep the ride as it is.'}`,
    buttons: [...(route ? [{ label: 'Continue', value: 'go', cls: 'primary' }] : []), { label: 'Save as it is', value: 'save', cls: route ? 'ghost' : 'primary' }, { label: 'Discard', value: 'drop' }] });
  if (a === 'go') { reopenDevices(); return dft.leg ? startOpenWorld(dft.ow.a, dft.ow.b, 0, { resume: dft }) : startRide(dft.routeId, { resume: dft }); }
  if (a === 'save') {
    try { const rec = RideSession.draftRecord(dft, state); await db.put('rides', rec); await db.kvDel(DRAFT_KEY); import('./account.js').then(m => m.pushRide(rec)).catch(() => {});
      await reload(); toast(`Ride saved · ${fmtKm(rec.distance)} km · ${fmtTime(rec.duration)}`, 4000); go('history'); }
    catch (e) { toast('Saving failed: ' + (e?.message || e), 6000); }
    return;
  }
  if (a === 'drop') {
    const sure = await ask({ title: 'Discard this ride?', text: 'The unfinished ride is deleted for good.', buttons: [{ label: 'Discard', value: 'yes', cls: 'primary' }, { label: 'Back', value: 'no' }] });
    if (sure === 'yes') return db.kvDel(DRAFT_KEY).catch(() => {});
    return offerResume(dft);
  }
}

// ---------------- Zwift Click ----------------
function clickState() {
  const c = click, s = c.status;
  if (s === 'on') return `Connected: ${esc(c.name)}${c.battery != null ? ` · battery ${c.battery} %` : ''}${c.locked ? ' · locked, open the Zwift app' : ''}`;
  return { connecting: 'Connecting…', reconnecting: 'Connection lost, reconnecting…', lost: 'Connection lost. Wake it up and connect again.' }[s] || 'Not connected';
}
click.on('state', () => { const st = document.querySelector('#zcState'), b = document.querySelector('#zcBtn'); if (st) st.innerHTML = clickState(); if (b) b.textContent = click.device ? 'Disconnect' : 'Connect'; });
async function connectClick() {
  if (click.device) { if (confirm('Disconnect Zwift Click?')) click.disconnect(); return; }
  try { await click.connect(); toast(`${click.name} connected · + / − shift the virtual gears`); }
  catch (e) { if (e.name !== 'NotFoundError') toast('Zwift Click: ' + e.message, 7000); }
}

// ---------------- import ----------------
function gpChapterKey(name) {
  // GoPro: GX010123.MP4 -> chapter 01, file 0123 ; GOPR0123 / GP010123 for older models
  const m = name.match(/^G[XHOP][A-Z]?(\d{2})(\d{4})/i) || name.match(/^GOPR(\d{4})/i);
  if (!m) return name;
  return m.length === 3 ? `${m[2]}-${m[1]}` : `${m[1]}-00`;
}

async function importFiles(files) {
  files = await importShared(files); if (!files.length) return;
  const videos = files.filter(f => /\.(mp4|mov)$/i.test(f.name)).sort((a, b) => gpChapterKey(a.name).localeCompare(gpChapterKey(b.name)));
  const gpx = files.find(f => /\.gpx$/i.test(f.name));
  if (!videos.length) return toast('Please choose a video (MP4).');
  const modal = document.createElement('div'); modal.className = 'modal';
  modal.innerHTML = `<div class="box"><div class="label">Import</div><h2 class="display" style="margin-top:10px">Reading<br>the route</h2>
    <p id="impStep">Reading GPS data…</p><div class="bar"><div id="impBar"></div></div><p id="impInfo" class="num"></p></div>`;
  document.body.append(modal);
  const setP = (txt, p) => { modal.querySelector('#impStep').textContent = txt; modal.querySelector('#impBar').style.width = Math.round(p * 100) + '%'; };
  try {
    const parts = []; let offset = 0; let points = []; let fps = 0;
    for (let i = 0; i < videos.length; i++) {
      const f = videos[i];
      const info = await readGoProGPS(f, p => setP(`Reading GPS: ${f.name}`, (i + p) / videos.length * 0.5));
      const duration = info.duration || await probeDuration(f);
      fps = fps || info.fps;
      parts.push({ file: f, name: f.name, duration, offset });
      points.push(...info.points.map(p => ({ ...p, t: p.t + offset })));
      offset += duration;
    }
    if (gpx) points = parseGPX(await gpx.text());
    if (points.length < 5) throw new Error('This video has no GPS data. Turn on GPS on the GoPro or add a GPX file.');
    setP('Calculating route…', 0.55);
    let track = buildTrack(points);
    if (state.settings.improveEle) {
      try { track = await improveElevation(track, p => setP('Elevation from terrain model…', 0.55 + p * 0.15)); } catch { /* offline: keep GPS altitude */ }
    }
    setP('Preview image…', 0.72);
    const thumb = await makeThumb(parts[0].file, Math.min(parts[0].duration * 0.15, 30));
    const place = await guessPlace(track).catch(() => '');
    modal.querySelector('#impInfo').textContent = `${fmtKm(track.length)} km · ${fmtNum(track.gain)} m climb · ${fmtTime(track.duration)} video · ${Math.round(fps)} fps`;
    const name = await askName(modal, videos[0].name.replace(/\.[^.]+$/, ''), place);
    if (name === null) { modal.remove(); return; }
    setP('Saving video (can take a while for large files)…', 0.8);
    const route = { id: uid(), name, place, createdAt: Date.now(), source: 'gopro', fps, thumb, track, parts: [] };
    for (const p of parts) {
      const videoId = uid();
      await db.put('videos', { id: videoId, blob: p.file, name: p.name, type: p.file.type || 'video/mp4' });
      route.parts.push({ videoId, name: p.name, duration: p.duration, offset: p.offset });
    }
    await db.put('routes', route);
    setP('Done', 1);
    await reload(); modal.remove(); go('detail', route.id);
  } catch (e) {
    console.error(e);
    modal.querySelector('.box').innerHTML = `<div class="label">Import</div><h2 class="display" style="margin-top:10px">That did<br>not work</h2><p>${esc(e.message)}</p><div class="actions"><button class="btn small">OK</button></div>`;
    modal.querySelector('button').onclick = () => modal.remove();
  }
}

function askName(modal, def, place) {
  return new Promise(res => {
    const box = modal.querySelector('.box');
    const info = modal.querySelector('#impInfo').textContent;
    box.innerHTML = `<div class="label">Almost done</div><h2 class="display" style="margin-top:10px">What is the<br>route called?</h2><p class="num">${info}</p>
      <div class="field" style="border:0;margin-top:18px"><input type="text" id="nm" value="${esc(place ? place.split(',')[0] : def)}"></div>
      <div class="bar"><div id="impBar" style="width:75%"></div></div><p id="impStep"></p><p id="impInfo"></p>
      <div class="actions"><button class="btn ghost small" id="cancel">Cancel</button><button class="btn small" id="ok">Save</button></div>`;
    box.querySelector('#nm').select();
    box.querySelector('#ok').onclick = () => res(box.querySelector('#nm').value.trim() || def);
    box.querySelector('#cancel').onclick = () => res(null);
    box.querySelector('#nm').onkeydown = e => { if (e.key === 'Enter') box.querySelector('#ok').click(); };
  });
}

function probeDuration(file) {
  return new Promise(res => { const v = document.createElement('video'); v.preload = 'metadata'; v.src = URL.createObjectURL(file); v.onloadedmetadata = () => { res(v.duration); URL.revokeObjectURL(v.src); }; v.onerror = () => res(0); });
}
function makeThumb(file, at) {
  return new Promise(res => {
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = URL.createObjectURL(file);
    const done = d => { URL.revokeObjectURL(v.src); res(d); };
    v.onloadeddata = () => { v.currentTime = at; };
    v.onseeked = () => { const c = document.createElement('canvas'); c.width = 960; c.height = Math.round(960 * v.videoHeight / v.videoWidth) || 540; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); done(c.toDataURL('image/jpeg', 0.82)); };
    v.onerror = () => done('');
    setTimeout(() => done(''), 15000);
  });
}
async function guessPlace(track) {
  const i = Math.floor(track.lat.length / 2);
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=12&accept-language=en&lat=${track.lat[i]}&lon=${track.lon[i]}`);
  const j = await r.json(); const a = j.address || {};
  return [a.village || a.town || a.city || a.municipality || a.county, a.state, a.country].filter(Boolean).join(', ');
}

// ---------------- ride ----------------
let session = null;
/** the open world on the island (Freddy 20.11.): ride from junction a towards b, turn wherever you like (js/openworld.js) */
async function startOpenWorld(a, b, at = 0, opts = {}) {
  const ow = await import('./openworld.js'), map = await ow.islandMap(), l = ow.legsFrom(map, a).find(x => x.b === b) || ow.legsFrom(map, a)[0]; if (!l) return;
  const r = await ow.legRoute(l, map); if (!r) return toast('The island did not load.', 4000);
  BUILTIN.insel_frei = () => r; builtins.insel_frei = r; return startRide('insel_frei', { free: true, ...opts, ...(at > 0 ? { at } : {}) });
}
/** owner 30.12.: no test without a heart rate. Offers the strap, then waits for its first beats; true = a live heart rate is there */
async function heartReady(name, ask) {
  const now = () => heartNow(state.trainer, state.hr) > 0; if (now()) return true;
  const go = await ask({ title: 'Heart rate strap needed', text: `${name} starts only with a live heart rate.`, buttons: [{ label: 'Connect heart rate strap', value: 'go', cls: 'primary' }, { label: 'Cancel', value: null }] });
  if (go !== 'go') return false;
  if (!state.hr?.connected) await connectHR();
  for (let i = 0; i < 80 && state.hr?.connected && !now(); i++) await new Promise(r => setTimeout(r, 100)); // connected: the first beats take a few seconds
  if (now()) return true; if (state.hr?.connected) toast('The strap is connected but sends no heart rate. Put it on, then start again.', 6000); return false;
}
async function startRide(id, opts = {}) {
  const route = routeById(id); if (!route) return;
  const rides = ridesFor(id);
  let ghost = null;
  if (state.settings.ghost === 'best') ghost = bestRide(id);
  if (state.settings.ghost === 'last') ghost = rides.filter(r => r.complete)[0];
  let ghostName = '';
  if (state.settings.ghost?.startsWith('s:')) { ghost = (state.shared || []).find(r => 's:' + r.id === state.settings.ghost && r.routeId === id) || bestRide(id); ghostName = ghost?.rider || ''; }
  const workout = opts.resume ? opts.resume.workout : opts.group || opts.free ? null : workoutById(state.settings.workout); /* free: the open world starts without the route page's workout (pick one in the ride: Workout & mode) */ // a resumed ride: its own workout (personal / coach ones too)
  if (workout?.id === 'easy' && !opts.resume) { location.href = 'pure.html?workout=easy'; return; } // only the Indoor page ends it at the heart rate limit
  if (TESTS[workout?.id] && !opts.resume && !opts.autopilot) { // 24.12.: the owner's father (61) rode the ramp test and took it for the easy one: every way into a test to the limit asks first
    const { ask } = await import('./myworkouts-ui.js'), n = TESTS[workout.id].name;
    const go = await ask({ title: `${n}: to your limit`, text: `${workout.id === 'ramp' ? 'It gets harder every minute until you cannot go on.' : 'You ride 20 minutes as hard as you can.'} It does not stop at a heart rate. With heart or blood pressure trouble or heart medication, ask your doctor first. The Easy test stops by itself at 85 % of your max heart rate.`,
      buttons: [{ label: 'Easy test instead', value: 'easy', cls: 'primary' }, { label: `Start ${n}`, value: 'go' }, { label: 'Cancel', value: null }] });
    if (go === 'easy') { location.href = 'pure.html?workout=easy'; return; }
    if (go !== 'go' || !await heartReady(n, ask)) return;
  }
  const keep = state.settings.resume?.[id]; // island: go on where you stopped last time (ride.js _keepPlace)
  if (keep && !opts.resume && !opts.group && !opts.at && !opts.autopilot && keep.d > 300 && keep.d < route.track.length - 400 && Date.now() - keep.at < 60 * 864e5) {
    const { ask } = await import('./myworkouts-ui.js');
    const go = await ask({ title: 'Continue where you stopped?', text: `Last time you got to km ${(keep.d / 1000).toFixed(1)} on ${route.name}.`,
      buttons: [{ label: `Continue at km ${(keep.d / 1000).toFixed(1)}`, value: 'go', cls: 'primary' }, { label: 'From the start', value: 'new' }] });
    if (go === null) return;
    if (go === 'go') opts = { ...opts, at: keep.d }; else { delete state.settings.resume[id]; saveSettings(); }
  }
  session = new RideSession({ route, ghost, ghostName, workout, state, ...opts, onExit: async saved => { session = null; await reload(); if (saved) go('detail', id); else go(state.view === 'detail' ? 'detail' : state.view, id); } });
  await session.start();
}

// ---------------- screenshot seed ----------------
async function seedDemoRides() {
  if (state.rides.some(r => r.routeId === 'demo')) return;
  const t = getDemoRoute().track;
  const mk = (daysAgo, pw) => { const sim = simulateRide(t, pw, state.settings); return { id: uid(), routeId: 'demo', date: Date.now() - daysAgo * 864e5, duration: sim.duration, distance: Math.round(t.length), gain: t.gain, avgPower: pw, maxPower: pw + 140, best5: pw + 22, best20: pw + 6, complete: true, seed: true, samples: sim.samples }; };
  for (const r of [mk(2, 238), mk(9, 226), mk(16, 214), mk(23, 205)]) await db.put('rides', r);
  await reload();
}

boot();

/** route page: the segments of this route with your best time on each (Strava-like) */
function segmentTable(t, rides) {
  const segs = findSegments(t); if (!segs.length) return '';
  const best = segmentBests(rides);
  return `<h2 class="section" style="margin-top:44px">Segments</h2>
    <table class="table segtable"><tr><th class="label"></th><th class="label">Segment</th><th class="label">From km</th><th class="label">Length</th><th class="label">Avg</th><th class="label">Your best</th></tr>
    ${segs.map(s => { const b = best[s.id], k = SEG_KIND[s.kind];
      return `<tr><td class="segk ${s.kind}" title="${k.label}">${k.icon}</td><td>${esc(s.name)}</td><td>${fmtKm(s.from)}</td><td>${s.len >= 1000 ? fmtKm(s.len) + ' km' : Math.round(s.len) + ' m'}</td><td>${fmtNum(s.avg, 1)} %</td><td>${b ? `${fmtTime(b.t)} · ${b.w} W` : '–'}</td></tr>`; }).join('')}
    </table>`;
}
