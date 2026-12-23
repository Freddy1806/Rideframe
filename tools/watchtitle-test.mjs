// The title of a session recorded with the RIDEFRAME watch app (js/watchtitle.js, owner 23.12.: "RIDEFRAME and then the name of the
// workout, on Strava and also in the app"): which sessions get one and which name, Strava's default names (English, German, strength),
// the app's title helper (js/feed.js nameOf), the merge that never falls back to Strava's old name, a strength session meeting a Strava
// "Workout", and the Strava descriptions (tools/strava-note.mjs). Pure, no server. Usage: node --test tools/watchtitle-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { watchName, watchTitle, isDefaultName, ergOf, isIndoorRide } from '../js/watchtitle.js';
import { mergeAct, sameAct, collapse } from '../js/actimport.js';
import { kraftText, trainerText, noteOf } from './strava-note.mjs';

const T0 = Date.UTC(2026, 11, 22, 13, 0);
/** a trainer ride from the watch (tools/watch-feed.mjs toActivity): VirtualRide, 10 s series, ERG target per sample */
const trainer = (tg, o = {}) => ({ id: 'watch-t1', routeId: 'ext', sportType: 'VirtualRide', sport: 'ride', start: T0, date: T0, duration: tg.length * 10, elapsed: tg.length * 10 + 20, source: 'watch',
  workout: 'Virtual ride', outdoor: false, avgPower: 190, np: 200, avgHr: 140, samples: tg.map((t, i) => [i * 10 + 5, 0, t ? t - 2 : 120, 0, 88, t ? 150 : 120]), ergTarget: tg, ...o });
const kraft = (o = {}) => ({ kraft: true, id: 'watch-k1', name: 'Midday workout', start: T0, date: T0, dur: 2700, source: 'watch', ex: [], ...o });

test('default names: Strava\'s ride and strength names (English, German), bare sport names; anything typed is the rider\'s own', () => {
  for (const n of ['Afternoon Ride', 'Evening Workout', 'Fahrt am Nachmittag', 'Morgendliche Radfahrt', 'Indoor Cycling',
    'Afternoon Weight Training', 'Morning Weight Training', 'Evening Strength Training', 'Krafttraining am Nachmittag', 'Krafttraining am Abend', 'Abendliches Krafttraining',
    'Nachmittägliches Krafttraining', 'Training am Nachmittag', 'Training in der Nacht', 'Nachmittagstraining', 'Abendtraining', 'Morgentraining', 'Nachmittags-Krafttraining',
    'Afternoon Workout', 'Lunch Workout', 'Strength', 'Krafttraining', 'Weight Training', 'Workout', ' afternoon   weight training ']) assert.ok(isDefaultName(n), n);
  for (const n of ['Krafttraining mit Tom', 'Afternoon Weight Training at the gym', 'Push Day', 'Leg day', 'Beine am Nachmittag', 'Training mit Anna am Abend', 'Abendliches Krafttraining 💪',
    'RIDEFRAME · Strength', 'Morning Yoga', 'Afternoon Strength Training session', 'Nachmittagstraining Beine', 'Krafttraining am Nachmittag mit Tom', 'Midday Weight Training', '', null]) assert.ok(!isDefaultName(n), String(n));
});

