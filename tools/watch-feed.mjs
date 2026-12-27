// What the Garmin watch gets and sends besides strength (19.11.): its run / ride / more activities, Strava segments around it
// (through the account's Strava connection, server-side), and the routes the user sends to the watch from the phone.
// Wired into tools/watch-api.mjs (auth, per-watch rate limit); the browser modules (sports.js, actimport.js, navroute.js,
// segtrack.js) are pure and loaded lazily, like kraftlib.js there. Formats: garmin/README.md.
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { shared } from './accounts-api.mjs';
import { stravaKnown, stravaToken, exploreSegs, segDetail, segCached, nearLimit } from './strava-api.mjs';

const { readJSON, writeJSON, userDir, count, MAX_FILES } = shared;
const EL = () => import('../js/elevation.js'), EB = () => import('../js/ebike.js');
const SP = () => import('../js/sports.js'), AI = () => import('../js/actimport.js'), NR = () => import('../js/navroute.js'), ST = () => import('../js/segtrack.js');
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().replace(/\s+/g, ' ').slice(0, n);
const r5 = v => Math.round(v * 1e5) / 1e5;
const cut = (s, n) => s.length <= n ? s : s.slice(0, n - 1).trim() + '.';
let lock = Promise.resolve(); // one writer at a time for the per-account files here (routes, Strava link, merges)
const serial = fn => { const run = lock.then(fn); lock = run.catch(() => {}); return run; };

/* ---- the account's Strava connection: Strava keys belong to a browser, so the phone tells the host which one is the account's ---- */
const linkFile = uid => join(userDir(uid), 'strava-link.json');
/** phone calls to /api/watch/* (and since 23.11. a signed-in browser's /api/strava/status|activities) carry X-Strava-Key when connected to Strava: remembered for the account (never sent back) */
export async function linkStrava(req, uid) {
  const k = String(req.headers['x-strava-key'] || ''); if (!k || !(await stravaKnown(k))) return;
  const f = linkFile(uid), old = await readJSON(f, null); if (old?.key === k && Date.now() - (old.at || 0) < 36e5) return; // hourly: the newest account using a key gets its background import (strava-auto.mjs)
  await serial(() => writeJSON(f, { key: k, at: Date.now() }));
}

/* ---- POST /api/watch/activity: a run / ride / more recording, stored like a manual "+ Add activity" entry ---- */
const ACT = { id: 1, type: 1, start: 1, duration: 1, moving: 1, dist: 1, climb: 1, hr: 1, maxHr: 1, kcal: 1, power: 0, laps: 0, maxPower: 0, np: 0, kj: 0, cad: 0, s: 0, wk: 0, wid: 0, st: 0, rt: 0, eb: 0, tr: 0 }; // 1 = required
/* 08.12. (owner: a workout ridden with the watch must show on Strava like one ridden on the TV): the trainer's structured workout.
 * wk = its title (60), wid = its id, st = its steps as ridden, one per planned step in order (at most ST_MAX):
 * [at, t, d, w, k, aw, ahr, acad, label?]: at = ride second it started (the series' clock) or -1 when never ridden, t = seconds ridden,
 * d = planned seconds (0 = open end), w = target W held (with the +/- offsets), k = 0 rest / 1 work / 2 warm-up / 3 cool-down,
 * aw / ahr / acad = avg W / bpm / rpm measured in the step (0 = unknown), label = the step's name (24, optional).
 * The host names the Strava activity with them once it is linked (tools/strava-note.mjs). */
