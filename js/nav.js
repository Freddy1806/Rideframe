// Bottom navigation of the phone app and its two fixed corners (29.12., owner: "so unübersichtlich … unlogisch", he could not find
// where a plain indoor ride starts). One place for each thing:
//   bar:      Today · Workouts · START · Activities · Body      START in the middle is the one way into every recording page
//   top right: the rider's picture = Profile (my numbers, settings, account); no gear and no name pill on the tab pages any more
// Before: the five ways to start were a row of small icons on Today, half under this bar; Profile was a tab AND a pill AND a gear.
// Not on the recording pages (outdoor, pure, kraft): there the back arrow stays, so a tap cannot leave a running session.
import { icon, MODES } from './theme.js';
import { db } from './db.js';
import { esc } from './util.js';

// Stats lives under Activities (its button in the feed's header), the old Training page is Workouts, Profile hangs on the picture.
const ITEMS = [['home', 'handy.html', 'home', 'Today'], ['workouts', 'workouts.html', 'trainer', 'Workouts'], ['start'], ['feed', 'aktivitaeten.html', 'list', 'Activities'], ['body', 'body.html', 'body', 'Body']];
const ALIAS = { stats: 'feed', training: 'workouts' };
const PLAY = '<svg class="bplay" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z" fill="currentColor"/></svg>';
/** puts the bar at the end of <body> (outside the page root, so re-renders keep it) and marks the body for the bottom padding */
export function nav(active) {
  active = ALIAS[active] || active;
  document.querySelector('.bnav')?.remove();
  const n = document.createElement('nav'); n.className = 'bnav'; n.setAttribute('aria-label', 'Main');
  n.innerHTML = ITEMS.map(([k, href, ic, label]) => k === 'start' ? `<button type="button" class="bstart" id="navStart" aria-haspopup="dialog"><i>${PLAY}</i><span>Start</span></button>`
    : `<a href="${href}" class="${k === active ? 'on' : ''}"${k === active ? ' aria-current="page"' : ''}>${icon(ic, 'bico')}<span>${label}</span></a>`).join('');
  document.body.append(n); document.body.classList.add('hasnav');
  n.querySelector('#navStart').onclick = () => openStart();
  lookLaptop();
  return n;
}

/* ---- the laptop's remote (02.01., owner: "ein bisschen präsenter … irgendwie so in den Settings versteckt") ----
   Two ways in, none in the Settings any more: a row in the Start window, always there, and a bar right above this one on every
   tab page as long as RIDEFRAME is open on a computer of the same account. */
const REMOTE = 'remote.html?auto';
const RICO = '<svg class="SIZE" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="6.5" y="2.5" width="11" height="19" rx="3"/><circle cx="12" cy="9" r="2.6"/><path d="M10 15.5h4M10 18.2h4" stroke-linecap="round"/></svg>';
let deskT = 0;
function deskBar(desks) {
  const old = document.getElementById('navDesk'); document.body.classList.toggle('hasdesk', !!desks.length);
  if (!desks.length) return void old?.remove();
  const a = old || document.createElement('a'), t = desks.length === 1 ? desks[0].label : `${desks.length} computers`;
  if (!old) { a.id = 'navDesk'; a.className = 'bdesk'; a.href = REMOTE; a.innerHTML = `${RICO.replace('SIZE', 'bdi')}<span><b>Remote</b><small></small></span><i aria-hidden="true">›</i>`; document.body.append(a); }
  a.querySelector('small').textContent = `${t} is open`.replace(/(computers) is/, '$1 are');
}
async function lookLaptop() {
  clearTimeout(deskT); const a = who(); // a phone or tablet only: a laptop showing these pages is not its own remote
  if (!a?.token || !matchMedia('(pointer: coarse)').matches) return deskBar([]);
  deskT = setTimeout(lookLaptop, 30000); if (document.visibilityState !== 'visible') return;
  try { const r = await fetch('/api/remote/mine', { cache: 'no-store', headers: { 'X-RF-Token': a.token } }); if (r.ok) deskBar((await r.json()).desks || []); else if (r.status === 401) deskBar([]); } catch {}
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && document.querySelector('.bnav')) lookLaptop(); });

