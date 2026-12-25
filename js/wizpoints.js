// Wizard points (owner 19.11.): the one currency of RIDEFRAME. Riding earns them, the shop (js/shop.js) turns them into looks
// for your rider. Per ride: 1 per km + 1 per 10 m climbed + half the training load (TSS-like: one hour exactly at FTP = 100),
// +25 for a passed wizard trial, +15 per won challenge (3 a ride at most). Under 10 minutes pays nothing. The day caps of the
// old wager stay (150 km, 3000 m). Strength after the ride pays per rep. Pure: no DOM, no storage (tools/wizpoints-test.mjs);
// the server (tools/accounts-api.mjs) uses the same wallet rules.
import { famOf, groupOf } from './sports.js';
import { sidOf, startOf } from './actimport.js';
export const WP = { hmPer: 10, loadDiv: 2, trial: 25, win: 15, winsCap: 3, minMin: 10, dayKm: 150, dayHm: 3000 };
export const PARTS = [['distance', 'Distance'], ['climbing', 'Climbing'], ['intensity', 'Intensity'], ['trial', 'Trial'], ['challenges', 'Challenges'], ['strength', 'Strength']];

/** training load of dt seconds at power W (TSS-like: (P/FTP)² × 100 per hour); 0 without power or FTP */
export const loadStep = (dt, power, ftp) => (power > 0 && ftp > 0 && dt > 0 ? dt * (power / ftp) ** 2 * 100 / 3600 : 0);

/** one ride's Wizard points with the breakdown; every part rounded on its own so the lines add up to the total */
export function ridePoints({ km = 0, hm = 0, load = 0, trials = 0, wins = 0, strength = 0, minutes = 0 } = {}) {
  const p = { distance: Math.round(Math.max(0, km)), climbing: Math.round(Math.max(0, hm) / WP.hmPer), intensity: Math.round(Math.max(0, load) / WP.loadDiv),
    trial: Math.max(0, trials | 0) * WP.trial, challenges: Math.min(WP.winsCap, Math.max(0, wins | 0)) * WP.win, strength: Math.max(0, Math.round(strength)) };
  if (!(minutes >= WP.minMin)) for (const k in p) p[k] = 0; // a ride under 10 minutes pays nothing
  p.total = PARTS.reduce((a, [k]) => a + p[k], 0);
  return p;
}
/** which of distance / climbing / intensity a ride's points came from: only for the week's colour of the world (king / devil / wizard) */
export const splitOf = p => ({ king: p.distance || 0, devil: p.climbing || 0, wizard: (p.intensity || 0) + (p.trial || 0) + (p.challenges || 0) });

// ---- strength after the ride (the inn): the same per-rep rates and caps as the old wager, now paid in Wizard points ----
export const STR_DAY = 30, STR_DAYS = 4; // points a day, days a week
export const EXERCISES = [ // per: reps (or minutes) for one point
  { id: 'pull', what: 'Pull-ups', per: 2 }, { id: 'push', what: 'Push-ups', per: 5 }, { id: 'sit', what: 'Sit-ups', per: 8 },
  { id: 'burpee', what: 'Burpees', per: 3, more: true }, { id: 'squat', what: 'Squats', per: 8, more: true }, { id: 'plank', what: 'Plank', per: 0.5, unit: 'min', more: true },
];
/** points for n reps (or minutes) of exercise e, capped by what is left today */
export const strengthPts = (e, n, left = STR_DAY) => Math.max(0, Math.min(left, Math.floor((+n || 0) / e.per)));