test('which watch sessions are workouts: structured ones by title, trainer rides ERG / Free ride, strength; outdoor rides and other sources not', () => {
  assert.equal(watchName(trainer([200, 200, 200, 0], { wkName: 'VO2max 5 x 3' })), 'VO2max 5 x 3', 'a structured workout: its title');
  assert.equal(watchName(trainer([0, 0], { wkName: 'Sweet spot (ended early)' })), 'Sweet spot', 'without the app\'s "(ended early)"');
  assert.equal(watchName(trainer([200, 200, 250, 250, 250, 0])), 'ERG 250 W', 'the target held longest');
  assert.equal(watchName(trainer([200, 200, 250, 250, 0, 0])), 'ERG 250 W', 'a tie: the later target');
  assert.equal(watchName(trainer([200, 0, 0, 0, 0])), 'Free ride', 'ERG for less than half of the ride: a free ride');
  assert.equal(watchName(trainer([0, 0, 0])), 'Free ride', 'no ERG at all (slope / resistance)');
  assert.equal(watchName({ ...trainer([]), ergTarget: undefined, samples: undefined }), 'Free ride', 'no series sent');
  assert.equal(ergOf({ ergTarget: [180, 180, 0, 0] }), 180, 'exactly half counts');
  const out = { id: 'watch-o1', sportType: 'Ride', source: 'watch', workout: 'Fahrt am Nachmittag', polyline: 'abc', distance: 42000 };
  assert.equal(watchName(out), '', 'an outdoor ride is no workout: its Strava name stays');
  assert.equal(watchName({ ...out, sportType: 'Run' }), '');
  assert.equal(watchName({ ...out, wkName: 'Tempo 3 x 10' }), 'Tempo 3 x 10', 'unless a structured workout ran');
  const twin = { id: 'st55', sportType: 'VirtualRide', source: 'strava', stravaId: '55', outdoor: false, watch: 'abc123', workout: 'Fahrt am Nachmittag', ergTarget: [210, 210] }; // tools/watch-feed.mjs storeActivity: the watch's numbers in the Strava record
  assert.equal(watchName(twin), 'ERG 210 W', 'a Strava record the watch merged into');
  assert.ok(isIndoorRide({ sportType: 'Ride', outdoor: false }) && !isIndoorRide({ sportType: 'Ride' }) && !isIndoorRide({ sportType: 'Run', outdoor: false }));
  assert.equal(watchName({ ...twin, watch: undefined }), '', 'an imported Strava ride: not ours');
  assert.equal(watchName({ id: 'r1', routeId: 'kueste60', workout: 'RIDEFRAME · 30/15', outdoor: false, sportType: 'VirtualRide' }), '', 'a ride on the TV: branded already, untouched');
  assert.equal(watchName({ id: 'r2', routeId: 'outdoor', outdoor: true, watch: 'abc', workout: 'Afternoon ride' }), '', 'a phone recording the watch merged into');
  assert.equal(watchName(kraft({ wkName: 'Push A', name: 'Push A' })), 'Push A', 'strength: the workout the watch ran');
  assert.equal(watchName(kraft({ free: true, areas: ['push', 'legs', 'core'] })), 'Strength: Push, Legs, Core', 'a free session: its areas');
  assert.equal(watchName(kraft({ free: true, areas: ['full'] })), 'Strength: Full body');
  assert.equal(watchName(kraft({ free: true })), 'Strength');
  assert.equal(watchName(kraft({ ex: [{ k: 'squat', n: 'Squat', t: 'w', sets: [{ kg: 100, r: 5, done: true }] }] })), 'Strength', 'sets without a workout');
  assert.equal(watchName({ ...kraft(), source: undefined }), '', 'a session logged on the phone keeps its name');
});

test('the title (app and Strava): RIDEFRAME · name; a RIDEFRAME name as it is, never twice; a typed name stays; a default name never wins', () => {
  assert.equal(watchTitle(trainer([200, 200], { workout: 'Fahrt am Nachmittag' })), 'RIDEFRAME · ERG 200 W');
  assert.equal(watchTitle(trainer([200, 200], { workout: 'Virtual ride' })), 'RIDEFRAME · ERG 200 W', 'the watch\'s own sport name');
  assert.equal(watchTitle(trainer([0], { workout: 'Afternoon Ride' })), 'RIDEFRAME · Free ride');
  assert.equal(watchTitle(trainer([0], { wkName: 'VO2max 5 x 3', workout: 'Fahrt am Nachmittag' })), 'RIDEFRAME · VO2max 5 x 3');
  assert.equal(watchTitle(trainer([0], { wkName: 'VO2max 5 x 3', workout: 'RIDEFRAME · VO2max 5 x 3' })), 'RIDEFRAME · VO2max 5 x 3', 'Strava\'s name back from the merge: not branded twice');
  assert.equal(watchTitle(trainer([0], { wkName: 'RIDEFRAME · VO2max', workout: 'Virtual ride' })), 'RIDEFRAME · VO2max', 'brand() strips a brand in the title');
  assert.equal(watchTitle(trainer([0], { workout: 'Sufferfest with Tom' })), 'Sufferfest with Tom', 'a name the rider typed on Strava stays (Strava keeps it too)');
  assert.equal(watchTitle(kraft()), 'RIDEFRAME · Strength');
  assert.equal(watchTitle(kraft({ free: true, areas: ['pull'] })), 'RIDEFRAME · Strength: Pull');
  assert.equal(watchTitle(kraft({ wkName: 'Push A', name: 'Push A' })), 'RIDEFRAME · Push A');
  assert.equal(watchTitle(kraft({ name: 'Evening workout' })), 'RIDEFRAME · Strength');
  assert.equal(watchTitle(kraft({ name: 'Leg day with Anna' })), 'Leg day with Anna', 'renamed on the phone');
  assert.equal(watchTitle({ ...kraft(), source: undefined }), '');
  assert.equal(watchTitle({ sportType: 'Ride', source: 'watch', workout: 'Fahrt am Nachmittag' }), '', 'outdoor: the usual title');
});

