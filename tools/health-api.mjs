// Recovery values from the watch (25.11., Freddy: "Claude is my coach who sees all of it": sleep score, body battery, resting heart
// rate, recovery time, VO2max … as Garmin's own watch computes them). The RIDEFRAME watch app reads them once per start and before
// each upload (garmin/source/Health.mc healthSnapshot, the JS twin js/watchflow.js healthBody) and sends them along:
//   POST /api/watch/health  (paired watch, Bearer; tools/watch-api.mjs)  { day: 'YYYY-MM-DD' (the watch's local day), t: Unix s, ss?, bb?, … }
//   GET  /api/account/health?days=30  (phone login, X-RF-Token)          -> { days: [newest first], latest, keys }
//   POST /api/account/health  (phone login, X-RF-Token)          { src: 'apple' | 'hc', nights: [{ day, sl, sld?, slr?, sll?, slw?, sls, sle }] }
// 8.12.: sleep from the phone's health store (Apple Health on the iPhone, Health Connect on Android; js/sleepsync.js reads and
// reduces it to one record per night). day = the local day of waking up; sl minutes asleep, sld / slr / sll deep / REM / light,
// slw awake minutes during the night, sls / sle sleep start / end (Unix s), slsrc the store it came from. Only these keys come from
// the phone, the others only from the watch. A night is stored as a group: a newer upload of the same day replaces all sleep keys
// together (so stages of an older read never mix with the duration of a newer one); at = the time the server got it. Garmin's sleep
// SCORE (ss) is in neither store: it stays the watch's key.
// Storage: users/<id>/health.json { days: { 'YYYY-MM-DD': { first, last, v: { ss: 82, … }, at: { ss: ms, … } } } }: one record per
// local day, per field the value of the newest snapshot that carried it (snapshots can arrive out of order from the watch's queue),
// first- and last-seen time of the day; 400 days kept. Out-of-range values are dropped (and named in the answer), never stored.
import { join } from 'node:path';
import { accountOf, shared } from './accounts-api.mjs';

const { readJSON, writeJSON, send, userDir, body, limited } = shared;
export const KEEP_DAYS = 400, MAX_BODY = 2e3, MAX_NIGHTS = 31, NIGHTS_BODY = 8e3;
/** the short keys: [name, unit, lo, hi, decimals] (the card, the connector and the checks use them) */
export const HEALTH = {
  ss: ['sleep score', '0-100', 0, 100, 0], bb: ['body battery', '0-100', 0, 100, 0], rt: ['recovery time', 'minutes', 0, 10080, 0],
  st: ['stress', '0-100', 0, 100, 0], rhr: ['resting heart rate', 'bpm', 25, 150, 0], v2r: ['VO2max running', 'ml/kg/min', 10, 100, 0],
  v2b: ['VO2max cycling', 'ml/kg/min', 10, 100, 0], ts: ['training status', 'text', 0, 0, 0], rr: ['respiration rate', 'breaths/min', 3, 60, 1],
  spo2: ['pulse ox', '%', 50, 100, 0], steps: ['steps today', 'steps', 0, 200000, 0],
  // from the phone (8.12.): the night that ended on this day
  sl: ['minutes asleep', 'minutes', 0, 1440, 0], sld: ['deep sleep', 'minutes', 0, 1440, 0], slr: ['REM sleep', 'minutes', 0, 1440, 0],
  sll: ['light sleep', 'minutes', 0, 1440, 0], slw: ['awake during the night', 'minutes', 0, 1440, 0],
  sls: ['sleep start', 'Unix s', 0, 0, 0], sle: ['sleep end', 'Unix s', 0, 0, 0], slsrc: ['sleep source', 'text', 0, 0, 0],
};
/** the keys only the phone writes (a night's sleep), the ones only the watch writes, the phone's stores */
export const SLEEP_KEYS = ['sl', 'sld', 'slr', 'sll', 'slw', 'sls', 'sle', 'slsrc'];
export const WATCH_KEYS = Object.keys(HEALTH).filter(k => !SLEEP_KEYS.includes(k));
export const SLEEP_SOURCES = { apple: 'Apple Health', hc: 'Health Connect' };
const file = uid => join(userDir(uid), 'health.json');
const pad = n => String(n).padStart(2, '0');
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayMs = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if (!m) return NaN; const d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d.getTime() : NaN; };

