// Sleep from the phone's health store (8.12., for every user, not only Garmin watch owners): inside the RIDEFRAME app (Capacitor
// shell, app/) the plugin @capgo/capacitor-health (registered as "Health") reads the nights from Apple Health (iPhone) or Health
// Connect (Android); this file reduces them to one record per night and sends them to POST /api/account/health (tools/health-api.mjs).
// Garmin Connect writes its sleep into both stores (duration and stages; its sleep SCORE is in neither).
//   · Only inside the app and only when the plugin is there; a plain browser gets nothing from here (sleepInfo().can === false).
//   · Permission only on a tap (connectSleep); after that a sync on app start / page show at most every 6 h (autoSync), plus on demand.
//   · Reads the last 14 nights, 30 on the first sync (Health Connect gives 30 days without the history permission, which is not asked).
//   · reduceNights(samples) is pure (tools/sleepsync-test.mjs): both shapes the plugin returns, iOS one sample per stage interval
//     (stages: [itself]), Android one session per night with its stages (or none). The rules:
//       - per source (sourceId, else sourceName) the sleep pieces join into one session while the gap between them is under 2 h;
//       - inside a session overlaps are resolved per moment: deep > REM > light > asleep (unknown stage) > awake; "inBed" is ignored
//         (it is time in bed, not sleep); a session without any stage counts as asleep as a whole (Android without stages);
//       - a session with less than 3 h asleep is a nap: not a night;
//       - the night belongs to the local day of its end (the day of waking up), also across midnight and on a DST night
//         (durations are real time: the short night in spring is an hour shorter);
//       - several sources for one night (watch + phone, two apps): one is taken whole, never mixed: the one with stage data, among
//         those (or among none) the longest asleep.
// localStorage 'rf-sleep' (guarded): { on: asked once, last: the last sync (ms), done: the first 30-night sync happened, empty: the store
// had no sleep in the last 14 days, off: the hint was dismissed }.
export const NIGHTS = 14, FIRST_NIGHTS = 30, EVERY_MS = 6 * 3600e3, NAP_MIN = 180, GAP_MS = 2 * 3600e3, MAX_NIGHTS = 31;
import { owner, legacy } from './owner.js';
const KEY = 'rf-sleep', DAY = 864e5, RANK = { deep: 5, rem: 4, light: 3, asleep: 2, awake: 1 };
const pad = n => String(n).padStart(2, '0');
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** minutes as h:mm ("7:32") */
export const fmtHM = m => { const r = Math.round(m); return `${Math.floor(r / 60)}:${pad(r % 60)}`; };
/** where Garmin Connect's sleep export is switched on, per platform (the hint when the store has no sleep) */
export const HINT = { ios: 'Garmin Connect > More > Settings > Connected Apps > Apple Health: turn on Sleep', android: 'Garmin Connect > More > Settings > Connected Apps > Health Connect: turn on Sleep' };
export const STORE = { ios: 'Apple Health', android: 'Health Connect' };

/** samples (readSamples().samples, either platform) -> [{ day, sl, sld?, slr?, sll?, slw?, sls, sle }] oldest first, the server's keys */
export function reduceNights(samples) {
  const bySrc = new Map();
  for (const x of Array.isArray(samples) ? samples : []) {
    if (!x || (x.dataType && x.dataType !== 'sleep')) continue;
    const src = String(x.sourceId || x.sourceName || '?'), segs = bySrc.get(src) || bySrc.set(src, []).get(src);
    const list = Array.isArray(x.stages) && x.stages.length ? x.stages : [{ startDate: x.startDate, endDate: x.endDate, stage: x.sleepState || 'asleep' }];
    for (const g of list) { const s = Date.parse(g.startDate), e = Date.parse(g.endDate), k = RANK[g.stage] ? g.stage : null;
      if (k && Number.isFinite(s) && Number.isFinite(e) && e > s) segs.push({ s, e, k }); } // inBed and unknown labels: not sleep
  }
  const cands = new Map(); // day -> [session]
  for (const segs of bySrc.values()) {
    segs.sort((a, b) => a.s - b.s);
    let cur = null; const sessions = [];
    for (const g of segs) { if (cur && g.s - cur.e < GAP_MS) { cur.segs.push(g); cur.e = Math.max(cur.e, g.e); } else sessions.push(cur = { segs: [g], e: g.e }); }
    for (const S of sessions) { const n = tally(S.segs); if (n && n.sl >= NAP_MIN) (cands.get(n.day) || cands.set(n.day, []).get(n.day)).push(n); }
  }
  return [...cands.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([, l]) => {
    const pick = l.sort((a, b) => (b.staged - a.staged) || (b.sl - a.sl) || (b.sle - a.sle))[0], o = { day: pick.day, sl: pick.sl };
    if (pick.staged) Object.assign(o, { sld: pick.sld, slr: pick.slr, sll: pick.sll, slw: pick.slw });
    return Object.assign(o, { sls: pick.sls, sle: pick.sle });
  });
}
/** one session's pieces -> minutes per stage (overlaps resolved by RANK), start / end of the sleep, its day */
function tally(segs) {
  const sl = segs.filter(g => g.k !== 'awake'); if (!sl.length) return null;
  const s0 = Math.min(...sl.map(g => g.s)), e0 = Math.max(...sl.map(g => g.e)), cuts = [...new Set(segs.flatMap(g => [g.s, g.e]).filter(t => t >= s0 && t <= e0))].sort((a, b) => a - b);
  const ms = { deep: 0, rem: 0, light: 0, asleep: 0, awake: 0 };
  for (let i = 0; i + 1 < cuts.length; i++) { const a = cuts[i], b = cuts[i + 1]; let top = null;
    for (const g of segs) if (g.s <= a && g.e >= b && (!top || RANK[g.k] > RANK[top])) top = g.k;
    if (top) ms[top] += b - a; }
  const m = v => Math.round(v / 60e3), asleep = ms.deep + ms.rem + ms.light + ms.asleep;
  return { day: dayKey(e0), sl: m(asleep), sld: m(ms.deep), slr: m(ms.rem), sll: m(ms.light), slw: m(ms.awake), staged: ms.deep + ms.rem + ms.light > 0 ? 1 : 0, sls: Math.round(s0 / 1000), sle: Math.round(e0 / 1000) };
}