const ST_MAX = 400, ST_HI = [86400, 86400, 86400, 3000, 3, 3000, 250, 250];
function steps(st) {
  if (st == null) return null;
  if (!Array.isArray(st) || !st.length || st.length > ST_MAX) throw new Error(`st: 1 to ${ST_MAX} steps.`);
  return st.map(x => {
    if (!Array.isArray(x) || x.length < 8 || x.length > 9) throw new Error('st: [at, t, d, w, k, aw, ahr, acad, label?] each.');
    const v = x.slice(0, 8).map((n, i) => { if (typeof n !== 'number' || !Number.isFinite(n) || n < (i === 0 ? -1 : 0) || n > ST_HI[i]) throw new Error(`st: value ${i + 1} out of range.`); return Math.round(n); });
    if (x.length === 9) { if (typeof x[8] !== 'string') throw new Error('st: the label is a string.'); const l = clean(x[8], 24); if (l) v.push(l); }
    return v;
  });
}
/** 23.12. (watch 1.15.0, a planned route ridden on the trainer): eb = the simulated e-bike { n (name, 20), used (Wh), left (% of the battery) } */
function ebike(e) {
  if (e == null) return null;
  if (typeof e !== 'object' || Array.isArray(e)) throw new Error('eb: { n, used, left }.');
  for (const k of Object.keys(e)) if (!['n', 'used', 'left'].includes(k)) throw new Error(`eb: unknown key "${clean(k, 20)}".`);
  const q = (k, hi) => { const v = e[k]; if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > hi) throw new Error(`eb.${k}: 0 to ${hi}.`); return Math.round(v); };
  if (typeof e.n !== 'string') throw new Error('eb.n: the bike (text).');
  return { n: clean(e.n, 20) || 'E-bike', used: q('used', 4000), left: q('left', 100) };
}
/** 23.11. (the indoor trainer): s = { dt (s per value), pw, cad, hr, tgt (W) }: one value per dt seconds, at most 400 each, all the same length */
const SER = { pw: 3000, cad: 250, hr: 250, tgt: 2000 }, SER_MAX = 400;
function series(s) {
  if (s == null) return null;
  if (typeof s !== 'object' || Array.isArray(s)) throw new Error('s: { dt, pw, cad, hr, tgt }.');
  for (const k of Object.keys(s)) if (k !== 'dt' && !Object.hasOwn(SER, k)) throw new Error(`s: unknown key "${clean(k, 20)}".`);
  if (!Number.isInteger(s.dt) || s.dt < 1 || s.dt > 600) throw new Error('s.dt: 1 to 600 s.');
  const n = Array.isArray(s.pw) ? s.pw.length : -1; if (n < 1 || n > SER_MAX) throw new Error(`s.pw: 1 to ${SER_MAX} values.`);
  const out = { dt: s.dt };
  for (const [k, hi] of Object.entries(SER)) {
    const a = s[k] ?? (k === 'pw' ? null : Array(n).fill(0)); if (!Array.isArray(a) || a.length !== n) throw new Error(`s.${k}: ${n} values like s.pw.`);
    if (a.some(v => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > hi)) throw new Error(`s.${k}: 0 to ${hi}.`);
    out[k] = a.map(Math.round);
  }
  return out;
}
/** strict check of the watch's JSON: { error } or the normalised values */
export async function validateAct(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'Body must be a JSON object.' };
  for (const k of Object.keys(b)) if (!Object.hasOwn(ACT, k)) return { error: `unknown key "${clean(k, 20)}".` };
  for (const [k, req] of Object.entries(ACT)) if (req && b[k] == null) return { error: k + ' missing.' };
  const id = b.id; if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(id)) return { error: 'id: 6–40 letters, digits, _ or -.' };
  const { STRAVA } = await SP(); if (typeof b.type !== 'string' || !Object.hasOwn(STRAVA, b.type)) return { error: 'type: a Strava sport type (Run, Ride, Hike …).' };
  const num = (k, lo, hi) => { const v = b[k]; if (v == null) return 0; if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new Error(`${k}: ${lo} to ${hi}.`); return Math.round(v); };
  try {
    let start = b.start; if (typeof start !== 'number' || !(start > 0)) return { error: 'start: Unix seconds.' };
    if (start < 1e11) start *= 1000; start = Math.round(start); // Unix seconds from the watch (32-bit numbers); ms are taken too
    const now = Date.now(); if (start > now + 10 * 60e3 || start < now - 60 * 864e5) return { error: 'start is not within the last 60 days.' };
    const v = { id, type: b.type, start, duration: num('duration', 1, 86400), moving: num('moving', 0, 86400), dist: num('dist', 0, 1e6), climb: num('climb', 0, 20000),
      hr: num('hr', 0, 250), maxHr: num('maxHr', 0, 250), kcal: num('kcal', 0, 20000), power: num('power', 0, 3000), laps: num('laps', 0, 1000),
      maxPower: num('maxPower', 0, 3000), np: num('np', 0, 3000), kj: num('kj', 0, 20000), cad: num('cad', 0, 250), s: series(b.s), st: steps(b.st),
      wk: b.wk == null ? '' : typeof b.wk === 'string' ? clean(b.wk, 60) : null, wid: b.wid == null ? '' : typeof b.wid === 'string' && /^[\w-]{1,64}$/.test(b.wid) ? b.wid : null,
      rt: b.rt == null ? '' : typeof b.rt === 'string' && /^[\w-]{1,64}$/.test(b.rt) ? b.rt : null, eb: ebike(b.eb), tr: b.tr == null ? '' : typeof b.tr === 'string' ? b.tr : null }; // 27.12.: the trainer's Bluetooth name (watch 1.15.1), for the account's list of trainers (watch-api.mjs)
    if (v.wk === null) return { error: 'wk: the workout title (text).' }; if (v.wid === null) return { error: 'wid: a workout id.' }; if (v.rt === null) return { error: 'rt: a route id.' }; if (v.tr === null) return { error: 'tr: the trainer (text).' };
    if (v.moving > v.duration + 60) return { error: 'moving: at most the duration.' };
    if (v.hr && v.hr < 25) v.hr = 0; if (v.maxHr && v.maxHr < 25) v.maxHr = 0; // a sensor that is not worn
    return v;
  } catch (e) { return { error: e.message }; }
}
/** the ride record, the same shape as js/addact.js saves a manual entry (js/actimport.js fromEntry), source 'watch' */
export async function toActivity(v) {
  const { fromEntry } = await AI();
  const r = fromEntry({ sportType: v.type, start: v.start, duration: v.moving || v.duration, elapsed: v.duration, distance: v.dist, gain: v.climb, avgHr: v.hr, maxHr: Math.max(v.maxHr, v.hr), kcal: v.kcal, avgPower: v.power,
    maxPower: Math.max(v.maxPower, v.power), np: v.np, kj: v.kj, samples: samplesOf(v.s) }, 'watch', 'watch-' + v.id);
  if (v.cad) r.avgCad = v.cad;
  if (v.s) r.ergTarget = v.s.tgt; // the trainer's ERG target per sample (23.11.)
  if (v.wk) r.wkName = v.wk; if (v.wid) r.wkId = v.wid; // 08.12.: the structured workout (not workoutId: that one means a RIDEFRAME definition ridden second by second)
  if (v.st) { const { fromWatchSteps } = await import('../js/workoutlaps.js'), w = fromWatchSteps(v.st); if (w) r.wSteps = w; }
  if (v.rt) r.wRoute = v.rt; if (v.eb) r.ebike = v.eb; // 23.12.: the planned route it rode and the simulated e-bike's battery
  if (v.type === 'VirtualRide') r.outdoor = false; // the indoor trainer: never a track
  if (v.laps) r.nLaps = v.laps; // a count (rides keep their laps as a list in laps) if (v.dist > 0 && v.type !== 'VirtualRide' && v.type !== 'VirtualRun') r.outdoor = true;
  return r;
}
/** the series as ride samples [sec, metres, watts, km/h, cadence, bpm] (js/actfile.js), one per dt seconds, at the middle of its span */
const samplesOf = s => s ? s.pw.map((pw, i) => [Math.round((i + .5) * s.dt), 0, pw, 0, s.cad[i], s.hr[i]]) : null;
/** the account's rides around a start (± 1 day), full records; the leaderboard's summary cache keeps this cheap */
async function ridesNear(uid, start) {
  const rd = join(userDir(uid), 'rides'), out = [];
  for (const f of (await readdir(rd).catch(() => [])).filter(x => x.endsWith('.json'))) {
    const fp = join(rd, f), st = await stat(fp).catch(() => null); if (!st) continue;
    let s = shared.sums.get(fp); if (!s || s.m !== st.mtimeMs) { const r = await readJSON(fp, null); s = shared.summary(st.mtimeMs, r); shared.sums.set(fp, s); }
    if (Math.abs((s.date || 0) - start) > 864e5) continue;
    const r = await readJSON(fp, null); if (r?.id) out.push({ f: fp, r });
  }
  return out;
}
/** stores one watch activity: [status, answer]. Idempotent by id. When the Strava import brought the same session first, the
 *  watch's numbers go into that record (one entry); the other way round the phone's import links them (actimport.js). */