/** checks one snapshot; returns { error } or { day, t (ms), v: { key: value }, dropped: [keys] } */
export function validateHealth(b, now = Date.now()) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'Body must be a JSON object.' };
  const day = String(b.day ?? ''), d0 = dayMs(day); if (!Number.isFinite(d0)) return { error: 'day: the watch\'s local day, YYYY-MM-DD.' };
  let t = b.t; if (typeof t !== 'number' || !(t > 0)) return { error: 't: Unix seconds.' };
  if (t < 1e11) t *= 1000; t = Math.round(t);
  if (t > now + 10 * 60e3) return { error: 't is in the future.' };
  if (t < now - KEEP_DAYS * 864e5) return { error: `t is older than ${KEEP_DAYS} days.` };
  if (Math.abs(t - (d0 + 12 * 3600e3)) > 36 * 3600e3) return { error: 'day does not fit t.' }; // time zones: the watch's day is within a day and a half of t
  const v = {}, dropped = [];
  for (const [k, x] of Object.entries(b)) {
    if (k === 'day' || k === 't') continue;
    const f = WATCH_KEYS.includes(k) && HEALTH[k]; if (!f) { dropped.push(String(k).slice(0, 20)); continue; } // 8.12.: the phone's sleep keys are not the watch's
    if (x == null) continue;
    if (k === 'ts') { const s = typeof x === 'string' ? x.replace(/[\u0000-\u001f<>]/g, '').trim().replace(/\s+/g, ' ').slice(0, 40) : ''; if (s) v.ts = s; else dropped.push(k); continue; }
    const n = typeof x === 'number' ? x : NaN, r = 10 ** f[4];
    if (Number.isFinite(n) && n >= f[2] && n <= f[3]) v[k] = Math.round(n * r) / r; else dropped.push(k);
  }
  return { day, t, v, dropped: dropped.slice(0, 20) };
}

/** checks one night from the phone (src: 'apple' | 'hc'); returns { error } or { day, t (ms: now), v: { sl, …, sls, sle, slsrc }, sleep: true }.
 *  Strict (the phone's own code builds it): an unknown key, a value out of range or stages longer than the night refuse the night. */
export function validateNight(n, src, now = Date.now()) {
  if (!n || typeof n !== 'object' || Array.isArray(n)) return { error: 'A night must be a JSON object.' };
  if (!Object.hasOwn(SLEEP_SOURCES, src)) return { error: 'src: apple or hc.' };
  const day = String(n.day ?? ''), d0 = dayMs(day); if (!Number.isFinite(d0)) return { error: 'day: the local day of waking up, YYYY-MM-DD.' };
  for (const k of Object.keys(n)) if (!['day', 'sl', 'sld', 'slr', 'sll', 'slw', 'sls', 'sle'].includes(k)) return { error: `unknown key ${String(k).slice(0, 20)}.` };
  const { sls, sle } = n, int = x => typeof x === 'number' && Number.isInteger(x);
  if (!int(sls) || !int(sle) || sls <= 0 || sle > 1e11) return { error: 'sls, sle: sleep start and end, Unix seconds.' };
  if (!(sle > sls) || sle - sls > 86400) return { error: 'sle must be after sls, at most 24 h.' };
  if (sle * 1000 > now + 10 * 60e3) return { error: 'sle is in the future.' };
  if (sle * 1000 < now - KEEP_DAYS * 864e5) return { error: `sle is older than ${KEEP_DAYS} days.` };
  if (Math.abs(sle * 1000 - (d0 + 12 * 3600e3)) > 36 * 3600e3) return { error: 'day does not fit sle.' };
  const v = {}, span = (sle - sls) / 60;
  for (const k of ['sl', 'sld', 'slr', 'sll', 'slw']) {
    const x = n[k]; if (x == null) { if (k === 'sl') return { error: 'sl: minutes asleep.' }; continue; }
    if (typeof x !== 'number' || !Number.isFinite(x) || x < HEALTH[k][2] || x > HEALTH[k][3]) return { error: `${k}: ${HEALTH[k][0]}, 0 to 1440 minutes.` };
    v[k] = Math.round(x);
  }
  if (v.sl + (v.slw || 0) > span + 2) return { error: 'sl and slw are longer than the night.' };
  if ((v.sld || 0) + (v.slr || 0) + (v.sll || 0) > v.sl + 2) return { error: 'the stages are longer than sl.' };
  Object.assign(v, { sls, sle, slsrc: src });
  return { day, t: now, v, sleep: true };
}

const locks = new Map(); // one write at a time per account
function withUser(uid, fn) { const run = (locks.get(uid) || Promise.resolve()).then(fn); const tail = run.catch(() => {}); locks.set(uid, tail);
  tail.then(() => { if (locks.get(uid) === tail) locks.delete(uid); }); return run; }

/** merges a checked snapshot (or a list of them) into the day's record: per field the newer snapshot wins; a night from the phone
 *  (s.sleep) as a group: it replaces every sleep key of the day unless that day already has a newer one, and leaves first / last
 *  (the watch's first- and last-seen time) alone; days older than KEEP_DAYS go. Returns the (last) day's record. */