/* ---------- the app side ---------- */
// the health store is one person's: only the account that turned it on gets its nights (u; before 27.12.: the one signed in then)
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const load = () => { const o = stored(), u = o.u ?? legacy(); return u === owner() || u === '' ? o : {}; };
const save = o => { try { localStorage.setItem(KEY, JSON.stringify({ ...load(), ...o, u: owner() })); } catch {} };
const cap = () => { const C = typeof window !== 'undefined' && window.Capacitor; return C && C.isNativePlatform?.() && C.isPluginAvailable?.('Health') ? C : null; };
let plug = null; const plugin = () => plug || (plug = cap()?.registerPlugin('Health'));
const native = () => { const C = typeof window !== 'undefined' && window.Capacitor; return !!(C && C.isNativePlatform?.()); };

/** what the pages need to know right now: { app (inside the native shell), can (the Health plugin is there), platform, store, on, empty
 *  (asked, but the store had no sleep in 14 days), hint (the path to show, '' when not to show it) } */
export function sleepInfo() {
  const C = cap(), st = load(), platform = C ? C.getPlatform() : '', on = !!(C && st.on), empty = on && !!st.empty;
  return { app: native(), can: !!C, platform, store: STORE[platform] || '', on, empty, hint: empty && !st.off ? HINT[platform] || '' : '' };
}
export const dismissHint = () => save({ off: true });

/** asks for the permission (a user tap only), then syncs; returns sync()'s answer or { error } */
export async function connectSleep() {
  const P = plugin(); if (!P) return { error: 'not in the app' };
  try { const a = await P.isAvailable(); if (!a?.available) return { error: `${STORE[cap().getPlatform()] || 'The health store'} is not available on this phone.` };
    await P.requestAuthorization({ read: ['sleep'] }); } catch (e) { return { error: e?.message || 'No access.' }; }
  save({ on: true, off: false }); return syncSleep({ force: true });
}

let running = null;
/** reads, reduces and sends; { nights: n } or { skipped } or { error }. Not more often than every 6 h unless force. */
export function syncSleep({ force = false, now = Date.now() } = {}) {
  const P = plugin(), st = load(); if (!P || !st.on) return Promise.resolve({ skipped: 'off' });
  if (!force && st.last && now - st.last < EVERY_MS) return Promise.resolve({ skipped: 'recent' });
  return running || (running = (async () => {
    const { account } = await import('./account.js'), a = account(); if (!a?.token) return { skipped: 'signed out' };
    const n = st.done ? NIGHTS : FIRST_NIGHTS, start = new Date(now - n * DAY - (st.done ? 12 * 3600e3 : 0));
    const r = await P.readSamples({ dataType: 'sleep', startDate: start.toISOString(), endDate: new Date(now).toISOString(), limit: 5000, ascending: true });
    // a night that began right at the start of the read may be cut off there: left out (the earlier sync had it whole)
    const samples = r?.samples || [], nights = reduceNights(samples).filter(x => x.sls * 1000 - start.getTime() >= GAP_MS).slice(-MAX_NIGHTS), recent = now - NIGHTS * DAY;
    const empty = !samples.some(x => Date.parse(x.endDate) >= recent && x.sleepState !== 'inBed');
    if (nights.length) {
      const res = await fetch('/api/account/health', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-RF-Token': a.token }, body: JSON.stringify({ src: cap().getPlatform() === 'ios' ? 'apple' : 'hc', nights }) });
      if (!res.ok && res.status !== 400) throw new Error('HTTP ' + res.status); // 400: every night refused, nothing to retry
    }
    save({ last: now, done: true, empty });
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('rf-sleep', { detail: { nights: nights.length } }));
    return { nights: nights.length, empty };
  })().catch(e => ({ error: e?.message || String(e) })).finally(() => { running = null; }));
}

let wired = false;
/** once per page: a sync now (if due) and whenever the app comes back to the front */
export function autoSync() {
  if (wired || !cap()) return; wired = true;
  const go = () => { if (!document.hidden) syncSleep(); };
  go(); addEventListener('pageshow', go); document.addEventListener('visibilitychange', go);
}