export async function storeActivity(uid, v) {
  const dir = join(userDir(uid), 'rides'), f = join(dir, 'watch-' + v.id + '.json');
  return serial(async () => {
    if (await readJSON(f, null)) return [200, { ok: true, id: 'watch-' + v.id, dup: true }];
    const rec = await toActivity(v), near = await ridesNear(uid, v.start), { sameAct, mergeAct } = await AI();
    const merged = near.find(x => x.r.watch === v.id); if (merged) return [200, { ok: true, id: merged.r.id, dup: true, merged: true }];
    const twin = near.find(x => x.r.source === 'strava' && sameAct(rec, x.r));
    if (twin) { const m = { ...mergeAct(twin.r, rec), watch: v.id }; if (!twin.r.samples?.length && rec.samples?.length) { m.samples = rec.samples; if (rec.avgCad && !m.avgCad) m.avgCad = rec.avgCad; if (rec.ergTarget) m.ergTarget = rec.ergTarget; }
      for (const k of ['wkName', 'wkId', 'wSteps']) if (rec[k] != null) m[k] = rec[k]; // the workout: the host names the Strava activity with it (strava-note.mjs)
      await writeJSON(twin.f, m); return [200, { ok: true, id: m.id, merged: true }]; }
    if (await count(dir) >= MAX_FILES) return [507, { error: 'Storage for this account is full.' }];
    await writeJSON(f, rec); return [200, { ok: true, id: rec.id }];
  });
}
/** a watch strength session (tools/watch-api.mjs toRecord) whose Strava WeightTraining copy was imported first: linked to it, so
 *  the feed shows one entry (actimport.js collapse) and the import never adds it again */
