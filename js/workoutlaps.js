// A structured workout as Strava should show it (owner 08.12.: "in the activity one sees what was really done: every interval its own
// lap, and the description lists the intervals with what was reached"). Pure functions, no DOM, no storage (tools/workoutlaps-test.mjs);
// used by the trainer ride (js/ride.js), Pure (js/pure.js), the upload (js/stravaup.js, js/tcx.js) and the host for watch rides
// (tools/strava-note.mjs).
//
// · While riding the recorder calls logTick() every tick with the index of the step running now, the ride second and the target in W
//   (with the rider's +/- offsets and Pure's intensity), and logDone() when the last step ends. Paused time never counts (the ride
//   clock stops), "Next step" just moves the index on, a workout ended early simply stops logging.
// · riddenSteps() turns that log into rec.wSteps: every planned step once, in order:
//   { l: label, k: 'warm' | 'work' | 'rest' | 'cool', at: ride second it started (null: never ridden), t: seconds ridden, d: planned s,
//     w: target W (time-weighted, 0 = none), s?: 'x' skipped (Next before its end, or 0 s) | 'p' partial (the workout or the ride
//     ended inside it) | 'n' not reached, o?: 1 (ends by lap / distance / … : no planned length), f?: 1 (no power target) }
// · stepsOfRec(): rec.wSteps, or for rides from before 08.12. the planned times, only when the saved intervals (rec.ivs) prove that
//   nothing was skipped or cut (else null: no interval laps rather than wrong ones).
// · workoutMarks(): lap marks at every step boundary, merged with the ride's own marks (climbs, the lap button) outside the workout.
// · workoutSummary() / workoutText(): the per-interval table and the compact text for the Strava description.

export const HARD = 88;
const RESTY = /^(rest|float|spin|easy|recover|recovery|warm|cool|build|ramp)/i;
const PREP = /^(warm-?up|opener|spin|build)/i;
const lab = s => String(s?.label || '').trim();
const pctAvg = s => s.pct2 != null ? (s.pct + s.pct2) / 2 : s.pct;
const TYPE = { warmup: 'warm', cooldown: 'cool', recover: 'rest', rest: 'rest', work: 'work' };

/** 'warm' | 'work' | 'rest' | 'cool' for every step of a workout definition ({ steps: [{ dur, pct, pct2?, label, type?, free? }] }):
 *  work = a builder step of type work, else a step at >= 88 % FTP that is no warm-up / opener / spin, or (workouts with nothing that
 *  hard: tempo, endurance) the hardest steps that are not labelled as rest. Before the first work step warm-up, after the last cool-down. */
export function kindsOf(steps = []) {
  const typed = s => TYPE[s.type], easyName = s => PREP.test(lab(s)) || RESTY.test(lab(s));
  const top = Math.max(0, ...steps.filter(s => typed(s) ? typed(s) === 'work' : !easyName(s)).map(pctAvg)), lim = Math.min(HARD, top * 0.9);
  const work = steps.map(s => typed(s) ? typed(s) === 'work' : !easyName(s) && top > 0 && pctAvg(s) >= lim);
  const a = work.indexOf(true), b = work.lastIndexOf(true);
  return steps.map((s, i) => work[i] ? 'work' : typed(s) === 'warm' || typed(s) === 'cool' ? typed(s) : a < 0 || i < a ? 'warm' : i > b ? 'cool' : 'rest');
}

/* ---- recording ---- */
export const newLog = () => ({ s: [], last: null, end: null });
/** one tick of the workout: i = step running now, t = ride second at the end of the tick, w = its target in W (null / 0: none),
 *  dt = seconds of this tick, at = the ride second this step started when the recorder knows it (js/workouts.js run.t0); else the
 *  first step started with this tick and a later one at its end (a step boundary is crossed at t) */
export function logTick(log, i, t, w, dt = 0, at = null) {
  if (!log || !(i >= 0)) return log;
  const e = log.s[i] ||= { at: Math.round(Math.max(0, at != null && at <= t ? at : log.s.some(Boolean) ? t : t - (dt > 0 ? dt : 0)) * 10) / 10, ws: 0, n: 0 };
  if (w > 0 && dt > 0) { e.ws += w * dt; e.n += dt; }
  log.last = t; return log;
}
/** the last step ended at ride second t (the workout is done: what follows is riding on freely); default: the last tick logged */
export function logDone(log, t = log?.last) { if (log && log.end == null && t != null) { log.end = t; log.last = t; } return log; }