// ---- the wallet: L.wp = { earned, spent, owned: [ids], v: 1, credited?: { id: points } }, balance = earned + credited − spent.
// credited (25.12., creditActivities below) = recorded activities already looked at, oldest first, each with what it paid. They are
// never added to earned: that one merges by the higher value, the map by its union, so two devices neither lose nor double them ----
const num = (v, max = 1e8) => (Number.isFinite(+v) ? Math.max(0, Math.min(max, Math.round(+v))) : 0);
const ID = /^[a-z0-9-]{1,40}$/, ACT_ID = /^[A-Za-z][\w-]{0,63}$/, CREDITED_MAX = 500, CREDITED_PTS = 5000; // a letter first: number-like keys would lose their place in the map
const isMap = m => !!m && typeof m === 'object' && !Array.isArray(m);
const withCredited = (w, list) => (list.length ? { ...w, credited: Object.fromEntries(list.slice(-CREDITED_MAX)) } : w);
/** never trust a wallet from the network or an old save */
export function cleanWallet(w) {
  w = w && typeof w === 'object' ? w : {};
  return withCredited({ earned: num(w.earned), spent: num(w.spent), owned: [...new Set((Array.isArray(w.owned) ? w.owned : []).filter(x => typeof x === 'string' && ID.test(x)))].slice(0, 200), v: 1 },
    isMap(w.credited) ? Object.entries(w.credited).filter(([id]) => ACT_ID.test(id)).map(([id, p]) => [id, num(p, CREDITED_PTS)]) : []);
}
/** everything ever earned: ridden here plus the credited activities */
export const earnedOf = w => (w?.earned || 0) + (isMap(w?.credited) ? Object.values(w.credited).reduce((a, p) => a + (+p || 0), 0) : 0);
/** what you can spend (grant: the ?wp= test hook, in memory only) */
export const balanceOf = w => Math.max(0, Math.round(earnedOf(w) + (w?.grant || 0) - (w?.spent || 0)));
/** the union of two credited maps (the higher value wins), ordered by the distance from their ends, so the limit drops the oldest of both */
function mergeCredited(a, b) {
  const all = new Map();
  for (const l of [Object.entries(a || {}), Object.entries(b || {})]) l.forEach(([id, p], i) => { const o = all.get(id); all.set(id, { p: Math.max(p, o?.p || 0), back: Math.min(l.length - i, o?.back ?? Infinity) }); });
  return [...all].sort((x, y) => y[1].back - x[1].back).map(([id, o]) => [id, o.p]);
}
/** two devices / the server: the higher earned and spent win, owned and credited are unions (a second device never wipes a purchase,
 *  an old client without credited never makes a ride pay twice) */
export function mergeWallet(a, b) {
  const x = cleanWallet(a), y = cleanWallet(b);
  return withCredited({ earned: Math.max(x.earned, y.earned), spent: Math.max(x.spent, y.spent), owned: [...new Set([...x.owned, ...y.owned])], v: 1 }, mergeCredited(x.credited, y.credited));
}
const sum3 = p => (p ? (+p.wizard || 0) + (+p.king || 0) + (+p.devil || 0) : 0);
/** one-time move from the three-figure wager: the lifetime's worth (km + Hm / 10) plus this week's old points. Returns true when it ran. */
export function migrateLedger(L, week) {
  if (L.wp && L.wp.v) return false;
  const old = L.week === week ? Math.round(sum3(L.pts)) : 0;
  L.wp = { ...cleanWallet(null), earned: Math.round((+L.life?.km || 0) + (+L.life?.hm || 0) / WP.hmPer) + old };
  if (L.week === week) L.weekWp = old;
  return true;
}
/** book n points: wallet and this week's total (the leaderboard) */
export function earn(L, n) { n = Math.max(0, Math.round(n || 0)); L.wp.earned += n; L.weekWp = (L.weekWp || 0) + n; return n; }

