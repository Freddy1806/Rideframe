// The title of a session recorded with the RIDEFRAME watch app (owner 23.12.: "when the workout is finished it should say RIDEFRAME and
// then the name of the workout, on Strava and also in the app, so you know right away: VO2max and then the title").
// One helper for the host (tools/strava-note.mjs names the Strava activity) and every page that shows a session's title (js/feed.js
// nameOf, js/kraft.js), so the app shows the same string as Strava. Pure, no DOM, no storage (tools/watchtitle-test.mjs).
//
// watchName(a): the name without the brand, '' = not a watch workout (its title stays as it is):
//   · a structured workout ran (wkName: the trainer's workout, or the strength workout the watch names): its title
//   · an indoor trainer ride without one: "ERG <n> W" when the trainer held an ERG target for at least half of the ride (n = the
//     target held longest, a tie goes to the later one), else "Free ride"
//   · a strength session: "Strength", a free session with the areas ticked on the watch "Strength: Push, Legs"
//   · an outdoor ride / run / anything else without a structured workout: '' (Strava's or the rider's name stays)
// watchTitle(a): what the app and Strava show: "RIDEFRAME · <name>", unless the session already carries a RIDEFRAME name (kept as it
//   is, never branded twice) or a name the rider gave it (kept: never overwritten, on Strava neither); '' = not a watch workout.
import { brand, branded } from './workoutlaps.js';
import { labelOf } from './sports.js';

// Strava names an uploaded activity by the time of day in the athlete's language; Garmin Connect may pass its own sport name on
const EN = /^(morning|lunch|afternoon|evening|night) (virtual |e-bike |mountain bike |gravel )?(ride|workout|activity)$/i;
const DE = /^(((morgendliche|vormittägliche|mittägliche|nachmittägliche|abendliche|nächtliche) (virtuelle )?(radfahrt|fahrt|ausfahrt|aktivität|trainingseinheit))|((virtuelle )?(radfahrt|fahrt|ausfahrt|aktivität|trainingseinheit) (am (morgen|vormittag|mittag|nachmittag|abend)|in der nacht))|((morgen|vormittags|mittags|nachmittags|abend|nacht)-?(radfahrt|fahrt|ausfahrt|runde)))$/i;
// 23.12.: strength (Strava's WeightTraining) and Workout: "Afternoon Weight Training", "Krafttraining am Nachmittag", "Abendliches
// Krafttraining", "Training am Nachmittag", "Nachmittagstraining", "Nachmittags-Krafttraining". VERIFY (real data): the exact names
// Strava gives a strength activity that Garmin Connect passes on, in English and German; only time of day + sport is matched here.
const EN_K = /^(morning|lunch|afternoon|evening|night) (weight training|strength training|strength)$/i;
const DE_K = /^(((morgendliches|vormittägliches|mittägliches|nachmittägliches|abendliches|nächtliches) (kraft)?training)|((kraft)?training (am (morgen|vormittag|mittag|nachmittag|abend)|in der nacht))|((morgen|vormittags|mittags|nachmittags|abend|nacht)-?(kraft)?training))$/i;
const GENERIC = /^(ride|virtual ride|indoor ride|indoor cycling|cycling|bike|radfahrt|radfahren|virtuelle radfahrt|indoor-radfahren|indoor radfahren|workout|training|strength|strength training|weight training|krafttraining)$/i;
/** a name nobody typed: Strava's time-of-day name (English, German) or a bare sport name. Anything else counts as the rider's own. */
export const isDefaultName = n => { const s = String(n ?? '').trim().replace(/\s+/g, ' '); return !!s && (EN.test(s) || DE.test(s) || EN_K.test(s) || DE_K.test(s) || GENERIC.test(s)); };

const AREA = { push: 'Push', pull: 'Pull', legs: 'Legs', core: 'Core', full: 'Full body', mobility: 'Mobility' };
const KRAFT_AUTO = /^(morning|midday|evening) workout$/i; // tools/watch-api.mjs nameAt: what a strength session from the watch is called without a name
const ERG_SHARE = 0.5;
/** recorded with the watch: its own record (source 'watch') or a Strava record the watch's numbers went into (watch = its id) */
export const fromWatch = a => !!a && (a.source === 'watch' || !!a.watch);
/** a ride on the indoor trainer (the watch's trainer sends VirtualRide; a Strava record of it says trainer) */
export const isIndoorRide = a => !!a && !a.kraft && (a.sportType === 'VirtualRide' || (a.outdoor === false && /Ride$/.test(String(a.sportType || ''))));
/** the ERG target held longest (W), 0 = no ERG for at least half of the ride. ergTarget: one value per sample, 0 = none (tools/watch-feed.mjs) */
export function ergOf(a) {
  const t = Array.isArray(a?.ergTarget) ? a.ergTarget : []; if (!t.length) return 0;
  const n = new Map(); let on = 0;
  t.forEach((v, i) => { v = Math.round(+v || 0); if (v > 0) { on++; const c = n.get(v) || { k: 0, last: 0 }; c.k++; c.last = i; n.set(v, c); } });
  if (on < ERG_SHARE * t.length) return 0;
  let best = 0, bc = null; for (const [v, c] of n) if (!bc || c.k > bc.k || (c.k === bc.k && c.last > bc.last)) { best = v; bc = c; }
  return best;
}
/** the session's name without the brand; '' = not a watch workout */
export function watchName(a) {
  if (!fromWatch(a)) return '';
  const wk = String(a.wkName || '').replace(/\s*\(ended early\)\s*$/, '').trim();
  if (a.kraft) {
    if (wk) return wk;
    const ar = a.free && Array.isArray(a.areas) ? a.areas.map(k => AREA[k]).filter(Boolean) : [];
    return ar.length ? `Strength: ${ar.join(', ')}` : 'Strength';
  }
  if (wk) return wk;
  if (!isIndoorRide(a)) return '';
  const e = ergOf(a); return e ? `ERG ${e} W` : 'Free ride';
}
/** a name somebody gave the session (on Strava or on the phone), not one a machine made */
const ownName = (a, n) => { n = String(n ?? '').trim(); if (!n || isDefaultName(n)) return '';
  if (a.kraft ? KRAFT_AUTO.test(n) || n === String(a.wkName || '').trim() : n === labelOf(a.sportType)) return '';
  return n; };
/** the title the app shows and Strava gets: "RIDEFRAME · <name>"; '' = not a watch workout (show the usual title) */
export function watchTitle(a) {
  const n = watchName(a); if (!n) return '';
  const cur = String((a.kraft ? a.name : a.workout) ?? '').trim();
  if (branded(cur)) return cur; // named already (by us, on Strava): as it is, never twice
  return ownName(a, cur) || brand(n);
}