export async function linkStrength(uid, rec) {
  const { sameAct, sidOf } = await AI(), k = { ...rec, kraft: true, date: rec.start };
  const twin = (await ridesNear(uid, rec.start)).find(x => x.r.source === 'strava' && sameAct(k, x.r));
  if (twin && !sidOf(rec)) { rec.stravaId = sidOf(twin.r); rec.strava = twin.r.strava; if (!rec.avgHr && twin.r.avgHr) { rec.avgHr = twin.r.avgHr; if (twin.r.maxHr) rec.maxHr = twin.r.maxHr; } }
  return rec;
}

/* ---- GET /api/watch/segments?lat=&lon=&type=run|ride: Strava segments near the watch, nearest first ---- */
const segCache = new Map(); // watch hash | type | rounded position -> { at, v }
const SEG_MS = 5 * 60e3, SEG_MAX = 8, SEG_PTS = 40, SEG_BYTES = 8192, NEW_DETAILS = 3;
export function segQuery(q) {
  const lat = Number(q.get('lat')), lon = Number(q.get('lon')), type = q.get('type');
  if (!q.has('lat') || !q.has('lon') || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { error: 'lat, lon: a position in degrees.' };
  if (type !== 'run' && type !== 'ride') return { error: 'type: run or ride.' };
  return { lat, lon, type };
}
export async function segmentsFor(w, { lat, lon, type }) {
  const ck = `${w.h}|${type}|${lat.toFixed(2)},${lon.toFixed(2)}`, c = segCache.get(ck); // ~1 km: a watch asking again (retry, every 3 km) costs no Strava call
  if (c && Date.now() - c.at < SEG_MS) return c.v;
  const link = await readJSON(linkFile(w.u.id), null), tok = link?.key ? await stravaToken(link.key) : null;
  if (!tok) return { segs: [], strava: false };
  const d = .06, ex = await exploreSegs(tok, [lat - d, lon - d * 2, lat + d, lon + d * 2], type === 'run' ? 'running' : 'riding'); // the phone's box (outdoor.js loadSegs)
  if (!ex) return { segs: [], strava: true, limited: nearLimit() }; // not cached: the next call may get through
  const { decode } = await ST(), { simplify, dist } = await NR(), me = [lat, lon];
  const list = ex.map(e => ({ e, pts: typeof e.points === 'string' ? decode(e.points) : [] })).filter(x => x.pts.length > 1 && /^\d{1,20}$/.test(String(x.e.id_str ?? x.e.id)))
    .map(x => ({ ...x, d: dist(me, x.pts[0]) })).sort((a, b) => a.d - b.d).slice(0, SEG_MAX);
  let asked = 0; const segs = [];
  for (const { e, pts } of list) {
    const id = String(e.id_str ?? e.id); let det = segCached(link.key, id);
    if (!det && asked < NEW_DETAILS && !nearLimit()) { asked++; const [code, v] = await segDetail(link.key, tok, id); if (code === 200) det = v; } // PR and KOM: a few new ones per call, 24 h cached
    segs.push({ id, n: cut(clean(e.name, 80) || 'Segment', 24), len: Math.round(+e.distance || 0), pr: Math.round(+det?.pr || 0), kom: Math.round(+det?.komS || 0), p: simplify(pts, SEG_PTS).map(q => [r5(q[0]), r5(q[1])]) });
  }
  const v = { segs, strava: true }; while (segs.length && JSON.stringify(v).length >= SEG_BYTES) segs.pop();
  segCache.set(ck, { at: Date.now(), v }); if (segCache.size > 2000) segCache.clear();
  return v;
}

/* ---- routes for the watch: the phone sends a simplified copy (PUT / DELETE, max 20), the watch lists and loads them ---- */
const routeFile = uid => join(userDir(uid), 'watch-routes.json');
const MAX_ROUTES = 20, KEEP_PTS = 500, WATCH_PTS = 200, ROUTE_BYTES = 12288, PROF_PTS = 600, MAX_LEGS = 12, WATCH_PROF = 300, PROF_BYTES = 8000;
const routesOf = async uid => { const j = await readJSON(routeFile(uid), null); return Array.isArray(j?.routes) ? j.routes : []; };
/** the phone's route (js/navroute.js makeRoute: { name, pts: [[lat, lon, ele|null]] }) -> { error } or the copy to keep */
export async function validateRoute(id, b) {
  if (!/^[\w-]{1,64}$/.test(id)) return { error: 'id: 1–64 letters, digits, _ or -.' };
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'Body must be a JSON object.' };
  const name = clean(b.name, 80); if (!name) return { error: 'name: 1 to 80 characters.' };
  if (!Array.isArray(b.pts) || b.pts.length < 2 || b.pts.length > 5000) return { error: 'pts: 2 to 5000 points.' };
  const pts = [];
  for (const p of b.pts) {
    if (!Array.isArray(p) || p.length < 2 || p.length > 3) return { error: 'pts: [lat, lon, ele?] each.' };
    const [la, lo, el] = p; if (typeof la !== 'number' || typeof lo !== 'number' || !(Math.abs(la) <= 90) || !(Math.abs(lo) <= 180)) return { error: 'pts: lat -90..90, lon -180..180.' };
    if (el != null && (typeof el !== 'number' || !Number.isFinite(el) || Math.abs(el) > 9000)) return { error: 'pts: ele in metres or null.' };
    pts.push([la, lo, el ?? null]);
  }
  const { simplify, dist, climbOf } = await NR(), s = simplify(pts, KEEP_PTS).map(q => [+q[0].toFixed(6), +q[1].toFixed(6), q[2] != null ? Math.round(q[2] * 10) / 10 : null]);
  let len = 0; for (let i = 1; i < s.length; i++) len += dist(s[i - 1], s[i]); const cl = climbOf(s);
  if (len < 50) return { error: 'The route is shorter than 50 m.' };
  // 23.12.: the height profile (js/elevation.js; the phone sends the route's own, else it is made from the sent points), the stages'
  // ends in profile metres and the e-bike plan (js/ebike.js watchPlan) for the route ride on the trainer
  const E = await EL(); let prof = null;
  if (b.prof != null) {
    const d = b.prof?.d, e = b.prof?.e;
    if (!Array.isArray(d) || !Array.isArray(e) || d.length !== e.length || d.length < 2 || d.length > PROF_PTS) return { error: `prof: d and e with 2 to ${PROF_PTS} points each.` };
    if (d[0] !== 0 || !d.every((x, i) => Number.isInteger(x) && x >= 0 && x <= 2e6 && (i === 0 || x > d[i - 1]))) return { error: 'prof.d: whole metres from 0, ascending.' };
    if (!e.every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 9000)) return { error: 'prof.e: heights in metres.' };
    prof = { d: [...d], e: e.map(x => Math.round(x * 10) / 10) };
  } else { const p = E.buildProfile(pts); if (p) prof = { d: p.d, e: p.e }; }
  const out = { id, name, dist: Math.round(len), climb: Math.round(cl[cl.length - 1]), at: Date.now(), pts: s };
  if (prof) { out.prof = prof; out.climb = E.totals(prof).up; if (b.prof != null) out.dist = prof.d[prof.d.length - 1]; } // the phone's own profile: its length is the route's (the kept points cut corners)
  if (b.legs != null) {
    if (!Array.isArray(b.legs) || b.legs.length > MAX_LEGS || !b.legs.every((x, i) => Number.isInteger(x) && x > 0 && x <= 2e6 && (i === 0 || x > b.legs[i - 1]))) return { error: `legs: up to ${MAX_LEGS} ascending metres.` };
    if (b.legs.length) out.legs = [...b.legs];
  }
  if (b.eb != null) {
    if (!prof) return { error: 'eb: an e-bike plan needs a route with heights.' };
    const plan = (await EB()).validPlan(b.eb); if (!plan) return { error: 'eb: not a valid e-bike plan.' };
    out.eb = plan;
  }
  return out;
}
export const routeList = async uid => (await routesOf(uid)).sort((a, b) => b.at - a.at).slice(0, MAX_ROUTES).map(r => ({ id: r.id, name: r.name, dist: r.dist, climb: r.climb, at: r.at, ...(r.prof ? { h: 1 } : {}), ...(r.eb ? { eb: 1 } : {}) })); // 23.12.: h = has heights (trainer route ride), eb = e-bike plan
/** [status, answer]: replaces a route with the same id, refuses a 21st */
export function putRoute(uid, r) {
  return serial(async () => { const l = await routesOf(uid), i = l.findIndex(x => x.id === r.id);
    if (i < 0 && l.length >= MAX_ROUTES) return [409, { error: `Up to ${MAX_ROUTES} routes on the watch. Remove one first.` }];
    if (i < 0) l.push(r); else l[i] = r; await writeJSON(routeFile(uid), { routes: l });
    return [200, { ok: true, id: r.id, dist: r.dist, climb: r.climb, n: l.length }]; });
}
export function deleteRoute(uid, id) {
  return serial(async () => { const l = await routesOf(uid), k = l.filter(x => x.id !== id); if (k.length !== l.length) await writeJSON(routeFile(uid), { routes: k }); return [200, { ok: true, removed: k.length !== l.length }]; });
}
/** one route for the watch: at most 200 points with 5 decimals and the turns of js/navroute.js turnsOf as [metres along, L | R | U], under 12 KB */
export async function routeForWatch(uid, id) {
  const r = (await routesOf(uid)).find(x => x.id === id); if (!r) return null;
  const { simplify, turnsOf, dist } = await NR();
  for (let max = WATCH_PTS; max >= 20; max = Math.floor(max * .75)) {
    const p = simplify(r.pts, max).map(q => [r5(q[0]), r5(q[1])]); let len = 0; for (let i = 1; i < p.length; i++) len += dist(p[i - 1], p[i]);
    const turns = p.length > 2 ? turnsOf(p).slice(0, 80).map(t => [t.at, t.dir === 'uturn' ? 'U' : t.dir === 'left' ? 'L' : 'R']) : [];
    const v = { id: r.id, name: cut(r.name, 24), dist: Math.round(len), climb: r.climb, p, turns };
    if (JSON.stringify(v).length < ROUTE_BYTES) return v;
  }
  return null;
}
/** 23.12.: the height profile of one route for the watch's route ride on the trainer (garmin/README.md, 1.15.0):
 *  { id, name (<= 24), dist (m, the profile's length), climb, e0 (dm), dd (metre deltas), de (decimetre deltas; point k is at
 *    sum(dd[0..k-1]) m and e0 + sum(de[0..k-1]) dm, point 0 = (0, e0); at most 300 points), st (metres where each stage ends, the
 *    last = dist), ph: [kg x10, crr x10000, cda x100] (the plain bike: rider + bike), eb? (the e-bike plan) }, under 8 KB.
 *  -> null = no such route, { error } = it has no heights. S = the account's settings (riderKg, bikeKg). */
