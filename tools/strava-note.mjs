// A workout ridden with the watch (owner 08.12.): the watch records with Garmin's ActivityRecording, so the ride reaches Strava through
// Garmin Connect under Strava's own name ("Fahrt am Nachmittag", "Afternoon Ride"). Once the host has linked that Strava activity to
// the watch's ride record (tools/strava-auto.mjs), it gives it, ONCE, the same title and description a ride on the TV gets
// (js/workoutlaps.js watchText): PUT /activities/{id} with
//   · name "RIDEFRAME · <workout title>", only when the current name is Strava's / Garmin's default (isDefaultName); a name the rider
//     typed stays, a RIDEFRAME name means it was done already (then nothing at all is changed)
//   · description, only when the activity has none
// 23.12. (owner: "RIDEFRAME and then the name of the workout, on Strava and in the app"): every workout recorded with the watch app,
// named by js/watchtitle.js watchName: a structured workout by its title, a trainer ride without one "Indoor ride · <avg> W", a
// strength session by its workout's name, else "Strength" (a free one with its areas). Outdoor rides / runs without a structured
// workout are no workout: never named.
// 27.12. (owner: never the ERG target, only what was pedalled): a title "RIDEFRAME · ERG <n> W" and the description that came with it are
// ours: replaced once (noteAgain). A name or a text the rider wrote stays, also an empty description the rider made so.
// noteActivity() returns { done, why, set?, name? }; done = never ask again (the caller writes stravaNote into the record). Not done =
// try again later (no permission, Strava's limit, an error). Never throws on Strava's answers; never logs a token.
import { watchText, branded, brand, mmss } from '../js/workoutlaps.js';
import { watchName, isDefaultName, isErgName, isIndoorRide } from '../js/watchtitle.js';
import { stravaActivity } from './strava-api.mjs';