test('the app shows the same title (js/feed.js nameOf: feed rows, detail, Today, cards); other titles unchanged', async () => {
  globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {}, addListener() {} });
  globalThis.document ||= { getElementById: () => null, querySelector: () => null, addEventListener() {}, documentElement: { dataset: {} } };
  const { nameOf } = await import('../js/feed.js');
  assert.equal(nameOf(trainer([200, 200], { workout: 'Fahrt am Nachmittag' })), 'RIDEFRAME · ERG 200 W');
  assert.equal(nameOf(kraft({ free: true, areas: ['push', 'legs'] })), 'RIDEFRAME · Strength: Push, Legs');
  assert.equal(nameOf({ source: 'strava', sportType: 'VirtualRide', outdoor: false, workout: 'Afternoon Ride' }), 'Afternoon Ride', 'imported, not from the watch');
  assert.equal(nameOf({ source: 'watch', sportType: 'Ride', workout: 'Fahrt am Nachmittag' }), 'Fahrt am Nachmittag', 'outdoor watch ride');
  assert.equal(nameOf({ routeId: 'kueste60', routeName: 'Küste 60', workout: 'RIDEFRAME · 30/15' }), 'Küste 60', 'a TV ride as before');
  assert.equal(nameOf({ kraft: true, name: 'Push day' }), 'Push day', 'a phone strength session as before');
  // the feed collapses the watch session and its Strava copy into one entry: still the RIDEFRAME title
  const w = trainer([200, 200], { stravaId: undefined }), st = { id: 'st9', routeId: 'ext', source: 'strava', stravaId: '9', strava: 'https://www.strava.com/activities/9', sportType: 'VirtualRide', start: T0 + 20e3, date: T0 + 20e3, duration: w.duration, elapsed: w.elapsed, outdoor: false, workout: 'Fahrt am Nachmittag' };
  const one = collapse([w, st]); assert.equal(one.length, 1); assert.equal(nameOf(one[0]), 'RIDEFRAME · ERG 200 W');
});

test('merge: a RIDEFRAME name never falls back to Strava\'s old default name; a name the rider typed later still wins', () => {
  const named = trainer([200], { workout: 'RIDEFRAME · ERG 200 W', stravaId: '9' });
  assert.equal(mergeAct(named, { source: 'strava', workout: 'Fahrt am Nachmittag' }).workout, 'RIDEFRAME · ERG 200 W');
  assert.equal(mergeAct(named, { source: 'strava', workout: 'Afternoon Ride' }).workout, 'RIDEFRAME · ERG 200 W');
  assert.equal(mergeAct(named, { source: 'strava', workout: 'Ride with Tom' }).workout, 'Ride with Tom');
  assert.equal(mergeAct(trainer([200]), { source: 'strava', workout: 'Fahrt am Nachmittag' }).workout, 'Fahrt am Nachmittag', 'unnamed: Strava\'s name as before (the title helper shows ours)');
});

test('a strength session meets its Strava copy: WeightTraining, and Workout (how Garmin may pass it on), same start and length as rides', () => {
  const k = kraft({ dur: 1800 }), s = t => ({ id: 'st1', source: 'strava', sportType: t, start: T0 + 60e3, date: T0 + 60e3, duration: 1790, elapsed: 1850 });
  assert.ok(sameAct(k, s('WeightTraining'))); assert.ok(sameAct(s('Workout'), k)); assert.ok(sameAct(k, s('Workout')));
  assert.ok(!sameAct(k, s('Run')) && !sameAct(k, s('Yoga')), 'other sports: not the same');
  assert.ok(!sameAct(k, { ...s('Workout'), start: T0 + 180e3, date: T0 + 180e3 }), 'more than 2 minutes apart');
  assert.ok(!sameAct(k, { ...s('Workout'), duration: 1500, elapsed: 1500 }), 'length off by more than 5 %');
  assert.ok(!sameAct({ ...s('WeightTraining'), kraft: false }, s('Workout')), 'two Strava records of different sports stay two');
});