// ---- rides recorded with the Garmin watch (owner 25.12.: above all the outdoor rides must earn points for the shop): with our watch
// app (source 'watch', or a Strava record it was merged into: watch = its id), or with Garmin's own app, which arrives through Strava ----
/** Monday-based week key in local time, e.g. "2026-11-09" (the Monday) */
export function weekKey(t = Date.now()) {
  const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const CREDIT_DAYS = 30; // older rides are not paid any more
/** a recorded activity's points from its summary (distance and gain in m, duration in s, np / avgPower in W), like ridePoints;
 *  null when it is no bike ride. Without power or FTP only distance and climbing count; Strava's average watts may be a guess, so of a
 *  Strava record only np counts (js/actimport.js fromStrava keeps it for measured power only). left = what the day caps still allow. */
export function activityPoints(rec, ftp = 0, left = { km: WP.dayKm, hm: WP.dayHm }) {
  if (!rec?.sportType || famOf(groupOf(rec.sportType)) !== 'bike') return null;
  const sec = Math.max(0, +rec.duration || 0);
  return ridePoints({ km: Math.min(left.km, Math.max(0, +rec.distance || 0) / 1000), hm: Math.min(left.hm, Math.max(0, +rec.gain || 0)),
    load: loadStep(sec, +rec.np > 0 ? +rec.np : rec.source === 'strava' ? 0 : +rec.avgPower || 0, +ftp || 0), minutes: sec / 60 });
}
/** ridden in the 3D app, so already paid by js/story.js: no source, no sport type, not the phone's own pages (like js/fitness.js sportOf 'world') */
const in3D = r => !r.kraft && !r.source && !r.sportType && r.sport !== 'run' && !['outdoor', 'run', 'pure', 'ext'].includes(r.routeId);
/** the key an activity is paid under, null = never paid here. A watch ride has the same key whichever copy came first; a Strava record
 *  counts when it was ridden outside (js/actimport.js plan already keeps the uploads of our own rides out) */
function creditKey(r) {
  if (!r || r.kraft) return null;
  const id = r.source === 'watch' ? (/^watch-/.test(r.id) ? r.id : null) : r.source !== 'strava' ? null
    : r.watch ? 'watch-' + r.watch : r.sportType !== 'VirtualRide' && r.outdoor !== false ? r.id : null;
  return id && ACT_ID.test(id) ? id : null;
}
const spanOf = r => { const a = startOf(r); return [a, a + Math.max(1, +r.elapsed || +r.duration || 0) * 1000]; };
/** more than half of a's time is also b's */
const covered = (a, b) => { const [a0, a1] = spanOf(a), [b0, b1] = spanOf(b); return Math.min(a1, b1) - Math.max(a0, b0) > (a1 - a0) / 2; };
/** pays every recorded ride of the last 30 days that is not in L.wp.credited yet; call it only after the account's wallet was merged into
 *  L, with all rides of the device. Not paid (remembered with 0): what is linked to a 3D ride or shares more than half its time with one,
 *  or with a ride paid under another key. The points go into the credited map, a ride of this week also into this week's total. The day
 *  caps run over all rides of a calendar day in this pass. Returns the newly paid ones [{ id, points, parts, start, indoor }]. */
export function creditActivities(L, list, { ftp = 0, now = Date.now() } = {}) {
  const C = cleanWallet(L.wp).credited || {}, has = id => Object.hasOwn(C, id), days = new Map(), paid = []; list = (list || []).filter(Boolean);
  const world = list.filter(in3D), sids = new Set(world.map(sidOf).filter(Boolean));
  const all = list.map(r => ({ r, id: creditKey(r), start: startOf(r) })).filter(c => c.id && activityPoints(c.r, ftp)), done = c => has(c.id) || has(c.r.id); // paid as a Strava record before the watch's copy was merged into it
  const got = all.filter(c => C[c.id] > 0 || C[c.r.id] > 0).map(c => c.r), watch = c => c.id.startsWith('watch-');
  const due = all.filter(c => !done(c) && c.start >= now - CREDIT_DAYS * 864e5).sort((a, b) => watch(b) - watch(a) || a.start - b.start); // the watch's own numbers before a Strava copy
  for (const { r, id, start } of due) {
    if (has(id)) continue;
    const twice = sids.has(sidOf(r)) || [...world, ...got].some(x => covered(r, x)), day = new Date(start).toDateString(), left = days.get(day) || { km: WP.dayKm, hm: WP.dayHm };
    const parts = activityPoints(r, ftp, left), points = twice ? 0 : Math.min(CREDITED_PTS, parts.total);
    C[id] = points; if (!points) continue;
    days.set(day, { km: Math.max(0, left.km - (+r.distance || 0) / 1000), hm: Math.max(0, left.hm - (+r.gain || 0)) }); got.push(r);
    if (weekKey(start) === L.week) L.weekWp = (L.weekWp || 0) + points;
    paid.push({ id, points, parts, start, indoor: groupOf(r.sportType) === 'trainer' });
  }
  delete L.wp.credited; Object.assign(L.wp, withCredited({}, Object.entries(C)));
  return paid;
}
/** the toast: "+128 Wizard points · Outdoor ride 24 Dec", "+312 Wizard points · 3 watch rides" (with rides from Strava: "3 rides") */
export const creditText = paid => `+${fmtWp(paid.reduce((a, p) => a + p.points, 0))} Wizard points · ` + (paid.length > 1 ? `${paid.length} ${paid.every(p => p.id.startsWith('watch-')) ? 'watch rides' : 'rides'}`
  : `${paid[0].indoor ? 'Indoor' : 'Outdoor'} ride ${new Date(paid[0].start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`);
/** "1 240": thin-space thousands like the spec's "🧙 1 240" */
export const fmtWp = n => Math.round(+n || 0).toLocaleString('en-GB').replace(/,/g, ' ');
