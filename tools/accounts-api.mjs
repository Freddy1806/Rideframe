// Simple player accounts, served by serve.mjs under /api/account/* (only where RIDEFRAME is hosted, e.g. the Mac mini).
// Name + password, and since 16.11. an email address (Freddy: welcome mail, "Passwort vergessen"). Names and emails are unique (case-insensitive).
// Stored in <data>/accounts.json; each account's rides in <data>/users/<id>/rides/<rideId>.json, settings (incl. the chosen rider) in settings.json.
import { readFile, writeFile, mkdir, readdir, unlink, stat, rm, rename } from 'node:fs/promises';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { sendMail, welcomeMail, resetMail, mailConfig } from './mailer.mjs';
import { mailTypo } from './mailtypo.mjs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { mergeWallet, cleanWallet } from '../js/wizpoints.js';
import { itemFor } from '../js/shop.js';
import { keepHome } from '../js/cardlayout.js';
import { mergeNumbers, pickNumbers } from '../js/numbers.js';
import { foreignIds } from './foreign.mjs';
/** a whole-settings upload never takes a newer card layout or newer rider numbers (FTP, heart rate, weight) back */
const keepNewer = (incoming, stored) => { const s = keepHome(incoming, stored); mergeNumbers(s, stored); return s; };

const DATA = process.env.RIDEFRAME_DATA || join(homedir(), 'RIDEFRAME_data');
const ACC = join(DATA, 'accounts.json');
const readJSON = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
// written to a temp file first and then swapped in, so a crash mid-write never leaves a half accounts.json; readable by the host user only
const writeJSON = async (f, o) => { await mkdir(join(f, '..'), { recursive: true, mode: 0o700 }); const t = `${f}.${randomBytes(4).toString('hex')}.tmp`; await writeFile(t, JSON.stringify(o), { mode: 0o600 }); await rename(t, f); };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); return true; };
async function body(req, max = 20e6) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Error('too large'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}
const hash = (pw, salt) => scryptSync(String(pw), salt, 32).toString('hex');
const userDir = id => join(DATA, 'users', id);
let lock = Promise.resolve(); // serialise writes to accounts.json
function withAcc(fn) {
  const run = lock.then(async () => fn(await readJSON(ACC, { users: {}, tokens: {} })));
  lock = run.catch(() => {}); return run;
}

/* ---- brakes for the public link: nobody tries passwords or creates accounts without end ---- */
const TOKEN_DAYS = 180, MAX_FILES = 5000, MAX_BYTES = 600e6; // 600 MB of rides per account // a login lasts half a year per device; rides / strength sessions per account
const hits = new Map(); // key -> [timestamps]
function limited(key, max, ms) { // true = over the limit (and counts this try)
  const now = Date.now(), l = (hits.get(key) || []).filter(t => now - t < ms);
  if (l.length >= max) { hits.set(key, l); return true; }
  l.push(now); hits.set(key, l);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < 36e5)) hits.delete(k);
  return false;
}
const clientIp = req => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim().slice(0, 60);
const FOREIGN = { error: 'This belongs to another account.', code: 'foreign' };
const count = async d => (await readdir(d).catch(() => [])).length;
/** room left for one more file in this folder? (number of files and their size together) */
async function full(d) {
  const fs = await readdir(d).catch(() => []); if (fs.length >= MAX_FILES) return true;
  let n = 0; for (const f of fs) { n += (await stat(join(d, f)).catch(() => null))?.size || 0; if (n > MAX_BYTES) return true; }
  return false;
}
/* invitation code (optional): one line in <data>/invite.txt or RIDEFRAME_INVITE. Set = only people who know it can create an account; logins are never affected. */
const inviteCode = async () => (process.env.RIDEFRAME_INVITE || await readFile(join(DATA, 'invite.txt'), 'utf8').catch(() => '')).trim();
const sameText = (a, b) => { const x = Buffer.from(String(a).trim().toLowerCase()), y = Buffer.from(String(b).trim().toLowerCase()); return x.length === y.length && timingSafeEqual(x, y); };

async function login(a, u) {
  const old = Date.now() - TOKEN_DAYS * 864e5; for (const [k, v] of Object.entries(a.tokens)) if (!(v.at > old)) delete a.tokens[k];
  const token = randomBytes(24).toString('hex'); a.tokens[token] = { key: u.name.toLowerCase(), at: Date.now() };
  await writeJSON(ACC, a); return token;
}

