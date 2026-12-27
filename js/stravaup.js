// Direct upload to Strava through the host (serve.mjs + tools/strava-api.mjs, e.g. the Mac mini link).
// Without that host (zip on localhost without a Strava app set up) the old way stays: save the .tcx and upload by hand.
import { toTCX, stravaExport } from './tcx.js';
import { workoutForStrava, brand } from './workoutlaps.js';

// Whose Strava (owner 27.12.: signed in as somebody else, his ride went to his own Strava): signed in, the connection is the account's and
// lives on the host (tools/strava-owner.mjs), so it changes with the account and is there on every device; this browser keeps a key only
// for riding signed out. A key from before 27.12. stays in that slot; the host accepts it only when it is no account's.
const KEY = 'rf_strava_key';
const getKey = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const acc = () => { try { return JSON.parse(localStorage.getItem('rf_account') || 'null'); } catch { return null; } };
/** the account this browser is signed in with (its name, unique on the host), '' when signed out */
export const stravaWho = () => String(acc()?.name || '').toLowerCase();
const hdr = () => { const t = acc()?.token; return t ? { 'X-RF-Token': t } : { 'X-Strava-Key': getKey() }; };

const PEND = 'rf_strava_claim';
/** the new connection by its one-time code: signed in it becomes the account's, signed out this browser gets the key. true = there */
async function claim(c, who) {
  if (stravaWho() !== who) return false; // somebody else signed in meanwhile: never theirs
  let j; try { j = await (await fetch('/api/strava/claim/' + c, { headers: hdr(), cache: 'no-store' })).json(); } catch { return false; }
  if (j.error) throw new Error(j.error);
  if (j.key && !who) localStorage.setItem(KEY, j.key);
  if (!j.ok && !(j.key && !who)) return false;
  try { const { db } = await import('./db.js'), m = await db.kvGet('stravaImport'); if (m && m.who !== who) await db.kvDel('stravaImport'); } catch {} // the import starts from the beginning, not where another account's Strava had got to
  return true;
}
/** a login that left this page (popup blocked: iPhone after an await, installed home-screen app) comes back through its code */
async function claimPending() {
  let p; try { p = JSON.parse(localStorage.getItem(PEND) || 'null'); } catch {} if (!p) return;
  if (Date.now() - p.t > 15 * 60e3) return localStorage.removeItem(PEND);
  try { if (await claim(p.c, p.who || '')) localStorage.removeItem(PEND); } catch (e) { localStorage.removeItem(PEND); alert(e.message); }
}
export async function stravaStatus() {
  await claimPending();
  try { const r = await fetch('/api/strava/status', { headers: hdr(), cache: 'no-store' }); return r.ok ? await r.json() : { configured: false }; }
  catch { return { configured: false }; }
}

/** opens Strava's login in a popup; resolves true once connected. force = ask Strava again (reconnect for the import permission).
 *  Only ever from a tap on a "Connect" button. A Strava of another RIDEFRAME account says so (alert) and resolves false. */
export function stravaConnect(force = false) {
  const who = stravaWho(), c = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''), url = '/api/strava/connect?claim=' + c + (force ? '&force=1' : '');
  const w = window.open(url, 'strava', 'width=620,height=760');
  if (!w) { try { localStorage.setItem(PEND, JSON.stringify({ c, t: Date.now(), who })); } catch {} location.href = url; return Promise.resolve(false); } // popup blocked: log in in this tab, the connection is fetched by the code when the app is opened again
  return new Promise(res => {
    const t0 = Date.now(); let asking = false, shut = 0;
    const iv = setInterval(async () => { // the installed iPhone app logs in in a separate browser: only the code tells
      if (asking) return; asking = true;
      const end = v => { clearInterval(iv); res(v); };
      try { if (await claim(c, who)) return end(true); } catch (e) { end(false); return alert(e.message); }
      if (w.closed && Date.now() - t0 > 1500 && ++shut > 1) return end(false); // asked once more after it closed
      if (Date.now() - t0 > 5 * 60e3) return end(false);
      asking = false;
    }, 1000);
  });
}
export async function stravaDisconnect() { await fetch('/api/strava/disconnect', { method: 'POST', headers: hdr() }); if (!stravaWho()) try { localStorage.removeItem(KEY); } catch {} }

const paceTxt = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
/** a structured workout ridden on this ride (js/workoutlaps.js): its steps as ridden, the result table and the text; null otherwise.
 *  Rides from before 08.12. keep no steps: their planned ones count only when the saved intervals prove nothing was skipped. */
async function workoutOf(rec) {
  try {
    if (rec.outdoor || rec.sport === 'run' || !rec.workout) return null;
    let def = null;
    if (!rec.wSteps?.length && rec.workoutId && rec.ivs?.length) def = (await import('./workouts.js')).workoutById(rec.workoutId);
    return workoutForStrava(rec, def);
  } catch (e) { console.warn('workout for Strava:', e); return null; }
}
/** { name, description } of an upload (pure, tools/workoutlaps-test.mjs). A structured workout (owner 08.12.): "RIDEFRAME · <its title>"
 *  and its intervals, target against what was ridden, first; every other ride keeps its name, branded once.
 *  27.12. (owner): nothing about ERG, only what was pedalled. */
