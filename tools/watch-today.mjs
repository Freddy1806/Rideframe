// The watch's "Today" (1.12.1, garmin Flow.mc S_TODAY, js/watchflow.js setToday): GET /api/watch/today -> { today, sug }
//   today = { id, n, sp, min, s?, c? } the plan's workout of today (tools/plan-api.mjs), or null (none, a rest day, done, "other")
//   sug   = [{ id, n, sp, min, why, s?, c? }] up to two suggestions; sp = 'trainer' | 'ride' | 'run' | 'kraft'; why ≤ 3 words
//   s / c = a trainer workout's steps and category letter (js/watchtrainer.js wkFromRide) when it is not in the watch's rides list
// Suggestion rules v1 (todayPick, pure, tools/watchtoday-test.mjs), from js/readiness.js like the phone's Today page:
//   · readiness low (< 55) or yesterday hard           -> Recovery 30 min + Endurance 45 min
//   · fresh (≥ 75) and no hard day in the last two     -> one quality session of the plan's focus (threshold or VO2max: the coach
//                                                         workouts first, js/workouts.js) + Endurance 60 min
//   · otherwise (or no readiness value)                 -> Endurance 60 min + Recovery 30 min
//   · a planned rest day: no suggestions (the plan said rest)
// sleep: one more readiness input for later (the watch app cannot read the sleep score yet); unused unless given. Stores nothing.
import { join } from 'node:path';
import { shared } from './accounts-api.mjs';
import { activities, profile, loadOf, settingsOf } from './coachdata.mjs';
import { healthOf, latestOf } from './health-api.mjs';
import { dayKey, addDays } from '../js/planlib.js';
import { readiness, hardness } from '../js/readiness.js';

const { readJSON, userDir } = shared;
const DAY = 864e5, SUG_MAX = 2;
export const WHY_WORDS = 3;
/** at most three words, never empty */
export const whyOf = s => String(s || '').trim().split(/\s+/).filter(Boolean).slice(0, WHY_WORDS).join(' ').replace(/[,;:.]+$/, '') || 'Today';
const HARD = new Set(['hard', 'very hard']);
/** the built-in steps of the two easy suggestions without a catalogue workout of that length (45 min endurance) */
const Z2_45 = { id: 'z2_45', name: 'Endurance 45 min', cat: 'endurance', steps: [{ dur: 600, pct: 45, pct2: 65, label: 'Warm-up' }, { dur: 1800, pct: 65, label: 'Endurance' }, { dur: 300, pct: 50, label: 'Cool-down' }] };

/** the plan's focus from its ride workouts (refs) around today: 'vo2max' when they lean that way, else 'threshold'
 *  catOf(ref) -> a category ('threshold', 'vo2max', ...) or null */
export function focusOf(entries, catOf) {
  let t = 0, v = 0;
  for (const e of entries || []) if (e && e.kind === 'ride' && e.ref) { const c = catOf(e.ref); if (c === 'threshold') t++; else if (c === 'vo2max') v++; }
  return v > t ? 'vo2max' : 'threshold';
}

/** pure: { entries (today's plan entries), score (readiness or null), yKind (yesterday: hardness kind), hard2 (a hard day in the
 *  last two), focus, wk(id) -> { id, n, min, s?, c? } or null (a trainer workout the watch can ride), quality(focus) -> id or null,
 *  sleep (unused v1) } -> { today, sug } */
export function todayPick({ entries = [], score = null, yKind = 'rest', hard2 = false, focus = 'threshold', wk = () => null, quality = () => null, sleep = null } = {}) { // eslint-disable-line no-unused-vars
  const open = entries.filter(e => e && !e.done && e.kind !== 'other'), rest = open.some(e => e.kind === 'rest');
  const e = open.find(x => x.kind !== 'rest'), today = e ? planned(e, wk) : null;
  if (rest && !today) return { today: null, sug: [] };
  const tr = (id, why) => { const w = wk(id); return w ? { ...w, sp: 'trainer', why: whyOf(why) } : null; };
  const low = (score != null && score < 55) || HARD.has(yKind), fresh = score != null && score >= 75 && !hard2 && !HARD.has(yKind);
  const sug = low ? [tr('rec30', HARD.has(yKind) ? 'Hard yesterday' : 'Low readiness'), tr('z2_45', 'Easy aerobic')]
    : fresh ? [tr(quality(focus), focus === 'vo2max' ? 'Fresh: VO2max' : 'Fresh: threshold'), tr('z2_60', 'Aerobic base')]
    : [tr('z2_60', 'Steady day'), tr('rec30', 'Easy option')];
  return { today, sug: sug.filter(x => x && (!today || x.id !== today.id)).slice(0, SUG_MAX) };
}
/** one plan entry for the watch: a ride with a workout it can ride = trainer, else ride; run; strength (ref = the watch workout) */
function planned(e, wk) {
  const n = String(e.title || '').trim() || { ride: 'Ride', run: 'Run', strength: 'Strength' }[e.kind], m = +e.minutes > 0 ? Math.round(+e.minutes) : 0;
  if (e.kind === 'ride') { const w = e.ref ? wk(e.ref) : null;
    return w ? { ...w, n, sp: 'trainer', min: m || w.min } : { id: String(e.id), n, sp: 'ride', min: m || 60 }; }
  if (e.kind === 'run') return { id: String(e.id), n, sp: 'run', min: m || 45 };
  if (e.kind === 'strength') return { id: String(e.ref || e.id), n, sp: 'kraft', min: m || 45 };
  return null;
}

