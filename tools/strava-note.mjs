// A workout ridden with the watch (owner 08.12.): the watch records with Garmin's ActivityRecording, so the ride reaches Strava through
// Garmin Connect under Strava's own name ("Fahrt am Nachmittag", "Afternoon Ride"). Once the host has linked that Strava activity to
// the watch's ride record (tools/strava-auto.mjs), it gives it, ONCE, the same title and description a ride on the TV gets
// (js/workoutlaps.js watchText): PUT /activities/{id} with
//   · name "RIDEFRAME · <workout title>", only when the current name is Strava's / Garmin's default (isDefaultName); a name the rider
//     typed stays, a RIDEFRAME name means it was done already (then nothing at all is changed)
//   · description, only when the activity has none
// noteActivity() returns { done, why, set? }; done = never ask again (the caller writes stravaNote into the ride). Not done = try again
// later (no permission, Strava's limit, an error). Never throws on Strava's answers; never logs a token.
import { watchText, branded } from '../js/workoutlaps.js';
import { stravaActivity } from './strava-api.mjs';

// Strava names an uploaded activity by the time of day in the athlete's language; Garmin Connect may pass its own sport name on
const EN = /^(morning|lunch|afternoon|evening|night) (virtual |e-bike |mountain bike |gravel )?(ride|workout|activity)$/i;
const DE = /^(((morgendliche|vormittägliche|mittägliche|nachmittägliche|abendliche|nächtliche) (virtuelle )?(radfahrt|fahrt|ausfahrt|aktivität|trainingseinheit))|((virtuelle )?(radfahrt|fahrt|ausfahrt|aktivität|trainingseinheit) (am (morgen|vormittag|mittag|nachmittag|abend)|in der nacht))|((morgen|vormittags|mittags|nachmittags|abend|nacht)-?(radfahrt|fahrt|ausfahrt|runde)))$/i;
const GENERIC = /^(ride|virtual ride|indoor ride|indoor cycling|cycling|bike|radfahrt|radfahren|virtuelle radfahrt|indoor-radfahren|indoor radfahren|workout|training)$/i;
/** a name nobody typed: Strava's time-of-day name (English, German) or a bare sport name. Anything else counts as the rider's own. */
export const isDefaultName = n => { const s = String(n ?? '').trim().replace(/\s+/g, ' '); return !!s && (EN.test(s) || DE.test(s) || GENERIC.test(s)); };

/** one watch ride (with wkName) and its Strava activity id. o.fetch for the tests. */
export async function noteActivity(rec, sid, tok, o = {}) {
  const note = watchText(rec); if (!note) return { done: true, why: 'no workout' };
  const f = o.fetch || fetch, [c, j] = await stravaActivity(tok, sid, null, f);
  if (c === 404) return { done: true, why: 'gone' };
  if (c === 401 || c === 403) return { done: false, why: 'no permission' };
  if (c === 429) return { done: false, why: 'limit' };
  if (c !== 200 || !j || typeof j !== 'object') return { done: false, why: 'strava ' + c };
  if (branded(j.name)) return { done: true, why: 'named already' };
  const body = {};
  if (isDefaultName(j.name)) body.name = note.name.slice(0, 200);
  if (!String(j.description ?? '').trim()) body.description = note.description.slice(0, 2000);
  if (!Object.keys(body).length) return { done: true, why: 'own name and description' };
  const [p] = await stravaActivity(tok, sid, body, f);
  if (p === 401 || p === 403) return { done: false, why: 'no write permission' };
  if (p === 429) return { done: false, why: 'limit' };
  if (p < 200 || p > 299) return { done: false, why: 'strava ' + p };
  return { done: true, why: 'set', set: body };
}