export function uploadText(rec, name, W = null) {
  const km = (rec.distance / 1000).toFixed(1);
  if (W) return { name: brand(W.title), description: `${W.text}\n\n${km} km · ${rec.gain || 0} m climb\n` + 'Ridden in RIDEFRAME (indoor, virtual route).' };
  return { name: brand(name),
    description: rec.sport === 'run' ? `${km} km · ${rec.gain} m climb${rec.distance > 0 ? ` · avg ${paceTxt(rec.duration / rec.distance * 1000)} /km` : ''}\nRun with RIDEFRAME.` : rec.outdoor ? `${km} km · ${rec.gain} m climb${rec.avgPower ? ` · avg ${rec.avgPower} W` : ''}\nRecorded outdoors with RIDEFRAME.`
      : `${km} km · ${rec.gain} m climb · avg ${rec.avgPower} W\nRidden in RIDEFRAME (indoor, virtual route).` + intervalText(rec) }; /* no image link in the description (Freddy 12.11.: it exposed the Mac mini address) */
}
/** uploads one ride; onState(text) gets progress. Returns the Strava activity URL. */
export async function stravaUpload(rec, name, eleAt, onState = () => {}) {
  onState('Uploading …');
  const W = await workoutOf(rec), r = await fetch('/api/strava/upload', { method: 'POST', headers: { ...hdr(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...uploadText(rec, name, W), tcx: toTCX(rec, W ? W.title : name, eleAt, W ? W.steps : rec.wSteps), external_id: 'rideframe-' + rec.id, outdoor: !!rec.outdoor }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Upload failed');
  onState('Strava is processing the ride …');
  for (let i = 0; i < 40; i++) { // Strava needs a few seconds to process
    await new Promise(r => setTimeout(r, i < 5 ? 1500 : 3000));
    const s = await (await fetch('/api/strava/upload/' + j.id + (rec.outdoor ? '' : '?indoor=1'), { headers: hdr(), cache: 'no-store' })).json().catch(() => ({}));
    const act = s.activity_id_str ?? s.activity_id; // 64-bit ids from June 2027: the string form when sent
    if (act) return 'https://www.strava.com/activities/' + act;
    if (s.error) throw new Error(/duplicate/i.test(s.error) ? 'This ride is already on Strava.' : s.error);
  }
  throw new Error('Strava is not answering. Check your Strava profile in a moment, the ride usually arrives anyway.');
}

/** "Upload to Strava" on a saved ride: connect if needed, upload, show the result; falls back to the file */
export async function stravaButton(btn, rec, name, eleAt) {
  const st = await stravaStatus();
  if (!st.configured) return stravaExport(rec, name, eleAt);
  const label = btn.textContent, set = t => { btn.textContent = t; };
  btn.disabled = true;
  try {
    if (!st.connected) { set('Connecting to Strava …'); if (!(await stravaConnect()) || !(await stravaStatus()).connected) throw new Error('Not connected to Strava.'); }
    const url = await stravaUpload(rec, name, eleAt, set); await keepUrl(rec, url);
    set('Open on Strava ✓'); btn.disabled = false; btn.onclick = () => window.open(url, '_blank');
    window.open(url, '_blank');
  } catch (e) {
    btn.disabled = false; set(label);
    import('./app.js').then(m => m.toast(e.message || String(e), 6000));
  }
}
/** the ride remembers its Strava activity, here and in the account ("On Strava ✓" / "View on Strava" from now on) */
async function keepUrl(rec, url) {
  rec.strava = url;
  try { const { db } = await import('./db.js'), r = await db.get('rides', rec.id); if (!r || r.strava) return; r.strava = url; await db.put('rides', r); (await import('./account.js')).pushRide(r); } catch {}
}

/* ---- the one choice at the end of a ride (owner 27.12.: "you do not always need Strava"): a switch on the finish sheet, remembered per
        account. Nothing is uploaded unless it is on when the rider saves, and Strava's login opens only from its own button. ---- */
/** paints the choice into box: "Upload to Strava" with a switch, or "Connect Strava" while there is no connection; nothing without a
 *  Strava app on the host or offline. S = the page's settings. cls = the row's class. Returns () => is it on (false while not shown). */
export function stravaChoice(box, S, cls = 'prow') {
  if (!box) return () => false;
  const draw = (st, on = null) => {
    if (!st.configured || !box.isConnected) return;
    if (st.connected) {
      box.innerHTML = `<label class="${cls}"><span>Upload to Strava</span><input type="checkbox" class="toggle" id="stvUp"></label>`;
      const c = box.querySelector('input'); c.checked = on ?? choiceOf(S); c.onchange = () => keepChoice(S, c.checked);
    } else {
      box.innerHTML = `<div class="${cls} stvrow"><span>Strava</span><button type="button" class="btn ghost small ksmall" id="stvLink">Connect Strava</button></div>`;
      box.querySelector('button').onclick = async e => { const b = e.currentTarget; b.disabled = true;
        const ok = await stravaConnect(); if (ok) keepChoice(S, true); draw(await stravaStatus(), ok || null); };
    }
  };
  stravaStatus().then(st => draw(st)).catch(() => {});
  return () => !!box.querySelector('#stvUp')?.checked;
}
/** on or off the last time in this account; the first time what "upload automatically" said before 27.12. */
export const choiceOf = S => S?.stravaUp?.who === stravaWho() ? !!S.stravaUp.on : !!S?.autoStrava;
function keepChoice(S, on) {
  const v = S.stravaUp = { who: stravaWho(), on };
  import('./db.js').then(async ({ db }) => { const st = { ...((await db.kvGet('settings').catch(() => null)) || {}), stravaUp: v }; await db.kvSet('settings', st); (await import('./account.js')).settingsChanged(st); }).catch(() => {});
}
/** uploads a ride that was just saved, while the rider goes on; say(text) shows how it goes. Never opens Strava, never throws. */
export async function uploadSaved(rec, name, eleAt = null, say = () => {}) {
  try { const url = await stravaUpload(rec, name, eleAt, say); await keepUrl(rec, url); say('On Strava ✓'); return url; }
  catch (e) { say(e.message || String(e)); return null; }
}

/** the intervals (workout steps or climbs) as lines for the Strava description: name · time · the watts actually ridden (no targets: Freddy 17.11.) */
function intervalText(rec) {
  const iv = rec.ivs; if (!iv?.length) return '';
  const mm = t => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
  return '\n\nIntervals:\n' + iv.map((x, i) => `${i + 1}. ${x.name} · ${mm(x.t)} · avg ${x.w} W${x.hr > 0 ? ` · avg HR ${x.hr}` : ''}`).join('\n'); // what was ridden, never the target
}

/** a strength workout as a manual Strava activity (Krafttraining, no file). Returns the activity URL.
 *  Also any hand-written entry from the Activities page: sportType, distance and its own external id prefix. */
export async function stravaStrength({ id, name, start, dur, description, sportType = 'WeightTraining', distance = 0, prefix = 'rideframe-kraft-' }) {
  const d = new Date(start), p = n => String(n).padStart(2, '0');
  const local = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  const r = await fetch('/api/strava/activity', { method: 'POST', headers: { ...hdr(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, sport_type: sportType, start_date_local: local, elapsed_time: dur, description, distance, external_id: prefix + id }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(/write|scope|permission/i.test(j.error || '') ? 'Strava does not allow creating activities. Please reconnect Strava once.' : j.error || 'Upload failed');
  return 'https://www.strava.com/activities/' + (j.id_str ?? j.id);
}

/** Strava segments for the outdoor map: starred ones + popular ones in bounds [swLat, swLon, neLat, neLon]; [] without Strava */
export async function stravaSegments(bounds, type = 'riding') {
  try { const r = await fetch('/api/strava/segments?type=' + type + '&bounds=' + bounds.map(v => v.toFixed(5)).join(','), { headers: hdr(), cache: 'no-store' }); return r.ok ? (await r.json()).segments || [] : []; }
  catch { return []; }
}

/** one batch of the rider's Strava activities for the import (js/actimport.js): { activities, done, next, rateLimited } or { error, reconnect } */
export async function stravaActivities(after = 0) {
  try { const r = await fetch('/api/strava/activities' + (after ? '?after=' + Math.floor(after) : ''), { headers: hdr(), cache: 'no-store' }), j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error || 'Strava import failed (' + r.status + ').' }; }
  catch { return { error: 'No connection to the server.' }; }
}

/** one segment's PR and KOM/QOM (seconds in komS / qomS) for the live screen; null without Strava or near its limits */
export async function stravaSegment(id) {
  try { const r = await fetch('/api/strava/segment/' + encodeURIComponent(id), { headers: hdr(), cache: 'no-store' }); return r.ok ? await r.json() : null; }
  catch { return null; }
}
/** the rider's Strava routes, 50 a page: { routes: [{ id, name, distance, elevation_gain, type }], more } or { error, reconnect } */
export async function stravaRoutes(page = 1) {
  try { const r = await fetch('/api/strava/routes?page=' + page, { headers: hdr(), cache: 'no-store' }), j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error || 'Strava routes failed (' + r.status + ').' }; }
  catch { return { error: 'No connection to the server.' }; }
}
/** one Strava route as GPX text */
export async function stravaRouteGpx(id) {
  const r = await fetch('/api/strava/routes/' + encodeURIComponent(id) + '.gpx', { headers: hdr(), cache: 'no-store' });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Strava route failed (' + r.status + ').');
  return r.text();
}