/** the readiness inputs like the phone's Today page (js/today.js inputsOf), plus how hard each of the last two days was */
export function inputsOf(acts, ld, h, F, now = Date.now(), sleep = null) {
  const x = {}, L = h?.latest || {}, d0 = new Date(now).setHours(0, 0, 0, 0);
  const fresh = day => { if (!day) return false; const [y, m, d] = day.split('-').map(Number); return (d0 - new Date(y, m - 1, d).getTime()) / DAY <= 1; };
  if (L.bb && fresh(L.bb.day)) x.bb = L.bb.v;
  if (L.ss && fresh(L.ss.day)) x.sleep = L.ss.v;
  if (typeof sleep === 'number' && sleep >= 0 && sleep <= 100) x.sleep = sleep; // later: the watch's own sleep score
  const days = (h?.days || []).filter(d => d.rhr > 0);
  if (days.length && fresh(days[0].day)) { const prev = days.slice(1, 8); if (prev.length >= 3) x.rhr = { v: days[0].rhr, avg: prev.reduce((s, d) => s + d.rhr, 0) / prev.length }; }
  const kinds = [];
  if (acts.some(a => now - a.date < 28 * DAY)) {
    if (!F.empty) { x.form = F.tsb; x.hist = F.hist; }
    for (let k = 1; k <= 2; k++) { const t0 = new Date(d0); t0.setDate(t0.getDate() - k); const t1 = new Date(d0); t1.setDate(t1.getDate() - k + 1);
      const l = acts.filter(a => a.date >= t0.getTime() && a.date < t1.getTime()), L1 = { y: l.reduce((s, a) => s + ld(a), 0), ctl: F.empty ? 0 : F.ctl, min: l.reduce((s, a) => s + (+(a.duration || a.elapsed || a.dur) || 0), 0) / 60 || undefined };
      if (k === 1) x.load = L1; kinds.push(hardness(L1).kind); }
  }
  return { x, yKind: kinds[0] || 'rest', hard2: kinds.some(k => HARD.has(k)) };
}

/** GET /api/watch/today for one account (rides = the watch's list, tools/watch-api.mjs ridesFor) */
export async function todayFor(uid, { ftp, rides }, now = Date.now(), sleep = null) {
  const WO = await import('../js/workouts.js'), WT = await import('../js/watchtrainer.js'), C = await import('../js/cardlib.js');
  const day = dayKey(now), pf = await readJSON(join(userDir(uid), 'plan.json'), null);
  const all = (Array.isArray(pf?.entries) ? pf.entries : []).filter(e => e && typeof e.id === 'string' && typeof e.day === 'string');
  const entries = all.filter(e => e.day === day);
  // the readiness of today (the phone's numbers: activities, the load points, the watch's health values)
  const acts = await activities(uid), S = await settingsOf(uid), P = await profile(uid, acts, S), pts = new Map();
  for (const a of acts) pts.set(a, (await loadOf(a, P)).pts);
  const ld = a => pts.get(a) || 0, F = acts.length ? C.fitnessSummary(acts, ld, { now }) : { empty: true };
  const H = await healthOf(uid, 8, now), I = inputsOf(acts, ld, { days: H, latest: latestOf(H) }, F, now, sleep), r = readiness(I.x);
  // the workouts: the watch's list first (no steps sent again), else a built-in one in watts with the rider's FTP
  WO.setFtp(ftp);
  const byId = id => id === Z2_45.id ? Z2_45 : WO.WORKOUTS.find(w => w.id === id) || null;
  const catOf = id => { const w = rides.find(x => x.id === id); if (w) return { t: 'threshold', v: 'vo2max', e: 'endurance', a: 'anaerobic', f: 'ftp' }[w.c] || null; const b = byId(id); return b ? WO.rideCat(b) : null; };
  const wk = id => { if (!id) return null; const w = rides.find(x => x.id === id);
    if (w) return { id: w.id, n: w.n, min: Math.max(1, Math.round(WT.wkDur(w.s) / 60)) };
    const b = byId(id), c = b && WT.wkFromRide({ ...b, cat: WO.rideCat(b) }, ftp, WO.isHard);
    return c ? { id: c.id, n: c.n, min: Math.max(1, Math.round(WT.wkDur(c.s) / 60)), s: c.s, ...(c.c ? { c: c.c } : {}) } : null; };
  const quality = f => { const l = WO.WORKOUTS.filter(w => WO.rideCat(w) === f); return (l.find(w => w.coach) || l[0])?.id || null; };
  const focus = focusOf(all.filter(e => e.day >= addDays(day, -28) && e.day <= addDays(day, 14)), catOf);
  return todayPick({ entries, score: r.score, yKind: I.yKind, hard2: I.hard2, focus, wk, quality, sleep });
}
