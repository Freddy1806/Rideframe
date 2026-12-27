// Whose Strava is it? (27.12.: the owner rode signed in with another account on his own Mac, and the ride went to his Strava, because the
// key lived in the browser.) A Strava connection, and the Strava athlete behind it, belongs to exactly one RIDEFRAME account:
//   strava_tokens.json  key -> { …tokens, athlete, at, scope, acc?, v?, used? }
//     acc  = the account (its id, users/<id>); without acc it is a signed-out browser's own connection
//     v: 2 = made since 27.12.; only such a key can still be taken by an account (when it is made). An older one without acc never is
//   users/<id>/strava-link.json { key, at }  the same from the account's side (what the server had before 27.12.)
// A signed-in request always uses the account's own connection, whatever key it sends; a signed-out one only a key of no account.
import { readdir, stat, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { accountOf, shared } from './accounts-api.mjs';

const { DATA, readJSON, writeJSON, userDir } = shared;
const TOK = join(DATA, 'strava_tokens.json'), linkFile = uid => join(userDir(uid), 'strava-link.json'), autoFile = uid => join(userDir(uid), 'strava-auto.json');
const READ = /\bactivity:read(_all)?\b/;
const ath = t => t?.athlete?.id != null ? String(t.athlete.id) : null;
const own = (o, k) => k && Object.hasOwn(o, k) ? o[k] : null;

let lock = Promise.resolve(); // one writer at a time: a token refresh never undoes who owns a key
export const readTokens = () => readJSON(TOK, {});
/** fn(all) changes the tokens in place; its answer is returned. false = nothing changed, nothing written */
export function editTokens(fn) { const run = lock.then(async () => { const all = await readTokens(), r = await fn(all); if (r !== false) await writeJSON(TOK, all); return r; }); lock = run.catch(() => {}); return run; }

const mine = (all, uid) => Object.keys(all).filter(k => all[k].acc === uid)
  .sort((a, b) => READ.test(all[b].scope || '') - READ.test(all[a].scope || '') || (all[b].used || all[b].at || 0) - (all[a].used || all[a].at || 0));
/** the account's own Strava key, or '' */
export async function stravaKeyOf(uid) { await stravaRepair(); return mine(await readTokens(), uid)[0] || ''; }

/** a fresh connection becomes the account's (and replaces the one it had): 'ok' | 'taken' (key or athlete belong to another account) | 'no' */
export async function attach(key, uid) {
  await stravaRepair(); let other = false;
  const r = await editTokens(all => {
    const t = own(all, key); if (!t) return false;
    if (t.acc) { other = t.acc !== uid; return false; }
    if (t.v !== 2) return false;
    if (ath(t) && Object.values(all).some(o => o.acc && o.acc !== uid && ath(o) === ath(t))) { other = true; return false; }
    const old = mine(all, uid), changed = old.some(k => ath(all[k]) !== ath(t));
    for (const k of old) delete all[k];
    t.acc = uid; return { changed };
  });
  if (r === false) return other ? 'taken' : own(await readTokens(), key)?.acc === uid ? 'ok' : 'no';
  await writeJSON(linkFile(uid), { key, at: Date.now() });
  if (r.changed) await rm(autoFile(uid), { force: true }); // another athlete: the background import starts afresh
  return 'ok';
}
/** the Strava key a request may use: { key, t, uid }. Signed in = the account's own; signed out = the key it sends, unless it is an account's */
export async function stravaFor(req) {
  await stravaRepair();
  const sent = String(req.headers['x-strava-key'] || ''), me = await accountOf(req); let all = await readTokens();
  if (!me) { const t = own(all, sent); return t && !t.acc ? { key: sent, t, uid: null } : { key: '', t: null, uid: null }; }
  const s = own(all, sent); // a page from before 27.12. (still open) sends the key it just got along with its login
  if (s && s.v === 2 && !s.acc && await attach(sent, me.u.id) === 'ok') all = await readTokens();
  const key = mine(all, me.u.id)[0] || ''; return { key, t: own(all, key), uid: me.u.id };
}
/** disconnect: the account's connection, or a signed-out browser's own key */
export async function stravaForget(uid, key = '') {
  await editTokens(all => { const l = uid ? mine(all, uid) : own(all, key) && !all[key].acc ? [key] : []; for (const k of l) delete all[k]; return l.length ? true : false; });
  if (uid) { await rm(linkFile(uid), { force: true }); await rm(autoFile(uid), { force: true }); }
}

/* ---- once per server start: who owns the connections from before 27.12. Settled ones stay as they are, so running it again changes nothing ---- */
let repaired = null;
export function stravaRepair() { return repaired ||= repair().catch(e => { repaired = null; console.log('Strava: checking the connections failed:', String(e?.message || e).slice(0, 200)); }); }
async function repair() {
  const users = Object.values((await readJSON(join(DATA, 'accounts.json'), { users: {} })).users || {}), all = await readTokens(), by = new Map(), off = [], said = [], set = new Map();
  for (const u of users) { const l = await readJSON(linkFile(u.id), null), t = own(all, l?.key); if (!t) continue;
    const id = ath(t) || 'key ' + l.key; (by.get(id) || by.set(id, []).get(id)).push({ uid: u.id, key: l.key, at: +l.at || 0 }); }
  for (const [id, links] of by) {
    const had = Object.values(all).find(t => t.acc && ath(t) === id)?.acc || null; // settled already
    const keep = had || (links.length === 1 ? links[0].uid : await first(links.map(l => l.uid)));
    const lose = links.filter(l => l.uid !== keep).map(l => l.uid); off.push(...lose);
    if (keep && !had) set.set(id, { uid: keep, links });
    if (lose.length) said.push(keep ? `Strava: one connection was attached to ${links.length} accounts. Kept for the one that had it first (${keep}), taken off ${lose.join(', ')}`
      : `Strava: one connection was attached to ${links.length} accounts and it is not clear who had it first. Taken off ${lose.join(', ')}; its owner connects Strava again`);
  }
  if (set.size) await editTokens(now => { for (const [k, t] of Object.entries(now)) { const s = !t.acc && t.v !== 2 && set.get(ath(t) || 'key ' + k); if (!s) continue;
    t.acc = s.uid; const l = s.links.find(x => x.key === k && x.uid === s.uid); if (l) t.used = l.at; } });
  for (const uid of off) for (const f of [linkFile(uid), autoFile(uid)]) await rename(f, f.replace(/\.json$/, '.detached.json')).catch(() => {}); // kept: its "seen" list says which activities were read into this account
  for (const s of said) console.log(s);
}
/** which of these accounts had this Strava first; null = cannot tell. strava-link.json only knows the LAST use (refreshed by every visit),
 *  so its time says nothing. What does: activities the host read from Strava for all of them (strava-auto.json "seen"), and when each
 *  account's copy (rides/st<id>.json) was written: the real owner has had them for longer than an account that signed in later. */
async function first(uids) {
  const seen = await Promise.all(uids.map(async u => new Set(((await readJSON(autoFile(u), null))?.seen || []).map(String))));
  const both = [...seen[0]].filter(x => seen.every(s => s.has(x))), at = [];
  for (const u of uids) {
    const dir = join(userDir(u), 'rides'), have = new Set(await readdir(dir).catch(() => [])); let t = Infinity;
    for (const x of both) if (have.has(`st${x}.json`)) t = Math.min(t, (await stat(join(dir, `st${x}.json`)).catch(() => null))?.mtimeMs ?? Infinity);
    at.push({ u, t });
  }
  at.sort((a, b) => a.t - b.t);
  return at.every(x => Number.isFinite(x.t)) && at[1].t - at[0].t > 60e3 ? at[0].u : null;
}
