// Player accounts on the host (tools/accounts-api.mjs): name + password + email (16.11.: welcome mail, "Passwort vergessen"), keeps settings (incl. the chosen rider) and all rides.
// Without the host (zip on localhost) this stays invisible and everything lives only in this browser as before.
import { db } from './db.js';
import { me, setMe, keepMe, askForeign } from './owner.js';
import { stampNumbers, mergeNumbers, pickNumbers } from './numbers.js';

let acc = me(), available = null, pushT = 0, pushNow = null;
const signIn = v => { acc = v; setMe(v); }, signOut = () => { acc = null; setMe(null); };

export const account = () => acc;
let warned = ''; // the address the server asked about ("Did you mean …?"); sending it again keeps it
async function api(path, opt = {}) {
  const r = await fetch('/api/account/' + path, { cache: 'no-store', ...opt, headers: { 'Content-Type': 'application/json', 'X-RF-Token': acc?.token || '', ...(opt.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && acc && path !== 'login' && !j.keep) signOut();
  if (!r.ok) throw Object.assign(new Error(j.error || 'Server is not answering'), { code: j.code || '', invite: !!j.invite, suggest: j.suggest || '' });
  return j;
}
export async function accountsAvailable() {
  if (available === null) available = await fetch('/api/account/ping', { cache: 'no-store' }).then(r => r.ok, () => false);
  return available;
}

/** settings + rides both ways; preferServer = right after logging in to an existing account */
export async function syncAccount(state, preferServer = false) {
  if (!acc) return false;
  const me = await api('me');
  if (acc.email !== (me.email || '')) { acc.email = me.email || ''; keepMe(); }
  if (!me.email && !emailAsked) { emailAsked = true; setTimeout(() => emailModal(), 600); } /* accounts from before 16.11.: ask once per visit */
  const localAt = (await db.kvGet('settingsAt').catch(() => 0)) || 0;
  if (me.settings && (preferServer || me.settingsAt > localAt)) {
    if (preferServer) delete state.settings.autoStrava; // the upload choice is this account's own, never the one of who was signed in before
    const own = pickNumbers(state.settings); Object.assign(state.settings, me.settings); if (!preferServer) mergeNumbers(state.settings, own); // FTP, heart rate and weight: the newest value, whichever device it is from (js/numbers.js)
    await db.kvSet('settings', state.settings); await db.kvSet('settingsAt', me.settingsAt); if (!preferServer) await syncNumbers().catch(() => {});
  } else { if (mergeNumbers(state.settings, me.settings)) await db.kvSet('settings', state.settings); await pushSettings(state.settings, localAt || Date.now()); }
  const { ids, rev, gone } = await api('rides'), have = new Set(ids); await dropGone(gone); const local = await db.all('rides'), mine = new Set(local.map(r => r.id));
  const up = local.filter(r => !have.has(r.id)), not = await foreign({ rides: up.map(r => r.id) }).then(f => f.rides);
  if (not.size) await db.disown(not);
  for (const r of up) if (!not.has(r.id)) await pushRide(r);
  for (const id of ids) if (!mine.has(id)) await pullRide(id, rev);
  await pullFixed(rev, mine).catch(() => {});
  await syncKraft().catch(() => {});
  await syncStory(state).catch(() => {}); /* the Wizard points wallet both ways; the leaderboard shows this week's points */
  return true;
}
/** deleted in this account on another device: this one's copy goes too, instead of bringing it back */
async function dropGone(ids) { if (!ids?.length) return 0; const g = new Set(ids); let n = 0; for (const r of await db.all('rides')) if (g.has(r.id)) { await db.del('rides', r.id); n++; } return n; }
/** ids another account has; a host without the question answers with 409 at the push */
const foreign = l => askForeign(l).catch(() => ({ rides: new Set(), kraft: new Set() }));
/** a ride of this account that this page does not see yet: here already for somebody else, or fetched; true = there now */
async function pullRide(id, rev) { if (!rev?.[id] && await db.ownRide(id).catch(() => false)) return true; const r = await api('rides/' + id).catch(() => null); if (!r?.id) return false; await db.put('rides', r); return true; }
async function pushSettings(settings, at) { if (acc) await api('settings', { method: 'PUT', body: JSON.stringify({ settings, at }) }); }

/** call after every local settings change */
export function settingsChanged(settings) {
  const at = Date.now(); db.kvSet('settingsAt', at).catch(() => {});
  if (!acc) return; clearTimeout(pushT); pushNow = () => { clearTimeout(pushT); pushNow = null; return pushSettings(settings, at).catch(() => {}); }; pushT = setTimeout(pushNow, 1500);
}
/** the rider's numbers both ways (js/numbers.js): this device's go up, the newest of both come back. Only the numbers, never the rest of
 *  the settings, so a phone does not push its old settings over the laptop's. Returns the stored settings when they changed, else null. */
export async function syncNumbers({ timeout = 6000 } = {}) {
  if (!acc) return null;
  const st = (await db.kvGet('settings').catch(() => null)) || {}, at = (await db.kvGet('settingsAt').catch(() => 0)) || 0;
  const r = await api('numbers', { method: 'PUT', body: JSON.stringify({ numbers: pickNumbers(st), at }), signal: AbortSignal.timeout?.(timeout) });
  const now = (await db.kvGet('settings').catch(() => null)) || {}; // changed meanwhile: the newer value stays
  if (!mergeNumbers(now, r.numbers, !!r.newer)) return null;
  await db.kvSet('settings', now); return now;
}
/** the one way to change FTP, max / resting heart rate or weight on a phone page: stored here with its time, then sent to the account.
 *  null clears a value (max heart rate back to the measured one). Returns the stored settings. */
export async function saveNumbers(patch) {
  const old = (await db.kvGet('settings').catch(() => null)) || {}, st = { ...old, ...patch };
  for (const k in patch) if (patch[k] == null) delete st[k];
  if (stampNumbers(st, old).length) { await db.kvSet('settings', st).catch(() => {}); syncNumbers().catch(() => {}); } // offline: the next page start sends it
  return st;
}
/** rides corrected on the host (rev = { id: ms }) that this device still has as they were: fetched again, once per correction */
async function pullFixed(rev, mine) {
  const seen = (await db.kvGet('rideFix').catch(() => null)) || {}; let n = 0;
  for (const id in rev || {}) { if (seen[id] === rev[id]) continue; if (mine.has(id)) { const r = await api('rides/' + id).catch(() => null); if (!r?.id) continue; await db.put('rides', r); n++; } seen[id] = rev[id]; }
  if (rev) await db.kvSet('rideFix', seen); return n;
}
/** rides on the host that this device does not have yet (the watch's activities, another phone); before the Strava import */
export async function pullRides() {
  if (!acc) return 0; const { ids, rev, gone } = await api('rides'); let n = await dropGone(gone); const mine = new Set((await db.all('rides')).map(r => r.id)); n += await pullFixed(rev, mine).catch(() => 0);
  for (const id of ids) if (!mine.has(id) && await pullRide(id, rev)) n++;
  return n;
}
/** Strava ids deleted in this account on any device, merged with this device's (actimport.js forget): one list, kept on the host */
export async function syncStravaGone(ids = []) { if (!acc) return ids; return (await api('stravagone', { method: 'PUT', body: JSON.stringify({ ids }) })).ids || ids; }
/** call after a ride was saved locally. Without a connection (Freddy 20.11.: "auch wenn das Internet mal ausfällt") the ride
 *  stays on this device and its id waits in kv 'ridePush'; retryPushes() sends it when the line is back (window 'online', next start). */
export async function pushRide(rec) {
  if (!acc) return;
  try { await api('rides/' + rec.id, { method: 'PUT', body: JSON.stringify(rec) }); await pending(rec.id, false); }
  catch (e) { if (await refused(e, rec.id)) return; await pending(rec.id, true); }
}
/** the host does not take this ride: another account's, or deleted in this one on another device. false = no answer, try again later */
async function refused(e, id) { if (e.code !== 'foreign' && e.code !== 'gone') return false; await pending(id, false); await (e.code === 'gone' ? db.del('rides', id) : db.disown([id])).catch(() => {}); return true; }
const PUSH = 'ridePush';
async function pending(id, add) {
  try { const l = (await db.kvGet(PUSH)) || [], has = l.includes(id);
    if (add && !has) await db.kvSet(PUSH, [...l, id]); else if (!add && has) await db.kvSet(PUSH, l.filter(x => x !== id)); } catch {}
}
/** the rides that did not reach the account yet, once more; returns how many went out */
export async function retryPushes() {
  if (!acc) return 0; let n = 0;
  for (const id of (await db.kvGet(PUSH).catch(() => null)) || []) {
    const rec = await db.get('rides', id).catch(() => null);
    if (!rec) { await pending(id, false); continue; }
    try { await api('rides/' + id, { method: 'PUT', body: JSON.stringify(rec) }); await pending(id, false); n++; }
    catch (e) { if (!await refused(e, id)) break; } // break: still offline, next time
  }
  return n;
}

/** strength workouts (kraft.html) live in kv 'kraft' (newest first); both ways like the rides. Returns the merged list. */
export async function syncKraft() {
  const list = async () => (await db.kvGet('kraft').catch(() => null)) || [], dels = async () => (await db.kvGet('kraftGone').catch(() => null)) || [];
  let local = await list(); if (!acc) return local;
  const started = new Set(local.map(w => w.id)), { ids, gone: far } = await api('kraft'), have = new Set(ids), gone = new Set(await dels()), away = new Set(far || []); // away: deleted on another device
  const not = (await foreign({ kraft: local.filter(w => !have.has(w.id)).map(w => w.id) })).kraft; local = local.filter(w => !not.has(w.id) && !away.has(w.id)); // another account's: its own list has them
  for (const w of local) if (!have.has(w.id)) await pushKraft(w);
  const done = new Set(); for (const id of gone) if (!have.has(id) || await api('kraft/' + id, { method: 'DELETE' }).then(() => true, () => false)) done.add(id);
  const mine = new Set(local.map(w => w.id)); for (const id of ids) if (!mine.has(id) && !gone.has(id)) { const w = await api('kraft/' + id).catch(() => null); if (w?.id) local.push(w); }
  // what this device saved, changed or deleted while the host was answering stays as it is now
  const now = await list(), cur = new Map(now.map(w => [w.id, w])), late = new Set(await dels());
  local = [...local.filter(w => !late.has(w.id) && (cur.has(w.id) || !started.has(w.id))).map(w => cur.get(w.id) || w), ...now.filter(w => !started.has(w.id) && !local.some(x => x.id === w.id))];
  local.sort((a, b) => b.date - a.date); await db.kvSet('kraft', local); await db.kvSet('kraftGone', [...late].filter(id => !done.has(id)));
  return local;
}
export async function pushKraft(w) { if (acc) await api('kraft/' + w.id, { method: 'PUT', body: JSON.stringify(w) }).catch(() => {}); }
export async function deleteKraftRemote(id) { if (acc) await api('kraft/' + id, { method: 'DELETE' }); }

/** this week's Wizard points (the leaderboard), the wallet and the worn shop items (a new device gets them back) */
export async function pushStory(L) {
  if (!acc || !L?.week || L.wp?.grant != null) return; // the ?wp test hook never reaches the account
  const { equipOf } = await import('./shop.js'), look = (await db.kvGet('settings').catch(() => null))?.look;
  const wallet = L.wp ? { earned: L.wp.earned, spent: L.wp.spent, owned: L.wp.owned, credited: L.wp.credited } : undefined;
  await api('story', { method: 'PUT', body: JSON.stringify({ week: L.week, pts: L.pts, wp: L.weekWp || 0, wallet, equip: equipOf(look) }) }).catch(() => {});
}
/** the wallet from the server merged into this device's ledger (max earned, max spent, union owned); on a device that owned
 *  nothing yet, the worn shop items come back onto the rider. Then, and only when the account answered (so what other devices already
 *  credited is known), the recorded rides on this device are paid (js/wizpoints.js creditActivities); the page shows event 'rf-points'. */
async function syncStory(state) {
  const [{ loadLedger }, { mergeWallet, creditActivities }, { applyEquip, equipOf }] = await Promise.all([import('./story.js'), import('./wizpoints.js'), import('./shop.js')]);
  const L = await loadLedger(), s = await api('story').catch(() => null);
  if (s?.wallet) {
    const had = L.wp.owned.length, m = mergeWallet(L.wp, s.wallet); delete L.wp.credited; Object.assign(L.wp, m);
    if (s.week === L.week && +s.wp > (L.weekWp || 0)) L.weekWp = +s.wp;
    await db.kvSet('story', L.wp.grant != null ? { ...L, wp: { ...m } } : L);
    const look = state.settings.look;
    if (!had && s.equip && look && !Object.keys(equipOf(look)).length) { const nl = applyEquip(look, s.equip, L.wp); if (JSON.stringify(nl) !== JSON.stringify(look)) { state.settings.look = nl; await db.kvSet('settings', state.settings); } }
  }
  let paid = [];
  if (s && L.wp.grant == null) {
    paid = creditActivities(L, await db.all('rides').catch(() => []), { ftp: +state.settings.ftp || 0 });
    await db.kvSet('story', L);
  }
  await pushStory(L);
  if (paid.length) window.dispatchEvent(new CustomEvent('rf-points', { detail: paid }));
}
let pointsRun = null;
/** the phone's start page after pullRides: the wallet both ways and new recorded rides paid, one run at a time */
export function syncPoints() {
  if (!acc) return Promise.resolve();
  return pointsRun ||= (async () => syncStory({ settings: (await db.kvGet('settings').catch(() => null)) || {} }))().finally(() => { pointsRun = null; });
}
/** weekly leaderboard of all accounts on this host (null without an account) */
export async function loadBoard() { return acc ? api('board').catch(() => null) : null; }

/** another player's profile (look, totals, last rides) */
/** everyone's best segment times on a route: { segs: { id: [{ name, t, w }] }, me } */
export async function loadSegBoard(routeId) { return acc ? api('segs/' + encodeURIComponent(routeId)).catch(() => null) : null; }
export const loadProfile = key => api('profile/' + encodeURIComponent(key));
/** delete one of my rides on the host too (otherwise the next sync brings it back) */
export async function deleteRideRemote(id) { if (acc) await api('rides/' + id, { method: 'DELETE' }); }

/** wish list of all players on this host: list / add / +1 / delete / status (Freddy) */
export const wishApi = {
  list: () => api('wishes'),
  add: text => api('wishes', { method: 'POST', body: JSON.stringify({ text }) }),
  vote: id => api(`wishes/${id}/vote`, { method: 'POST' }),
  del: id => api(`wishes/${id}`, { method: 'DELETE' }),
  set: (id, status, note) => api(`wishes/${id}`, { method: 'PUT', body: JSON.stringify({ status, note }) }),
};

let emailAsked = false;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** signed in, out or as somebody else: the page starts again, so nothing of the one before stays in it (27.12.). Pages with a draft in
 *  memory drop it on 'rf-account' (js/kraft.js), it is stored already */
const switched = () => { dispatchEvent(new Event('rf-account')); location.reload(); };
/** the browser's own data of the account that just signed in, instead of what the page showed before */
async function enter(state, login) {
  const { fresh } = await db.claim(), st = state.settings;
  for (const k of Object.keys(st)) delete st[k];
  Object.assign(st, state.defaults, await db.kvGet('settings').catch(() => null));
  await syncAccount(state, login && fresh);
}
/** login / register / logout dialog; resolves when closed without a change. After signing in or out the page loads again. */
export function accountModal(state, { first = false } = {}) {
  return new Promise(done => {
    const m = document.createElement('div'); m.className = 'modal';
    const close = () => { m.remove(); done(); };
    if (acc) {
      m.innerHTML = `<div class="box"><div class="label">Account</div><h2 class="display">${esc(acc.name)}</h2>
        <p>Your rides, settings and rider are saved on the server. On another device just sign in with name (or email) and password.</p>
        <p style="margin-top:8px">Email: <b>${acc.email ? esc(acc.email) : 'none yet'}</b> · <button class="btn ghost small" id="aMail">${acc.email ? 'Change' : 'Add'}</button></p>
        <div id="aDelBox" hidden style="margin-top:12px"><p>Your account, all rides, settings and bet points are deleted for good, on the server and on this device. For safety, your password:</p>
          <div class="field"><div style="min-width:90px">Password</div><input type="password" id="aDelPw" autocomplete="current-password"></div>
          <p id="aErr" style="color:var(--accent);min-height:20px;margin-top:8px"></p></div>
        <div class="actions"><button class="btn ghost" id="aDel" style="margin-right:auto">Delete account</button><button class="btn ghost" id="aOut">Sign out</button><button class="btn" id="aOk">Done</button></div></div>`;
      document.body.append(m);
      m.querySelector('#aOk').onclick = close;
      m.querySelector('#aMail').onclick = () => { close(); emailModal(); };
      m.querySelector('#aDel').onclick = async () => {
        const box = m.querySelector('#aDelBox'); if (box.hidden) { box.hidden = false; m.querySelector('#aDel').textContent = 'Delete for good'; m.querySelector('#aDelPw').focus(); return; }
        try { await api('delete', { method: 'POST', body: JSON.stringify({ password: m.querySelector('#aDelPw').value }) }); }
        catch (e) { m.querySelector('#aErr').textContent = e.message; return; }
        clearTimeout(pushT); await db.leave().catch(() => {}); await db.forget().catch(() => {}); signOut(); switched();
      };
      m.querySelector('#aOut').onclick = async () => { await pushNow?.(); await db.leave().catch(() => {}); await api('logout', { method: 'POST' }).catch(() => {}); signOut(); switched(); };
      return;
    }
    const F = (id, label, type, extra = '') => `<div class="field" data-f="${id}"><div style="min-width:110px">${label}</div><input type="${type}" id="${id}" ${extra}></div>`;
    m.innerHTML = `<div class="box"><div class="label">${first ? 'Welcome' : 'Account'}</div><h2 class="display" id="aH">Sign in</h2>
      <p id="aTxt"></p>
      <div class="form">
        ${F('aName', 'Name', 'text', 'maxlength="60" autocomplete="username" autocapitalize="off" spellcheck="false"')}
        ${F('aMailIn', 'Email', 'email', 'maxlength="200" autocomplete="email" autocapitalize="off" spellcheck="false" inputmode="email"')}
        ${F('aPw', 'Password', 'password', 'autocomplete="current-password"')}
        ${F('aPw2', 'Repeat', 'password', 'autocomplete="new-password"')}
        <div class="field" id="aInvRow" hidden><div style="min-width:110px">Invitation</div><input type="text" id="aInv" maxlength="60" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Code from Freddy"></div>
      </div>
      <p style="margin-top:8px"><button class="btn ghost small" id="aForgot">Forgot password?</button></p>
      <p id="aErr" style="color:var(--accent);min-height:20px;margin-top:10px"></p>
      <div class="actions"><button class="btn ghost" id="aSkip" style="margin-right:auto">${first ? 'Continue without account' : 'Cancel'}</button><button class="btn ghost" id="aSwitch"></button><button class="btn" id="aGo"></button></div></div>`;
    document.body.append(m);
    const $ = s => m.querySelector(s), err = t => { $('#aErr').textContent = t; };
    let mode = 'login';
    const show = md => { mode = md; err('');
      const vis = { login: ['aName', 'aPw'], register: ['aName', 'aMailIn', 'aPw', 'aPw2'], forgot: ['aMailIn'] }[md];
      m.querySelectorAll('[data-f]').forEach(f => f.hidden = !vis.includes(f.dataset.f));
      $('#aH').textContent = { login: 'Sign in', register: 'New account', forgot: 'Forgot password' }[md];
      $('#aTxt').textContent = { login: 'With name or email and password. Then your rides, settings and rider are saved, on other devices too.',
        register: 'Name (others see it on the leaderboard), your email (only for “Forgot password”, never shown) and a password of at least 6 characters.',
        forgot: 'Enter the email of your account. You will get a link to set a new password.' }[md];
      $('[data-f="aName"] div').textContent = md === 'login' ? 'Name / email' : 'Name';
      $('#aPw').autocomplete = md === 'register' ? 'new-password' : 'current-password';
      $('#aForgot').hidden = md !== 'login';
      $('#aSwitch').textContent = md === 'login' ? 'New account' : 'Back to sign in';
      $('#aGo').textContent = { login: 'Sign in', register: 'Create account', forgot: 'Send link' }[md];
      (md === 'forgot' ? $('#aMailIn') : $('#aName')).focus(); };
    show('login');
    $('#aSkip').onclick = close;
    $('#aSwitch').onclick = () => show(mode === 'login' ? 'register' : 'login');
    $('#aForgot').onclick = () => { const v = $('#aName').value.trim(); if (v.includes('@')) $('#aMailIn').value = v; show('forgot'); };
    const busy = on => m.querySelectorAll('button').forEach(b => b.disabled = on);
    const go = async () => {
      const name = $('#aName').value.trim(), email = $('#aMailIn').value.trim(), password = $('#aPw').value, password2 = $('#aPw2').value;
      if (mode === 'forgot') {
        if (!email.includes('@')) return err('Please enter your email address.');
        busy(true); err('Sending …');
        try { const j = await api('forgot', { method: 'POST', body: JSON.stringify({ email }) }); busy(false);
          err(j.mail ? 'If there is an account with this email, the link is on its way. Check your spam folder too.' : 'Mail is not set up on this server yet. Please ask Freddy.'); }
        catch (e) { busy(false); err(e.message); } return;
      }
      if (!name || !password) return err(mode === 'login' ? 'Please enter name (or email) and password.' : 'Please enter name and password.');
      if (mode === 'register') { if (!email.includes('@')) return err('Please enter your email address.'); if (password.length < 6) return err('Password: at least 6 characters.'); if (password !== password2) return err('The two passwords do not match.'); }
      busy(true); err(mode === 'register' ? 'Creating account …' : 'Signing in …');
      try {
        const j = await api(mode, { method: 'POST', body: JSON.stringify({ name, password, ...(mode === 'register' ? { email, password2, mailSure: warned === email.toLowerCase() ? warned : undefined } : {}), invite: $('#aInv').value.trim() || undefined }) });
        clearTimeout(pushT); signIn({ token: j.token, name: j.name }); emailAsked = true; // the page asks after it has loaded again
        err('Syncing rides …');
        await enter(state, mode === 'login').catch(e => console.warn('sync:', e)); // no line: the next start goes on
        switched();
      } catch (e) { err(e.message); busy(false); if (e.suggest) warned = email.toLowerCase(); // a mistyped provider: asked once, the same address again goes through
        if (e.invite) { $('#aInvRow').hidden = false; $('#aInv').focus(); } } // this host only takes new riders with an invitation code
    };
    $('#aGo').onclick = go; // (warned: see the catch above)
    m.querySelectorAll('input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') go(); });
  });
}

/** add / change the email of the signed-in account (accounts from before 16.11. have none) */
export function emailModal() {
  if (!acc || document.querySelector('#eMailBox')) return;
  const m = document.createElement('div'); m.className = 'modal'; m.id = 'eMailBox';
  m.innerHTML = `<div class="box"><div class="label">Account · ${esc(acc.name)}</div><h2 class="display">${acc.email ? 'Change' : 'Add'} email</h2>
    <p>${acc.email ? '' : 'New: with your email you can reset your password if you forget it. It is never shown. '}For safety we need your password once.</p>
    <div class="form"><div class="field"><div style="min-width:110px">Email</div><input type="email" id="eMail" maxlength="200" autocomplete="email" autocapitalize="off" spellcheck="false" inputmode="email" value="${esc(acc.email || '')}"></div>
      <div class="field"><div style="min-width:110px">Password</div><input type="password" id="ePw" autocomplete="current-password"></div></div>
    <p id="eErr" style="color:var(--accent);min-height:20px;margin-top:10px"></p>
    <div class="actions"><button class="btn ghost" id="eLater" style="margin-right:auto">${acc.email ? 'Cancel' : 'Later'}</button><button class="btn" id="eSave">Save</button></div></div>`;
  document.body.append(m);
  const $ = s => m.querySelector(s); $('#eMail').focus();
  $('#eLater').onclick = () => m.remove();
  const save = async () => {
    const email = $('#eMail').value.trim(); if (!email.includes('@')) { $('#eErr').textContent = 'Please enter a valid email address.'; return; }
    $('#eSave').disabled = true;
    try { const j = await api('email', { method: 'PUT', body: JSON.stringify({ email, password: $('#ePw').value, mailSure: warned === email.toLowerCase() ? warned : undefined }) }); acc.email = j.email; keepMe(); m.remove(); }
    catch (e) { $('#eErr').textContent = e.message; $('#eSave').disabled = false; if (e.suggest) warned = email.toLowerCase(); }
  };
  $('#eSave').onclick = save; m.querySelectorAll('input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') save(); });
}