export { isDefaultName }; // moved to js/watchtitle.js (the app needs it too)
const DESC_MAX = 2000;
const kgS = v => String(Math.round((+v || 0) * 100) / 100);
/** one strength set as text: "8 @ 100 kg", "10" / "8 @ +10 kg" (body weight), "60 s" (timed) */
const setS = (t, y) => t === 'time' ? `${+y.s || 0} s` : t === 'bw' ? `${+y.r || 0}${+y.kg ? ` @ +${kgS(y.kg)} kg` : ''}` : `${+y.r || 0} @ ${kgS(y.kg)} kg`;
/** the description of a watch strength session: one line per exercise (sets × reps @ kg, or seconds), the totals, the foot line */
export function kraftText(rec, name) {
  const foot = 'Recorded with the RIDEFRAME watch app.', hr = rec.avgHr ? ` · ${rec.avgHr} bpm` : '';
  if (rec.free || !(rec.ex || []).length) return `${name}\nTime ${mmss(rec.dur)}${hr}${rec.kcal ? ` · ${rec.kcal} kcal` : ''}\n\n${foot}`;
  const lines = [], n = { sets: 0, vol: 0 };
  for (const x of rec.ex) {
    const d = (x.sets || []).filter(y => y.done !== false && !y.warm); if (!d.length) continue;
    const runs = []; for (const y of d) { const t = setS(x.t, y), l = runs[runs.length - 1]; if (l && l.t === t) l.k++; else runs.push({ t, k: 1 }); }
    lines.push(`${String(x.n || x.k || 'Exercise').trim()}: ${runs.map(r => r.k > 1 ? `${r.k} × ${r.t}` : r.t).join(', ')}`);
    n.sets += d.length; if (x.t === 'w') n.vol += d.reduce((a, y) => a + (+y.kg || 0) * (+y.r || 0), 0);
  }
  const sum = [`${n.sets} ${n.sets === 1 ? 'set' : 'sets'}`, n.vol > 0 ? `${Math.round(n.vol)} kg volume` : '', `time ${mmss(rec.dur)}`, rec.prs ? `🏆 ${rec.prs} ${rec.prs === 1 ? 'record' : 'records'}` : ''].filter(Boolean).join(' · ') + hr;
  const tail = `\n\n${sum}\n\n${foot}`; let body = lines.join('\n'), k = lines.length;
  while (body.length + tail.length > DESC_MAX && k > 1) { k--; body = lines.slice(0, k).join('\n') + `\n… ${lines.length - k} more`; }
  return (body + tail).slice(0, DESC_MAX);
}
/** a trainer ride without a structured workout: the ride's real numbers, the foot line (27.12., owner: nothing about the ERG target) */
export function trainerText(rec) {
  const l = [`Ride ${mmss(rec.elapsed || rec.duration)}`, rec.avgPower ? `avg ${rec.avgPower} W` : '', rec.np ? `NP ${rec.np} W` : '', rec.avgHr ? `${rec.avgHr} bpm` : ''].filter(Boolean).join(' · ');
  return `${l}\n\nRidden on the trainer with the RIDEFRAME watch app.`;
}
/** the description such a ride got from 23.12. to 27.12. ("ERG 245 W / At 245 W: … / Ride …"), whole and unchanged: ours to replace */
export const isErgText = d => /^ERG \d+ W\n(At \d+ W: [^\n]*\n)?Ride \d[^\n]*\n\nRidden on the trainer with the RIDEFRAME watch app\.$/.test(String(d ?? '').replace(/\r\n?/g, '\n').trim());
/** named before 27.12. with the ERG target: once more (NOTE_V in the record's stravaNote = done the new way) */
export const NOTE_V = 2;
export const noteAgain = r => !!r?.stravaNote && r.stravaNote.v !== NOTE_V && !r.kraft && !String(r.wkName || '').trim() && isIndoorRide(r) && (isErgName(r.workout) || !!r.stravaNote.desc);
/** { name, description } for a session recorded with the watch app, or null (no workout: nothing to name). rec.kraft = a strength session */
export function noteOf(rec) {
  const n = watchName(rec); if (!n) return null;
  if (rec.kraft) return { name: brand(n), description: kraftText(rec, n) };
  if (String(rec.wkName || '').trim()) return watchText(rec);
  return { name: brand(n), description: trainerText(rec) };
}

/** one watch session (a ride, or a strength session with kraft: true) and its Strava activity id. o.fetch for the tests. */
export async function noteActivity(rec, sid, tok, o = {}) {
  const note = noteOf(rec); if (!note) return { done: true, why: 'no workout' };
  const f = o.fetch || fetch, [c, j] = await stravaActivity(tok, sid, null, f);
  if (c === 404) return { done: true, why: 'gone' };
  if (c === 401 || c === 403) return { done: false, why: 'no permission' };
  if (c === 429) return { done: false, why: 'limit' };
  if (c !== 200 || !j || typeof j !== 'object') return { done: false, why: 'strava ' + c };
  const old = isErgName(j.name), oldText = isErgText(j.description), again = noteAgain(rec);
  if (branded(j.name) && !old && !oldText) return { done: true, why: 'named already', name: String(j.name).slice(0, 200) };
  const body = {};
  if (old || (!again && isDefaultName(j.name))) body.name = note.name.slice(0, 200);
  if (oldText || (!again && !String(j.description ?? '').trim())) body.description = note.description.slice(0, DESC_MAX);
  const own = again && !old ? { name: String(j.name || '').slice(0, 200) } : {}; // renamed by the rider since: the record takes that name
  if (!Object.keys(body).length) return { done: true, why: 'own name and description', ...own };
  const [p] = await stravaActivity(tok, sid, body, f);
  if (p === 401 || p === 403) return { done: false, why: 'no write permission' };
  if (p === 429) return { done: false, why: 'limit' };
  if (p < 200 || p > 299) return { done: false, why: 'strava ' + p };
  return { done: true, why: 'set', set: body, ...own };
}