/** rec.wSteps from a log. workout = the definition (its planned steps), o.ftp for the planned targets of steps never ridden */
export function riddenSteps(workout, log, o = {}) {
  const st = workout?.steps; if (!st?.length || !log?.s?.some(Boolean)) return undefined;
  const ftp = o.ftp || 0, kinds = kindsOf(st), S = log.s, end = log.end ?? log.last ?? 0;
  let lastI = -1; S.forEach((e, i) => { if (e) lastI = i; });
  const nextAt = i => { for (let j = i + 1; j < S.length; j++) if (S[j]) return S[j].at; return null; };
  return st.map((s, i) => {
    const e = S[i], open = !!s.end && s.end.kind !== 'time', d = Math.round(s.dur || 0);
    const plan = s.free ? 0 : Math.round((s.watts && s.pct2 == null ? s.watts : pctAvg(s) / 100 * ftp) || 0);
    const r = { l: lab(s) || 'Step', k: kinds[i], at: e ? Math.round(e.at) : null, t: 0, d, w: e?.n > 0 ? Math.round(e.ws / e.n) : plan };
    if (e) { const b = nextAt(i) ?? end; r.t = Math.max(0, Math.round(b - e.at)); }
    if (!e) r.s = i < lastI ? 'x' : 'n';
    else if (!open && r.t < d - 2) r.s = i < lastI || log.end != null ? 'x' : 'p';
    else if (r.t < 1) r.s = 'x';
    if (open) r.o = 1; if (s.free) r.f = 1;
    return r;
  });
}

/** the steps of a saved ride: rec.wSteps, else (rides from before 08.12.) the planned ones, but only when rec.ivs shows every hard
 *  interval where and as long as planned (nothing skipped, nothing cut, the workout ran to its end within the ride); else null */
export function stepsOfRec(rec, workout = null, ftp = 0) {
  if (Array.isArray(rec?.wSteps) && rec.wSteps.length) return rec.wSteps;
  const st = workout?.steps, ivs = (rec?.ivs || []).filter(x => x && x.at != null);
  if (!st?.length || !ivs.length || /\(ended early\)\s*$/.test(rec.workout || '') || st.some(s => s.end && s.end.kind !== 'time')) return null;
  const F = ftp || ivs.find(x => x.ftp)?.ftp || 0, starts = []; let s = 0; for (const x of st) { starts.push(s); s += x.dur; }
  const hard = st.map((x, i) => i).filter(i => st[i].pct >= HARD && st[i].dur >= 5); // the steps js/ivhistory.js intervalRecords saved
  if (hard.length !== ivs.length || ivs.some(x => x.part)) return null;
  const t0 = ivs[0].at - starts[hard[0]];
  if (!(t0 >= 0) || hard.some((i, k) => Math.abs(ivs[k].at - (t0 + starts[i])) > 2 || Math.abs(ivs[k].t - st[i].dur) > 2)) return null;
  const end = rec.duration || 0; // after the last interval the ride may end in the cool-down: what lies after the end was not ridden
  const kinds = kindsOf(st), adjE = rec.wAdjE || 0;
  return st.map((x, i) => { const k = hard.indexOf(i), base = x.free ? 0 : Math.round((x.watts && x.pct2 == null ? x.watts : pctAvg(x) / 100 * F) || 0);
    const at = Math.round(t0 + starts[i]), t = Math.max(0, Math.min(Math.round(x.dur), end - at));
    return { l: lab(x) || 'Step', k: kinds[i], at: t > 0 ? at : null, t, d: Math.round(x.dur), w: k >= 0 && ivs[k].target ? ivs[k].target : base && adjE && !x.free ? Math.max(50, base + adjE) : base,
      ...(t <= 0 ? { s: 'n' } : t < x.dur - 2 ? { s: 'p' } : {}), ...(x.free ? { f: 1 } : {}) }; });
}