/* ---- top right: the rider ---- */
const who = () => { try { return JSON.parse(localStorage.getItem('rf_account') || 'null'); } catch { return null; } };
let pic = null;
const face = a => pic ? `<img src="${pic}" alt="">` : `<span>${esc(String(a.name || '?').trim().slice(0, 1).toUpperCase())}</span>`;
/** the header's right corner on every tab page: signed in the picture (→ Profile), signed out "Sign in" (the account window) */
export function me() {
  const a = who();
  return a?.token ? `<a class="pme" id="hMe" href="profil.html" title="Profile" aria-label="Profile">${face(a)}</a>` : '<button type="button" class="ppill" id="hAcc" data-signin><i></i><span class="pname">Sign in</span></button>';
}
if (typeof document !== 'undefined') db.kvGet('profilePic').then(p => { if (!p) return; pic = p; const a = who(); if (a?.token) document.querySelectorAll('.pme').forEach(e => { e.innerHTML = face(a); }); }).catch(() => {});
export async function signIn() { const S = (await db.kvGet('settings').catch(() => null)) || {}; const a = await import('./account.js'); return a.accountModal({ settings: S }); }
if (typeof addEventListener === 'function') addEventListener('click', e => { if (e.target.closest?.('[data-signin]')) signIn(); });

/* ---- START: every recording page, and logging something that is already over ---- */
const GO = [['trainer', 'pure.html?ride'], ['world', MODES.world.href], ['ride', MODES.ride.href], ['run', MODES.run.href], ['kraft', MODES.kraft.href]];
export async function openStart() {
  if (document.getElementById('navSheet')) return;
  const S = (await db.kvGet('settings').catch(() => null)) || {};
  const s = document.createElement('div'); s.className = 'psheet'; s.id = 'navSheet'; document.body.append(s);
  const col = m => S.oneColor === true ? '--c:var(--accent)' : `--c:${MODES[m].color};--cl:${MODES[m].light}`;
  s.innerHTML = `<div class="psheetin nvs" role="dialog" aria-modal="true" aria-labelledby="nvT">
      <div class="nvh"><button type="button" class="pback" id="nvX" aria-label="Back">‹</button><h2 id="nvT">Start</h2></div>
      <div class="nvl">${GO.map(([m, href]) => `<a class="nvr" href="${href}" data-m="${m}" style="${col(m)}">${icon(m, 'nvi')}<b>${MODES[m].name}</b><i aria-hidden="true">›</i></a>`).join('')}<a class="nvr" href="${REMOTE}" id="nvRemote" style="--c:#ff5a1f;--cl:#e04a12">${RICO.replace('SIZE', 'nvi')}<b>Remote for the laptop</b><i aria-hidden="true">›</i></a></div>
      <div class="nvpast"><button type="button" id="nvAdd">${icon('plus', 'nvsi')}Add past activity</button><button type="button" id="nvFile">${icon('other', 'nvsi')}Import file</button></div></div>`;
  const close = () => s.remove();
  s.onclick = e => { if (e.target === s) close(); }; s.querySelector('#nvX').onclick = close;
  // loaded up front: "Import file" has to open the file picker inside the tap
  const A = Promise.all([import('./addact.js'), import('./feed.js').then(f => f.loadActs())]).catch(() => null);
  const add = file => async () => { const r = await A; if (!r) return; close();
    r[0].addSheet({ acts: r[1].acts, file, onSaved: (rec, t) => { if (dispatchEvent(new CustomEvent('rf-added', { detail: { rec, t }, cancelable: true }))) location.href = 'aktivitaeten.html'; }, // the feed shows it in place (js/feed.js), every other page goes there
      onSent: () => dispatchEvent(new Event('rf-sent')) }); };
  s.querySelector('#nvAdd').onclick = add(false); s.querySelector('#nvFile').onclick = add(true);
}