/* ---- email (16.11.): login with name or email, welcome mail, password reset by mail ---- */
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const normMail = e => String(e || '').trim().toLowerCase();
const byMail = (a, e) => e ? Object.entries(a.users).find(([, u]) => u.email === e) || null : null;
const sha = t => createHash('sha256').update(String(t)).digest('hex');
const baseUrl = async req => (await mailConfig())?.base || `https://${String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim()}`;
const mailLater = (to, [subject, text, html]) => { sendMail(to, subject, text, html).catch(e => console.warn('Mail an', to, 'ging nicht:', e.message)); };
const setPw = (u, pw) => { u.salt = randomBytes(12).toString('hex'); u.hash = hash(pw, u.salt); };

/* the week starts Monday 00:00 local time (same key as js/story.js weekKey) */
const monday = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
const weekKey = () => { const d = monday(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let boardCache = null, boardGen = 0; // { at, week, rows } – rebuilt at most every 30 s; boardGen counts changes so a slow rebuild never caches stale rows
const sums = new Map(); /* file -> { m: mtime, date, km, hm } so a rebuild never re-parses big ride files */
/** what the leaderboard and profiles need of a ride (never the samples) */
const summary = (m, r) => ({ ...summary0(m, r), segs: Array.isArray(r?.segs) ? r.segs.slice(0, 300).map(e => ({ id: String(e?.id || '').slice(0, 40), t: +e?.t || 0, w: Math.round(+e?.w || 0) })).filter(e => e.id && e.t > 0) : undefined });
/* demo: also the other sports (ice skating, yoga … imported from Strava or entered by hand): they stay out of the ride leaderboard and profile like the seeded example rides (seed). Real rides on Passo Demo count (25.12.: a 2 h ride was missing in the connector) */
const summary0 = (m, r) => ({ m, id: r?.id, date: +r?.date || 0, km: (+r?.distance || 0) / 1000, hm: +r?.gain || 0, seed: !!r?.seed, demo: !!r?.seed || (!!r?.sportType && !/(Ride|Run)$|^(Velomobile|Handcycle)$/.test(r.sportType)), routeId: r?.routeId || '', routeName: r?.routeName || '', workout: r?.workout || '', dur: +r?.duration || 0, pw: +r?.avgPower || 0, complete: !!r?.complete });
/** a player's profile for everyone on this host: look, totals, the last 40 rides */
/** segment times of everyone on this host for one route: { segId: [{ name, t, w }] } best per player, fastest first */
async function segBoard(a, routeId) {
  const out = {};
  for (const u of Object.values(a.users)) {
    const rd = join(userDir(u.id), 'rides'), best = {};
    for (const f of (await readdir(rd).catch(() => [])).filter(x => x.endsWith('.json'))) {
      const fp = join(rd, f), st = await stat(fp).catch(() => null); if (!st) continue;
      let c = sums.get(fp); if (!c || c.m !== st.mtimeMs) { c = summary(st.mtimeMs, await readJSON(fp, null)); sums.set(fp, c); }
      if (c.routeId !== routeId || !c.segs) continue;
      for (const e of c.segs) if (!best[e.id] || e.t < best[e.id].t) best[e.id] = e;
    }
    for (const [id, e] of Object.entries(best)) (out[id] ||= []).push({ name: u.name, t: Math.round(e.t * 10) / 10, w: e.w });
  }
  for (const id in out) out[id].sort((x, y) => x.t - y.t);
  return out;
}
async function profile(u) {
  const rd = join(userDir(u.id), 'rides'), rides = [];
  for (const f of (await readdir(rd).catch(() => [])).filter(x => x.endsWith('.json'))) {
    const fp = join(rd, f), st = await stat(fp).catch(() => null); if (!st) continue;
    let c = sums.get(fp); if (!c || c.m !== st.mtimeMs) { c = summary(st.mtimeMs, await readJSON(fp, null)); sums.set(fp, c); }
    if (!c.demo && c.date) rides.push(c);
  }
  rides.sort((a, b) => b.date - a.date);
  const look = (await readJSON(join(userDir(u.id), 'settings.json'), null))?.settings?.look || null;
  const tot = rides.reduce((t, r) => ({ km: t.km + r.km, hm: t.hm + r.hm, dur: t.dur + r.dur }), { km: 0, hm: 0, dur: 0 });
  return { name: u.name, since: u.created || 0, look, count: rides.length, km: Math.round(tot.km * 10) / 10, hm: Math.round(tot.hm), dur: Math.round(tot.dur),
    rides: rides.slice(0, 40).map(({ m, demo, seed, segs, ...r }) => ({ ...r, km: Math.round(r.km * 10) / 10, hm: Math.round(r.hm) })) };
}

/** this week's Wizard points of a story file (old clients sent the three-figure points: their sum stands in) */
const weekWp = (s, wk) => !s || s.week !== wk ? null : Number.isFinite(+s.wp) ? +s.wp : Math.round((+s.pts?.wizard || 0) + (+s.pts?.king || 0) + (+s.pts?.devil || 0));
/** the worn shop items a client sends: only known shop values, { key: value } */
const cleanEquip = e => Object.fromEntries(Object.entries(e && typeof e === 'object' ? e : {}).filter(([k, v]) => typeof v === 'string' && itemFor(k, v)).slice(0, 12));
/** weekly leaderboard of every account on this host: km, Hm, minutes, ride days and this week's Wizard points */
async function board(a) {
  const wk = weekKey();
  if (boardCache && boardCache.week === wk && Date.now() - boardCache.at < 30e3) return boardCache.rows;
  const since = monday().getTime(), rows = [], gen = boardGen;
  for (const u of Object.values(a.users || {})) {
    const dir = userDir(u.id), rd = join(dir, 'rides'); let km = 0, hm = 0; const days = new Set();
    for (const f of (await readdir(rd).catch(() => [])).filter(x => x.endsWith('.json'))) {
      const fp = join(rd, f), st = await stat(fp).catch(() => null); if (!st || st.mtimeMs < since) continue; /* old files are never this week's rides */
      let c = sums.get(fp);
      if (!c || c.m !== st.mtimeMs) { const r = await readJSON(fp, null); c = summary(st.mtimeMs, r); sums.set(fp, c); }
      if (!(c.date >= since) || c.demo) continue;
      km += c.km; hm += c.hm; days.add(new Date(c.date).toDateString());
    }
    const s = await readJSON(join(dir, 'story.json'), null), look = (await readJSON(join(dir, 'settings.json'), null))?.settings?.look || null;
    rows.push({ name: u.name, key: u.name.toLowerCase(), look, km: Math.round(km * 10) / 10, hm: Math.round(hm), days: days.size, wp: weekWp(s, wk) });
  }
  rows.sort((x, y) => y.km - x.km || y.hm - x.hm);
  if (gen === boardGen) boardCache = { at: Date.now(), week: wk, rows }; return rows;
}

/* ---- Strava ids deleted in this account (23.11.): one list for every device and the server's background import ---- */
const sidIn = r => r?.stravaId ? String(r.stravaId) : (String(r?.strava || '').match(/activities\/(\d+)/) || [])[1] || ''; // = actimport.js sidOf
const goneFile = dir => join(dir, 'strava-gone.json');
const goneOf = async dir => { const g = await readJSON(goneFile(dir), null); return Array.isArray(g?.ids) ? g.ids : []; };
let glock = Promise.resolve();
/** adds Strava ids (digits only) to the account's list; returns the whole list (the newest 5000) */
function noteGone(dir, ids, device = false) { // device: a browser sent its whole list (PUT): from then on the background import may run (tools/strava-auto.mjs)
  const run = glock.then(async () => { const add = ids.map(String).filter(x => /^\d{1,20}$/.test(x)), f = await readJSON(goneFile(dir), null), old = await goneOf(dir), have = new Set(old);
    if (!add.some(x => !have.has(x)) && (!device || f?.synced)) return old;
    const l = [...old, ...add.filter(x => !have.has(x) && have.add(x))].slice(-5000); await writeJSON(goneFile(dir), { ids: l, synced: !!(f?.synced || device) }); return l; });
  glock = run.catch(() => {}); return run;
}
/** the account behind a phone login token (X-RF-Token), for the watch API (tools/watch-api.mjs); null when signed out */
export async function accountOf(req) {
  const token = String(req.headers['x-rf-token'] || ''), a = await readJSON(ACC, { users: {}, tokens: {} }), t = token && Object.hasOwn(a.tokens, token) ? a.tokens[token] : null;
  return t && t.at > Date.now() - TOKEN_DAYS * 864e5 && Object.hasOwn(a.users, t.key) ? { key: t.key, u: a.users[t.key] } : null;
}
/** the account by its key (lower-case name), or null when it was deleted */
export async function userByKey(key) { const a = await readJSON(ACC, { users: {} }); return Object.hasOwn(a.users, key) ? a.users[key] : null; }
/* What was deleted here, by id (02.01.2027: a ride deleted on the phone came back as soon as the laptop, which still had its copy, synced):
   the lists name it, so every other device drops its copy, and a push of it is refused. An id whose file is there again does not count. */
const delFile = dir => join(dir, 'deleted.json'), DELETED = { error: 'This activity was deleted in this account.', code: 'gone' };
let dlock = Promise.resolve();
async function noteDeleted(dir, kind, id) {
  const run = dlock.then(async () => { const f = await readJSON(delFile(dir), null) || {}, l = Array.isArray(f[kind]) ? f[kind] : []; if (!l.includes(id)) await writeJSON(delFile(dir), { ...f, [kind]: [...l, id].slice(-5000) }); });
  dlock = run.catch(() => {}); return run;
}
async function deletedIds(dir, kind, have) { const l = (await readJSON(delFile(dir), null))?.[kind]; return Array.isArray(l) ? l.filter(id => !have.has(id)) : []; }
const wasDeleted = async (dir, kind, id, f) => !(await stat(f).catch(() => null)) && (await deletedIds(dir, kind, new Set())).includes(id);

export const shared = { DATA, readJSON, writeJSON, send, body, limited, clientIp, userDir, sha, count, MAX_FILES, summary, sums, full, goneOf, invalidateBoard: () => { boardCache = null; boardGen++; } };

/** returns true when the request was an /api/account call (answered here) */
export async function accountsApi(req, res, path) {
  if (!path.startsWith('/api/account/')) return false;
  const op = path.slice(13), token = req.headers['x-rf-token'] || '';
  try {
    if (op === 'ping') return send(res, 200, { ok: true });
    if (op === 'forgot' && req.method === 'POST') { /* same answer whether the address exists or not, so nobody can test addresses */
      const b = await body(req, 1e4), e = normMail(b.email), ip = clientIp(req), mail = !!(await mailConfig());
      if (!EMAIL.test(e)) return send(res, 400, { error: 'Please enter your email address.' });
      if (limited('forgot-ip:' + ip, 10, 36e5) || limited('forgot:' + e, 3, 36e5)) return send(res, 429, { error: 'Too many requests. Please try again in an hour.' });
      if (mail) await withAcc(async a => { const hit = byMail(a, e); if (!hit) return;
        const tok = randomBytes(32).toString('hex'), now = Date.now(); a.resets = Object.fromEntries(Object.entries(a.resets || {}).filter(([, r]) => r.exp > now && r.key !== hit[0]));
        a.resets[sha(tok)] = { key: hit[0], exp: now + 36e5 }; await writeJSON(ACC, a);
        mailLater(e, resetMail(hit[1].name, `${await baseUrl(req)}/reset.html#t=${tok}`)); });
      return send(res, 200, { ok: true, mail });
    }
    if (op === 'reset' && req.method === 'POST') {
      const b = await body(req, 1e4), pw = String(b.password || ''), h = sha(String(b.token || ''));
      if (pw.length < 6 || pw.length > 200) return send(res, 400, { error: 'Password: at least 6 characters.' });
      if (limited('reset-ip:' + clientIp(req), 20, 36e5)) return send(res, 429, { error: 'Too many attempts. Please try again later.' });
      return await withAcc(async a => { const r = a.resets?.[h], u = r && r.exp > Date.now() && Object.hasOwn(a.users, r.key) ? a.users[r.key] : null;
        if (!u) return send(res, 400, { error: 'The link has expired or was already used. Please tap “Forgot password?” again.' });
        delete a.resets[h]; setPw(u, pw); for (const [k, v] of Object.entries(a.tokens)) if (v.key === r.key) delete a.tokens[k]; // every device has to log in again with the new password
        hits.delete('pw:' + r.key); return send(res, 200, { token: await login(a, u), name: u.name }); });
    }
    if ((op === 'register' || op === 'login') && req.method === 'POST') {
      const b = await body(req, 1e4), pw = String(b.password || ''); let name = String(b.name || '').trim().replace(/\s+/g, ' ');
      const viaMail = op === 'login' && name.includes('@'), email = normMail(op === 'register' ? b.email : viaMail ? name : '');
      if (viaMail) { const a0 = await readJSON(ACC, { users: {} }), hit = byMail(a0, email); name = hit ? hit[1].name : 'unbekannt'; }
      if (name.length < 2 || name.length > 24 || !/^[\p{L}\p{N} ._-]+$/u.test(name)) return send(res, 400, { error: 'Name: 2–24 characters (letters, digits, spaces, . _ -).' });
      if (pw.length < 3) return send(res, 400, { error: 'Password: at least 3 characters.' });
      const ip = clientIp(req), slow = { error: 'Too many attempts. Please try again in a few minutes.' };
      if (limited('ip:' + ip, 40, 10 * 60e3)) return send(res, 429, slow); // logins + registrations per address
      return await withAcc(async a => {
        const k = name.toLowerCase(), u = Object.hasOwn(a.users, k) ? a.users[k] : null;
        if (op === 'register') {
          if (pw.length < 6 || pw.length > 200) return send(res, 400, { error: 'Password: at least 6 characters.' }); // new accounts only, old short passwords still log in
          const inv = await inviteCode();
          if (inv && !sameText(b.invite || '', inv)) return send(res, 403, { invite: true, error: b.invite ? 'The invitation code is wrong.' : 'You need the invitation code from Freddy for a new account.' });
          if (u) return send(res, 409, { error: `The name “${u.name}” is already taken.` });
          if (!EMAIL.test(email)) return send(res, 400, { error: 'Please enter a valid email address (for “Forgot password”).' });
          if (b.password2 != null && String(b.password2) !== pw) return send(res, 400, { error: 'The two passwords do not match.' });
          if (byMail(a, email)) return send(res, 409, { error: 'There is already an account with this email. Sign in with it, or use “Forgot password?”.' });
          // a mistyped provider (t-onlien.de) would slip past "one email = one account": ask once, and say so when the real address has an account
          const fix = mailTypo(email);
          if (fix && byMail(a, fix)) return send(res, 409, { suggest: fix, error: `Did you mean ${fix}? There is already an account with that email. Sign in with it, or use “Forgot password?”.` });
          if (fix && normMail(b.mailSure) !== email) return send(res, 400, { suggest: fix, error: `Did you mean ${fix}? Correct the address, or tap “Create account” again to keep ${email}.` });
          if (limited('reg:' + ip, 5, 36e5) || limited('reg', 30, 36e5)) return send(res, 429, { error: 'A lot of accounts were created just now. Please try again later.' });
          const salt = randomBytes(12).toString('hex');
          a.users[k] = { name, email, salt, hash: hash(pw, salt), id: randomBytes(8).toString('hex'), created: Date.now() };
          const tk = await login(a, a.users[k]); mailLater(email, welcomeMail(name, await baseUrl(req)));
          return send(res, 200, { token: tk, name });
        }
        if ((hits.get('pw:' + k) || []).filter(t => Date.now() - t < 10 * 60e3).length >= 10) return send(res, 429, slow); // 10 wrong passwords per name in 10 minutes
        if (!u || !timingSafeEqual(Buffer.from(hash(pw, u.salt), 'hex'), Buffer.from(u.hash, 'hex'))) { limited('pw:' + k, 10, 10 * 60e3); return send(res, 401, { error: 'Name or password is wrong.' }); }
        return send(res, 200, { token: await login(a, u), name: u.name });
      });
    }
    const a = await readJSON(ACC, { users: {}, tokens: {} }), t0 = Object.hasOwn(a.tokens, token) ? a.tokens[token] : null, t = t0 && t0.at > Date.now() - TOKEN_DAYS * 864e5 ? t0 : null, u = t && Object.hasOwn(a.users, t.key) ? a.users[t.key] : null;
    if (!u) return send(res, 401, { error: 'Not signed in.' });
    const dir = userDir(u.id);
    if (op === 'logout' && req.method === 'POST') return await withAcc(async a => { delete a.tokens[token]; await writeJSON(ACC, a); return send(res, 200, { ok: true }); });
    if (op === 'me') { const s = await readJSON(join(dir, 'settings.json'), null); return send(res, 200, { name: u.name, email: u.email || '', settings: s?.settings || null, settingsAt: s?.at || 0 }); }
    if (op === 'email' && req.method === 'PUT') { /* add or change the address (accounts from before 16.11. have none) */
      const b = await body(req, 1e4), e = normMail(b.email);
      if (!EMAIL.test(e)) return send(res, 400, { error: 'Please enter a valid email address.', keep: true });
      { const fix = mailTypo(e); if (fix && normMail(b.mailSure) !== e) return send(res, 400, { suggest: fix, keep: true, error: `Did you mean ${fix}? Correct the address, or save again to keep ${e}.` }); }
      if (!timingSafeEqual(Buffer.from(hash(String(b.password || ''), u.salt), 'hex'), Buffer.from(u.hash, 'hex'))) { limited('pw:' + t.key, 10, 10 * 60e3); return send(res, 401, { error: 'Wrong password.', keep: true }); }
      return await withAcc(async a => { const other = byMail(a, e); if (other && other[0] !== t.key) return send(res, 409, { error: 'This email already belongs to another account.', keep: true });
        if (!a.users[t.key]) return send(res, 401, { error: 'Not signed in.' }); a.users[t.key].email = e; await writeJSON(ACC, a); return send(res, 200, { ok: true, email: e }); }); }
    if (op === 'settings' && req.method === 'PUT') { const b = await body(req, 1e6), f = join(dir, 'settings.json'); await writeJSON(f, { settings: keepNewer(b.settings, (await readJSON(f, null))?.settings), at: +b.at || Date.now() }); return send(res, 200, { ok: true }); } // the overview's layout: the newer one stays (tools/home-api.mjs)
    if (op === 'numbers' && req.method === 'PUT') { /* FTP, heart rate, weight of the phone pages (js/numbers.js): the newest of both sides is kept and sent back, the other settings stay */
      const b = await body(req, 2e4), f = join(dir, 'settings.json'), s = await readJSON(f, null), st = { ...(s?.settings || {}) }, at = +s?.at || 0, newer = at > (+b.at || 0);
      if (mergeNumbers(st, pickNumbers(b.numbers), !newer)) await writeJSON(f, { settings: st, at });
      return send(res, 200, { numbers: pickNumbers(st), newer }); }
    if (op === 'board') { const rows = await board(a); return send(res, 200, { week: weekKey(), rows: rows.map(r => ({ ...r, me: r.key === t.key })) }); }
    if (op === 'story' && req.method === 'GET') { /* a new device gets the wallet and the worn shop items back */
      const s = await readJSON(join(dir, 'story.json'), null), wk = weekKey();
      return send(res, 200, { week: wk, wp: weekWp(s, wk) || 0, wallet: s?.wallet ? cleanWallet(s.wallet) : null, equip: s?.equip ? cleanEquip(s.equip) : null }); }
    if (op === 'story' && req.method === 'PUT') { /* the week's points: the higher value wins, so a second device with an empty ledger never wipes them;
      the wallet (Wizard points, 19.11.): max of earned and of spent, union of owned and of credited (paid recorded rides); old clients send only { week, pts } */
      const b = await body(req, 6e4), wk = weekKey(), f = join(dir, 'story.json'), old = (await readJSON(f, null)) || {}, out = { ...old, at: Date.now() };
      if (b.week === wk) {
        const op0 = old.week === wk ? old.pts || {} : {}, pts = {};
        for (const k of ['wizard', 'king', 'devil']) pts[k] = Math.max(+op0[k] || 0, Math.min(1e5, +b.pts?.[k] || 0));
        const sent = Number.isFinite(+b.wp) ? +b.wp : (+b.pts?.wizard || 0) + (+b.pts?.king || 0) + (+b.pts?.devil || 0);
        Object.assign(out, { week: wk, pts, wp: Math.max(weekWp(old, wk) || 0, Math.min(1e6, Math.max(0, Math.round(sent)))) });
      }
      if (b.wallet) out.wallet = mergeWallet(old.wallet, b.wallet);
      if (b.equip) out.equip = cleanEquip(b.equip);
      if (out.week === undefined && !out.wallet) return send(res, 200, { ok: true, ignored: true });
      await writeJSON(f, out); boardCache = null; boardGen++; return send(res, 200, { ok: true, wallet: out.wallet || null }); }
    const sm = op.match(/^segs\/(.{1,80})$/);
    if (sm) return send(res, 200, { segs: await segBoard(a, decodeURIComponent(sm[1])), me: u.name });
    const pm = op.match(/^profile\/(.{1,40})$/);
    if (pm) { const v = a.users[decodeURIComponent(pm[1]).toLowerCase()]; return v ? send(res, 200, await profile(v)) : send(res, 404, { error: 'Unknown rider.' }); }
    if (op === 'delete' && req.method === 'POST') { /* the whole account: login, settings, all rides, the wager points (wishes stay, they belong to everyone) */
      const b = await body(req, 1e4);
      if (!timingSafeEqual(Buffer.from(hash(String(b.password || ''), u.salt), 'hex'), Buffer.from(u.hash, 'hex'))) return send(res, 401, { error: 'Wrong password.', keep: true });
      return await withAcc(async a => { delete a.users[t.key]; for (const [k, v] of Object.entries(a.tokens)) if (v.key === t.key) delete a.tokens[k];
        await writeJSON(ACC, a); await import('./strava-owner.mjs').then(m => m.stravaForget(u.id)).catch(() => {}); await rm(dir, { recursive: true, force: true }); boardCache = null; boardGen++; return send(res, 200, { ok: true }); }); }
    if (op === 'wishes' || op.startsWith('wishes/')) return await wishes(req, res, op, u);
    if (op === 'whose' && req.method === 'POST') { /* before a browser pushes what it has: which of these ids are another account's (tools/foreign.mjs) */
      const b = await body(req, 1e6), out = {}; for (const k of ['rides', 'kraft']) out[k] = await foreignIds(a.users, userDir, u.id, k, (Array.isArray(b[k]) ? b[k] : []).filter(x => typeof x === 'string').slice(0, 2 * MAX_FILES));
      return send(res, 200, { foreign: out }); }
    if (op === 'kraft') { const f = await readdir(join(dir, 'kraft')).catch(() => []); const ids = f.filter(x => x.endsWith('.json')).map(x => x.slice(0, -5)); return send(res, 200, { ids, gone: await deletedIds(dir, 'kraft', new Set(ids)) }); }
    const km = op.match(/^kraft\/([\w-]{1,64})$/); /* strength workouts (kraft.html): one file per session, same idea as rides */
    if (km) {
      const f = join(dir, 'kraft', km[1] + '.json');
      if (req.method === 'PUT') { if ((await foreignIds(a.users, userDir, u.id, 'kraft', [km[1]])).length) return send(res, 409, FOREIGN); if (await wasDeleted(dir, 'kraft', km[1], f)) return send(res, 409, DELETED); if (await count(join(dir, 'kraft')) >= MAX_FILES) return send(res, 507, { error: 'Storage for this account is full.' }); await writeJSON(f, await body(req, 2e6)); return send(res, 200, { ok: true }); }
      if (req.method === 'DELETE') { await noteGone(dir, [sidIn(await readJSON(f, null))]); await noteDeleted(dir, 'kraft', km[1]); await unlink(f).catch(() => {}); return send(res, 200, { ok: true }); }
      const r = await readJSON(f, null); return r ? send(res, 200, r) : send(res, 404, { error: 'not found' });
    }
    if (op === 'stravagone') { /* Strava ids deleted here (any device): the import never brings them back (js/actimport.js, tools/strava-auto.mjs) */
      if (req.method === 'PUT') { const b = await body(req, 2e5); return send(res, 200, { ids: await noteGone(dir, Array.isArray(b.ids) ? b.ids : [], true) }); }
      return send(res, 200, { ids: await goneOf(dir) }); }
    if (op === 'rides') { const f = await readdir(join(dir, 'rides')).catch(() => []), rev = await readFile(join(dir, 'ridefix.json'), 'utf8').then(JSON.parse).catch(() => undefined); /* { rideId: ms }: rides corrected on the host; devices that have them fetch them again (js/account.js pullFixed) */
      const ids = f.filter(x => x.endsWith('.json')).map(x => x.slice(0, -5)); return send(res, 200, { ids, rev, gone: await deletedIds(dir, 'rides', new Set(ids)) }); }
    const m = op.match(/^rides\/([\w-]{1,64})$/);
    if (m) {
      const f = join(dir, 'rides', m[1] + '.json');
      if (req.method === 'PUT') { if ((await foreignIds(a.users, userDir, u.id, 'rides', [m[1]])).length) return send(res, 409, FOREIGN); if (await wasDeleted(dir, 'rides', m[1], f)) return send(res, 409, DELETED); if (await full(join(dir, 'rides'))) return send(res, 507, { error: 'Storage for this account is full.' }); await writeJSON(f, await body(req)); boardCache = null; boardGen++; return send(res, 200, { ok: true }); }
      if (req.method === 'DELETE') { await noteGone(dir, [sidIn(await readJSON(f, null))]); await noteDeleted(dir, 'rides', m[1]); await unlink(f).catch(() => {}); sums.delete(f); boardCache = null; boardGen++; return send(res, 200, { ok: true }); }
      const r = await readJSON(f, null); return r ? send(res, 200, r) : send(res, 404, { error: 'not found' });
    }
    return send(res, 404, { error: 'unknown' });
  } catch (e) { return send(res, 500, { error: String(e.message || e) }); }
}

/* ---- wish list: every player writes wishes, everyone can +1 them; Freddy (RIDEFRAME_ADMIN, default "freddy") sets the status ---- */
const WISH = join(DATA, 'wishes.json'), STATUS = ['neu', 'geplant', 'in Arbeit', 'umgesetzt', 'nicht geplant'];
const ADMINS = new Set((process.env.RIDEFRAME_ADMIN || 'freddy').toLowerCase().split(',').map(x => x.trim()));
let wlock = Promise.resolve();
function withWishes(fn) { const run = wlock.then(async () => fn(await readJSON(WISH, { list: [] }))); wlock = run.catch(() => {}); return run; }
async function wishes(req, res, op, u) {
  const me = u.name.toLowerCase(), admin = ADMINS.has(me);
  const view = w => ({ id: w.id, by: w.by, text: w.text, at: w.at, status: w.status || 'neu', note: w.note || '', votes: w.votes.length, voted: w.votes.includes(me), mine: w.key === me });
  const out = l => send(res, 200, { admin, status: STATUS, list: l.map(view).sort((a, b) => (a.status === 'umgesetzt') - (b.status === 'umgesetzt') || b.votes - a.votes || b.at - a.at) });
  if (op === 'wishes' && req.method === 'GET') return out((await readJSON(WISH, { list: [] })).list);
  if (op === 'wishes' && req.method === 'POST') {
    const b = await body(req, 1e4), text = String(b.text || '').trim().replace(/\s+/g, ' ').slice(0, 500);
    if (text.length < 3) return send(res, 400, { error: 'Please enter a wish.' });
    return withWishes(async W => { if (W.list.filter(w => w.key === me && Date.now() - w.at < 864e5).length >= 30) return send(res, 429, { error: 'Already 30 wishes today, more tomorrow.' });
      W.list.push({ id: randomBytes(6).toString('hex'), key: me, by: u.name, text, at: Date.now(), votes: [me], status: 'neu' }); await writeJSON(WISH, W); return out(W.list); });
  }
  const m = op.match(/^wishes\/([0-9a-f]{12})(\/vote)?$/); if (!m) return send(res, 404, { error: 'unknown' });
  return withWishes(async W => {
    const w = W.list.find(x => x.id === m[1]); if (!w) return send(res, 404, { error: 'Wish not found.' });
    if (m[2] && req.method === 'POST') { const i = w.votes.indexOf(me); i < 0 ? w.votes.push(me) : w.votes.splice(i, 1); }
    else if (req.method === 'DELETE') { if (w.key !== me && !admin) return send(res, 403, { error: 'You can only delete your own wishes.' }); W.list = W.list.filter(x => x !== w); }
    else if (req.method === 'PUT') { if (!admin) return send(res, 403, { error: 'Only Freddy sets the status.' }); const b = await body(req, 1e4);
      if (STATUS.includes(b.status)) w.status = b.status; if (typeof b.note === 'string') w.note = b.note.trim().slice(0, 300); }
    else return send(res, 405, { error: 'not allowed' });
    await writeJSON(WISH, W); return out(W.list);
  });
}