/* ---- laps ---- */
/** { marks: lap starts in ride seconds (sorted), kindAt(t) } with the ride's own marks (climbs, lap button) kept outside the workout */
export function workoutMarks(steps, base = [], dur = Infinity) {
  const rid = (steps || []).filter(s => s.at != null && s.t >= 1);
  const own = [...new Set((base || []).map(Math.round))].filter(t => t > 0 && t < dur);
  if (!rid.length) return { marks: own.sort((a, b) => a - b), kindAt: () => null };
  const a = rid[0].at, b = Math.max(...rid.map(s => s.at + s.t)), cut = [];
  for (const s of rid) cut.push(s.at, s.at + s.t);
  const all = [...own.filter(t => t < a - 2 || t > b + 2), ...cut].map(Math.round).filter(t => t > 0 && t < dur).sort((x, y) => x - y);
  const marks = all.filter((t, i) => i === 0 || t - all[i - 1] >= 1);
  const kindAt = t => { const s = rid.find(x => t >= x.at - 0.5 && t < x.at + x.t - 0.5); return s ? s.k : null; };
  return { marks, kindAt };
}

/* ---- the result ---- */
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
/** per-interval table and sets. samples [t, d, W, km/h, rpm, bpm]. Returns null without work steps.
 *  { rows: [{ label, kind, target, planned, ridden, w, wMax, hr, cad, state }], work: rows of kind work, sets: [{ n, done, target, t, w, hr }],
 *    workT, workW, endedEarly, target (common work target or null), lo, hi } */
export function workoutSummary(rec, steps) {
  if (!steps?.length || !steps.some(s => s.k === 'work')) return null;
  const sm = rec?.samples || [];
  const seen = {}, many = {}; for (const s of steps) if (s.k === 'work') many[s.l] = (many[s.l] || 0) + 1;
  const lbl = s => s.k === 'work' && many[s.l] > 1 && !/\d/.test(s.l) ? `${s.l} ${seen[s.l] = (seen[s.l] || 0) + 1}` : s.l; // "Pyramid 3"; "VO2max 2/5" stays
  const rows = steps.map(s => {
    if (s.aw != null && s.t > 0) return { label: lbl(s), kind: s.k, target: s.f ? 0 : s.w || 0, planned: s.o ? 0 : s.d, ridden: s.t, w: s.aw || null, wMax: s.mw || null, hr: s.ahr || null, cad: s.acad || null, n: s.t, state: s.s || '' }; // measured per step (the watch)
    const x = s.at != null && s.t > 0 ? sm.filter(p => p[0] > s.at && p[0] <= s.at + s.t) : [];
    const ps = x.map(p => p[2] || 0), hr = x.map(p => p[5] || 0).filter(v => v > 0), cad = x.map(p => p[4] || 0).filter(v => v > 0);
    const label = lbl(s);
    return { label, kind: s.k, target: s.f ? 0 : s.w || 0, planned: s.o ? 0 : s.d, ridden: s.t, w: x.length ? Math.round(mean(ps)) : null, wMax: x.length ? Math.max(...ps) : null,
      hr: hr.length ? Math.round(mean(hr)) : null, cad: cad.length ? Math.round(mean(cad)) : null, n: x.length, state: s.s || '' };
  });
  const work = rows.filter(r => r.kind === 'work');
  const done = r => r.ridden > 0 && (!r.planned || r.ridden >= r.planned - 2) && r.state !== 'x';
  // sets: work steps in a row; a rest much longer than the usual one between them (3 min after 15 s floats) starts a new set
  const gaps = [], idx = rows.map((r, i) => r.kind === 'work' ? i : -1).filter(i => i >= 0);
  for (let k = 1; k < idx.length; k++) gaps.push(steps.slice(idx[k - 1] + 1, idx[k]).reduce((a, s) => a + (s.d || 0), 0));
  const med = gaps.length ? gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 0, lim = Math.max(60, 2 * med);
  const groups = [[work[0]]]; for (let k = 1; k < work.length; k++) { if (gaps[k - 1] > lim) groups.push([]); groups[groups.length - 1].push(work[k]); }
  const wavg = (list, f) => { let a = 0, t = 0; for (const r of list) if (r[f] > 0 && r.n > 0) { a += r[f] * r.n; t += r.n; } return t ? Math.round(a / t) : null; };
  const sets = groups.map(g => { const tg = g.map(r => r.target).filter(v => v > 0);
    return { n: g.length, done: g.filter(done).length, target: tg.length ? Math.round(mean(tg)) : 0, t: g.reduce((a, r) => a + r.ridden, 0), w: wavg(g, 'w'), hr: wavg(g, 'hr') }; });
  const tg = work.filter(r => r.ridden > 0 || r.state !== 'n').map(r => r.target).filter(v => v > 0), lo = tg.length ? Math.min(...tg) : 0, hi = tg.length ? Math.max(...tg) : 0;
  const ridden = work.filter(r => r.n > 0);
  return { rows, work, sets, workT: work.reduce((a, r) => a + r.ridden, 0), workW: wavg(ridden, 'w'), workHr: wavg(ridden, 'hr'), endedEarly: steps.some(s => s.s === 'n'),
    target: hi && hi - lo <= 5 ? Math.round(mean(tg)) : null, lo, hi, done: work.filter(done).length };
}