export function storeHealth(uid, s, now = Date.now()) {
  return withUser(uid, async () => {
    const f = await readJSON(file(uid), null), days = f && typeof f.days === 'object' && f.days ? f.days : {};
    let d;
    for (const x of Array.isArray(s) ? s : [s]) {
      d = days[x.day] || { v: {}, at: {} };
      if (x.sleep) {
        if (!(d.at.sl > x.t)) { for (const k of SLEEP_KEYS) { delete d.v[k]; delete d.at[k]; } for (const [k, y] of Object.entries(x.v)) { d.v[k] = y; d.at[k] = x.t; } }
      } else {
        d.first = d.first > 0 ? Math.min(d.first, x.t) : x.t; d.last = d.last > 0 ? Math.max(d.last, x.t) : x.t;
        for (const [k, y] of Object.entries(x.v)) if (!(d.at[k] > x.t)) { d.v[k] = y; d.at[k] = x.t; }
      }
      days[x.day] = d;
    }
    const old = dayKey(now - KEEP_DAYS * 864e5); for (const k of Object.keys(days)) if (k < old) delete days[k];
    await writeJSON(file(uid), { days, at: now });
    return d;
  });
}

/** the account's records of the last n days (by the watch's day), newest first: [{ day, first, last, at: { key: ms }, ...values }]
 *  (27.11.7: at = per field the time of the snapshot that carried its value, as stored since 25.11.; {} when missing) */
export async function healthOf(uid, n = 30, now = Date.now()) {
  const f = await readJSON(file(uid), null), days = f && typeof f.days === 'object' && f.days ? f.days : {}, from = dayKey(now - (n - 1) * 864e5);
  return Object.keys(days).filter(k => k >= from).sort().reverse().map(k => ({ day: k, first: days[k].first, last: days[k].last, at: days[k].at && typeof days[k].at === 'object' ? days[k].at : {}, ...days[k].v }));
}
/** the newest value of each field over the list (with the day it is from; 27.11.7: t = its snapshot's time in ms, else the day's last) */
export function latestOf(list) {
  const o = {}; for (const r of list) for (const k of Object.keys(HEALTH)) if (r[k] != null && !o[k]) o[k] = { v: r[k], day: r.day, t: r.at?.[k] > 0 ? r.at[k] : r.last };
  return o;
}

/** GET /api/account/health?days= (1 to 400, default 30); POST the phone's nights (8.12.); true when the path was this one */
export async function healthApi(req, res, path) {
  if (path !== '/api/account/health') return false;
  const me = await accountOf(req); if (!me) return send(res, 401, { error: 'Not signed in.' });
  if (req.method === 'POST') {
    if (limited('hsleep:' + me.u.id, 30, 10 * 60e3)) return send(res, 429, { error: 'Too many sleep uploads.' });
    let b; try { b = await body(req, NIGHTS_BODY); } catch (e) { return send(res, e.message === 'too large' ? 413 : 400, { error: e.message === 'too large' ? 'Too large.' : 'Body must be JSON.' }); }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return send(res, 400, { error: 'Body must be a JSON object.' });
    const extra = Object.keys(b).find(k => k !== 'src' && k !== 'nights'); if (extra) return send(res, 400, { error: `unknown key ${String(extra).slice(0, 20)}: only src and nights.` });
    if (!Object.hasOwn(SLEEP_SOURCES, b.src)) return send(res, 400, { error: 'src: apple or hc.' });
    if (!Array.isArray(b.nights) || !b.nights.length || b.nights.length > MAX_NIGHTS) return send(res, 400, { error: `nights: 1 to ${MAX_NIGHTS}.` });
    const now = Date.now(), ok = [], rejected = [];
    for (const n of b.nights) { const v = validateNight(n, b.src, now); if (v.error) rejected.push({ day: String(n?.day ?? '').slice(0, 10), error: v.error }); else ok.push(v); }
    if (!ok.length) return send(res, 400, { error: 'No valid night.', rejected });
    await storeHealth(me.u.id, ok, now);
    return send(res, 200, { ok: true, stored: [...new Set(ok.map(v => v.day))], ...(rejected.length ? { rejected } : {}) });
  }
  if (req.method !== 'GET') return send(res, 405, { error: 'not allowed' });
  const q = new URL(req.url, 'http://x').searchParams.get('days'), n = q == null ? 30 : Math.round(+q);
  if (!(n >= 1 && n <= KEEP_DAYS)) return send(res, 400, { error: `days: 1 to ${KEEP_DAYS}.` });
  const days = await healthOf(me.u.id, n);
  return send(res, 200, { days, latest: latestOf(days), keys: Object.fromEntries(Object.entries(HEALTH).map(([k, f]) => [k, [f[0], f[1]]])) });
}