test('Strava descriptions: strength per exercise (sets × reps @ kg, seconds), free session, trainer ride ERG / free; at most 2000 characters', () => {
  const k = kraft({ wkName: 'Push A', name: 'Push A', dur: 2730, avgHr: 118, prs: 1, ex: [
    { k: 'bench', n: 'Bench press', t: 'w', sets: [{ kg: 80, r: 8, done: true }, { kg: 80, r: 8, done: true }, { kg: 85, r: 6, done: true, pr: true }] },
    { k: 'pullup', n: 'Pull-up', t: 'bw', sets: [{ kg: '', r: 10, done: true }, { kg: '', r: 10, done: true }, { kg: 10, r: 6, done: true }] },
    { k: 'plank', n: 'Plank', t: 'time', sets: [{ kg: '', r: '', s: 60, done: true }, { kg: '', r: '', s: 60, done: true }] },
    { k: 'curl', n: 'Curl', t: 'w', sets: [{ kg: 12.5, r: 12, done: false }] }] });
  assert.deepEqual(noteOf(k), { name: 'RIDEFRAME · Push A', description: 'Bench press: 2 × 8 @ 80 kg, 6 @ 85 kg\nPull-up: 2 × 10, 6 @ +10 kg\nPlank: 2 × 60 s\n\n8 sets · 1790 kg volume · time 45:30 · 🏆 1 record · 118 bpm\n\nRecorded with the RIDEFRAME watch app.' });
  assert.deepEqual(noteOf(kraft({ free: true, areas: ['push', 'legs'], dur: 3000, avgHr: 125, kcal: 310 })), { name: 'RIDEFRAME · Strength: Push, Legs', description: 'Strength: Push, Legs\nTime 50:00 · 125 bpm · 310 kcal\n\nRecorded with the RIDEFRAME watch app.' });
  const many = kraft({ ex: Array.from({ length: 60 }, (_, i) => ({ k: 'e' + i, n: 'A rather long exercise name number ' + i, t: 'w', sets: Array.from({ length: 6 }, (_, j) => ({ kg: 20 + j, r: 10, done: true })) })) });
  const d = noteOf(many).description; assert.ok(d.length <= 2000, String(d.length)); assert.match(d, /… \d+ more\n\n360 sets · /); assert.match(d, /RIDEFRAME watch app\.$/);
  assert.equal(trainerText(trainer([200, 200, 200, 0]), 'ERG 200 W'), 'ERG 200 W\nAt 200 W: 0:30 · avg 198 W · 150 bpm\nRide 1:00 · avg 190 W · NP 200 W · 140 bpm\n\nRidden on the trainer with the RIDEFRAME watch app.');
  assert.deepEqual(noteOf(trainer([0, 0])), { name: 'RIDEFRAME · Free ride', description: 'Free ride\nRide 0:40 · avg 190 W · NP 200 W · 140 bpm\n\nRidden on the trainer with the RIDEFRAME watch app.' });
  assert.equal(noteOf(trainer([0], { wkName: 'VO2max 5 x 3' })).name, 'RIDEFRAME · VO2max 5 x 3', 'a structured workout: the workout text as before (js/workoutlaps.js watchText)');
  assert.equal(noteOf({ sportType: 'Ride', source: 'watch' }), null, 'outdoor: nothing');
  assert.equal(kraftText(kraft({ ex: [] }), 'Strength'), 'Strength\nTime 45:00\n\nRecorded with the RIDEFRAME watch app.');
});

test('the Strength card\'s "Last:" shows the same title (js/cardlib.js strengthSummary)', async () => {
  const { strengthSummary } = await import('../js/cardlib.js');
  assert.equal(strengthSummary([kraft({ free: true, areas: ['core'] })], { now: T0 + 864e5 }).last.name, 'RIDEFRAME · Strength: Core');
  assert.equal(strengthSummary([{ kraft: true, id: 'k', name: 'Push day', date: T0, dur: 600, ex: [] }], { now: T0 + 864e5 }).last.name, 'Push day', 'a phone session as before');
});