export const mmss = s => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const BRAND = /^\s*RIDEFRAME\b\s*[·:|\-–]?\s*/i;
/** "RIDEFRAME · name", never twice */
export const brand = name => `RIDEFRAME · ${String(name || '').replace(BRAND, '').trim() || 'Ride'}`;
export const branded = name => BRAND.test(String(name || ''));
/** the workout's title without the app's "(ended early)" */
export const titleOf = rec => String(rec?.wkName || rec?.workout || '').replace(/\s*\(ended early\)\s*$/, '').trim();
export const LIST_MAX = 12;
/** the compact plain text for the Strava description (English, a few lines, every line readable in the Strava app):
 *  title · target, then every work interval (up to 12) or one line per set, then work total and the ride */
export function workoutText(title, S, ride = {}) {
  if (!S) return '';
  const head = [title || 'Workout', S.target ? `target ${S.target} W` : S.hi ? `targets ${S.lo}–${S.hi} W` : '', S.endedEarly ? 'ended early' : ''].filter(Boolean).join(' · ');
  const bpm = v => v ? ` · ${v} bpm` : '', tg = t => t && !S.target ? ` (target ${t} W)` : '';
  const lines = [head];
  if (S.work.length <= LIST_MAX) {
    for (const r of S.work) {
      if (r.state === 'n') continue;
      if (r.state === 'x' && !(r.ridden > 0)) { lines.push(`${r.label}: skipped`); continue; }
      const len = r.planned && r.ridden < r.planned - 2 ? `${mmss(r.ridden)} of ${mmss(r.planned)}` : mmss(r.ridden);
      lines.push(`${r.label}: ${len} · avg ${r.w ?? '–'} W${tg(r.target)}${bpm(r.hr)}`);
    }
  } else {
    const one = S.sets.length === 1;
    S.sets.slice(0, LIST_MAX).forEach((s, i) => { if (!s.t && s.done === 0 && S.endedEarly) return lines.push(`${one ? 'Intervals' : 'Set ' + (i + 1)}: not ridden`);
      lines.push(`${one ? 'Intervals' : 'Set ' + (i + 1)}: ${s.done}/${s.n} · avg ${s.w ?? '–'} W${tg(s.target)}${bpm(s.hr)}`); });
    if (S.sets.length > LIST_MAX) lines.push(`… ${S.sets.length - LIST_MAX} more sets`);
  }
  const rideBits = [ride.t ? `ride ${mmss(ride.t)}` : '', ride.w ? `avg ${ride.w} W` : ''].filter(Boolean).join(', ');
  lines.push(`Work total ${mmss(S.workT)}${S.workW ? ` at ${S.workW} W` : ''}${rideBits ? ' · ' + rideBits : ''}`);
  return lines.join('\n').slice(0, 1500);
}

/** everything the upload needs from a saved ride: { steps, summary, title, text } or null (no structured workout to show) */
export function workoutForStrava(rec, workout = null, ftp = 0) {
  const steps = stepsOfRec(rec, workout, ftp); if (!steps) return null;
  const S = workoutSummary(rec, steps); if (!S || !S.work.some(r => r.ridden > 0)) return null; // not one interval ridden: nothing to show
  const title = titleOf(rec) || workout?.name || 'Workout';
  return { steps, summary: S, title, text: workoutText(title, S, { t: rec.duration, w: rec.avgPower }) };
}