export async function profileForWatch(uid, id, S = {}) {
  const r = (await routesOf(uid)).find(x => x.id === id); if (!r) return null;
  if (!r.prof) return { error: 'This route has no heights.' };
  const E = await EL(), end = r.prof.d[r.prof.d.length - 1];
  const kg = v => typeof v === 'number' && v > 0 ? v : null, rk = kg(S.riderKg) ?? 75, bk = kg(S.bikeKg) ?? 9;
  const ph = [Math.round(Math.min(250, Math.max(30, rk + bk)) * 10), 50, 32];
  const st = [...(r.legs || []).filter(x => x > 0 && x < end), end];
  for (let max = WATCH_PROF; max >= 20; max = Math.floor(max * .8)) {
    const p = E.reduce(r.prof, 0.5, max), d = p.d.map(Math.round), e = p.e.map(x => Math.round(x * 10));
    const dd = [], de = []; for (let i = 1; i < d.length; i++) { dd.push(d[i] - d[i - 1]); de.push(e[i] - e[i - 1]); }
    let up = 0; for (const x of de) if (x > 0) up += x;
    const v = { id: r.id, name: cut(r.name, 24), dist: end, climb: Math.round(up / 10), e0: e[0], dd, de, st, ph, ...(r.eb ? { eb: r.eb } : {}) };
    if (JSON.stringify(v).length < PROF_BYTES) return v;
  }
  return { error: 'This route has no heights.' };
}