/* ---- watch rides (tools/strava-note.mjs): the watch's own record reaches Strava through Garmin Connect, RIDEFRAME only names it ---- */
const WK = ['rest', 'work', 'warm', 'cool'];
/** the watch's steps as ridden (POST /api/watch/activity st: [[at, t, d, w, k, aw, ahr, acad, label?]]: at = ride second it started or
 *  -1, t = seconds ridden, d = planned (0 = open), w = target W held, k 0 rest / 1 work / 2 warm-up / 3 cool-down, aw / ahr / acad =
 *  avg W / bpm / rpm measured in the step (0 = unknown), label optional) -> rec.wSteps; undefined when unusable */
export function fromWatchSteps(st) {
  if (!Array.isArray(st) || !st.length) return undefined;
  let lastI = -1; st.forEach((x, i) => { if (x[0] >= 0 && x[1] > 0) lastI = i; });
  if (lastI < 0) return undefined;
  let n = 0; const name = x => typeof x[8] === 'string' && x[8] ? x[8] : '';
  return st.map((x, i) => { const [at, t, d, w, k, aw, ahr, acad] = x, kind = WK[k] || 'rest', ran = at >= 0 && t > 0;
    const l = name(x) || (kind === 'work' ? `Interval ${++n}` : { rest: 'Rest', warm: 'Warm-up', cool: 'Cool-down' }[kind]);
    const r = { l, k: kind, at: ran ? Math.round(at) : null, t: ran ? Math.round(t) : 0, d: Math.round(d || 0), w: Math.round(w || 0) };
    if (ran && aw > 0) { r.aw = Math.round(aw); if (ahr > 0) r.ahr = Math.round(ahr); if (acad > 0) r.acad = Math.round(acad); }
    if (!ran) r.s = i < lastI ? 'x' : 'n'; else if (d > 0 && t < d - 2) r.s = i < lastI ? 'x' : 'p';
    if (!(d > 0)) r.o = 1; if (!(w > 0)) r.f = 1;
    return r; });
}
/** title and description of a watch workout ride: { name, description } or null (no workout title). With the steps (st) the same
 *  text as the trainer ride; with only the 10 s series the hard part from the ERG target; else the ride's numbers. */
export function watchText(rec) {
  const title = String(rec?.wkName || '').trim(); if (!title) return null;
  const tail = [`Ride ${mmss(rec.elapsed || rec.duration)}`, rec.avgPower ? `avg ${rec.avgPower} W` : '', rec.np ? `NP ${rec.np} W` : '', rec.avgHr ? `${rec.avgHr} bpm` : ''].filter(Boolean).join(' · ');
  const foot = 'Ridden on the trainer with the RIDEFRAME watch app.';
  const W = Array.isArray(rec.wSteps) && rec.wSteps.length ? workoutForStrava({ ...rec, duration: rec.elapsed || rec.duration }) : null;
  if (W) return { name: brand(title), description: `${W.text}\n\n${foot}` };
  const sm = rec.samples || [], tg = Array.isArray(rec.ergTarget) && rec.ergTarget.length === sm.length ? rec.ergTarget : null, top = tg ? Math.max(0, ...tg) : 0;
  const lines = [title + (top ? ` · target ${top} W` : '')];
  if (top > 0 && sm.length > 1) {
    const dt = Math.max(1, Math.round((sm[sm.length - 1][0] - sm[0][0]) / (sm.length - 1))), hard = sm.filter((s, i) => tg[i] >= 0.9 * top);
    const hr = hard.map(s => s[5]).filter(v => v > 0);
    if (hard.length) lines.push(`At target: ${mmss(hard.length * dt)} · avg ${Math.round(mean(hard.map(s => s[2])))} W${hr.length ? ` · ${Math.round(mean(hr))} bpm` : ''}`);
  }
  lines.push(tail);
  return { name: brand(title), description: `${lines.join('\n')}\n\n${foot}` };
}
