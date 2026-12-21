// Sleep from the phone's health store (8.12.): the pure night reduction of js/sleepsync.js on both shapes the plugin
// (@capgo/capacitor-health readSamples, dataType 'sleep') returns: iOS one sample per stage interval (stages: [itself]), Android one
// session per night with its stages (or without). Overlapping sources, a nap, a night across midnight, both DST nights, empty input.
// Runs in Europe/Berlin so the DST nights are real. Usage: node --test tools/sleepsync-test.mjs
process.env.TZ = 'Europe/Berlin';
import test from 'node:test';
import assert from 'node:assert/strict';
import { reduceNights, fmtHM, sleepInfo, HINT, NAP_MIN } from '../js/sleepsync.js';

const L = (y, m, d, h, mi = 0) => new Date(y, m - 1, d, h, mi).toISOString(); // a local time as the plugin's ISO string (UTC "Z")
const GARMIN_IOS = { sourceName: 'Connect', sourceId: 'com.garmin.connect.mobile' };
/** iOS: one sample per stage interval, as Health.swift builds it */
const ios = (src, list) => list.map(([s, e, st]) => ({ dataType: 'sleep', value: (Date.parse(e) - Date.parse(s)) / 60e3, unit: 'minute', startDate: s, endDate: e, ...src,
  ...(st ? { sleepState: st, stages: [{ startDate: s, endDate: e, stage: st, durationMinutes: (Date.parse(e) - Date.parse(s)) / 60e3 }], hasStageData: true } : { hasStageData: false }) }));
/** Android: one SleepSessionRecord per night, stages when the writer gave them (HealthManager.kt) */
const android = (src, s, e, stages) => ({ dataType: 'sleep', value: (Date.parse(e) - Date.parse(s)) / 60e3, unit: 'minute', startDate: s, endDate: e, sourceName: src, sourceId: src,
  ...(stages ? { stages: stages.map(([a, b, st]) => ({ startDate: a, endDate: b, stage: st, durationMinutes: (Date.parse(b) - Date.parse(a)) / 60e3 })), hasStageData: true } : { hasStageData: false }) });

// a Garmin night written to Apple Health: 30.11. 23:10 to 1.12. 07:00 (470 min), 15 min awake
const n1 = d => [[L(2026, 11, 30, 23, 10), L(2026, 12, 1, 0, 30), 'light'], [L(2026, 12, 1, 0, 30), L(2026, 12, 1, 1, 30), 'deep'], [L(2026, 12, 1, 1, 30), L(2026, 12, 1, 2, 30), 'light'],
  [L(2026, 12, 1, 2, 30), L(2026, 12, 1, 2, 45), 'awake'], [L(2026, 12, 1, 2, 45), L(2026, 12, 1, 4), 'rem'], [L(2026, 12, 1, 4), L(2026, 12, 1, 5, 30), 'light'],
  [L(2026, 12, 1, 5, 30), L(2026, 12, 1, 6), 'deep'], [L(2026, 12, 1, 6), L(2026, 12, 1, 7), 'rem']].map(([s, e, k]) => [s, e, k]).slice(0, d);
const S = s => Math.round(Date.parse(s) / 1000);

test('iOS shape: stage samples of one source make one night on the day of waking up; inBed is not sleep', () => {
  const samples = [...ios(GARMIN_IOS, [[L(2026, 11, 30, 23), L(2026, 12, 1, 7, 5), 'inBed']]), ...ios(GARMIN_IOS, n1())];
  assert.deepEqual(reduceNights(samples), [{ day: '2026-12-01', sl: 455, sld: 90, slr: 135, sll: 230, slw: 15, sls: S(L(2026, 11, 30, 23, 10)), sle: S(L(2026, 12, 1, 7)) }]);
  assert.deepEqual(reduceNights(ios(GARMIN_IOS, [[L(2026, 11, 30, 23), L(2026, 12, 1, 7), 'inBed']])), [], 'only time in bed: no night');
  assert.deepEqual(reduceNights(samples.slice().reverse()), reduceNights(samples), 'order does not matter (ascending or not)');
});

test('overlapping sources: one source per night, never mixed: the one with stages, else the longest', () => {
  const iphone = { sourceName: 'iPhone', sourceId: 'com.apple.health.81' }, watch = { sourceName: 'Apple Watch', sourceId: 'com.apple.health.A1' };
  const unstaged = ios(iphone, [[L(2026, 11, 30, 22, 30), L(2026, 12, 1, 7, 30), 'asleep']]); // longer (540 min), but no stages
  const garmin = ios(GARMIN_IOS, n1());
  const r = reduceNights([...unstaged, ...garmin]); assert.equal(r.length, 1); assert.equal(r[0].sl, 455, 'the staged source wins over a longer unstaged one'); assert.equal(r[0].sld, 90);
  const longer = ios(watch, [[L(2026, 11, 30, 22, 40), L(2026, 12, 1, 3), 'core'], [L(2026, 11, 30, 22, 40), L(2026, 12, 1, 3), 'light'], [L(2026, 12, 1, 3), L(2026, 12, 1, 7, 20), 'deep']]);
  const r2 = reduceNights([...garmin, ...longer]); assert.equal(r2[0].sl, 520, 'two staged sources: the longer asleep'); assert.equal(r2[0].sld, 260); assert.equal(r2[0].sll, 260); assert.equal(r2[0].slr, 0);
  assert.equal(reduceNights(unstaged)[0].sl, 540); assert.equal(reduceNights(unstaged)[0].sld, undefined, 'no stage data: no stage keys');
  // overlap inside one source (Health Connect writers do this): counted once, the deeper stage wins
  const dup = ios(GARMIN_IOS, [[L(2026, 12, 1, 0), L(2026, 12, 1, 6), 'light'], [L(2026, 12, 1, 1), L(2026, 12, 1, 2), 'deep'], [L(2026, 12, 1, 1), L(2026, 12, 1, 2), 'awake']]);
  assert.deepEqual(reduceNights(dup).map(x => [x.sl, x.sld, x.sll, x.slw]), [[360, 60, 300, 0]]);
});

test('Android shape: one session with stages, one without; the nap is not a night; across midnight and a split night', () => {
  const HC = 'com.garmin.android.apps.connectmobile';
  const withStages = android(HC, L(2026, 12, 2, 22, 50), L(2026, 12, 3, 6, 20), [[L(2026, 12, 2, 22, 50), L(2026, 12, 3, 1), 'light'], [L(2026, 12, 3, 1), L(2026, 12, 3, 2, 10), 'deep'],
    [L(2026, 12, 3, 2, 10), L(2026, 12, 3, 2, 30), 'awake'], [L(2026, 12, 3, 2, 30), L(2026, 12, 3, 4), 'rem'], [L(2026, 12, 3, 4), L(2026, 12, 3, 6, 20), 'asleep']]);
  const nap = android(HC, L(2026, 12, 3, 14), L(2026, 12, 3, 15, 30), [[L(2026, 12, 3, 14), L(2026, 12, 3, 15, 30), 'light']]);
  const samsung = android('com.sec.android.app.shealth', L(2026, 12, 3, 23, 30), L(2026, 12, 4, 6, 45)); // no stages: the session as asleep
  const r = reduceNights([withStages, nap, samsung]);
  assert.deepEqual(r.map(x => x.day), ['2026-12-03', '2026-12-04'], 'one night each, the nap left out');
  assert.deepEqual(r[0], { day: '2026-12-03', sl: 430, sld: 70, slr: 90, sll: 130, slw: 20, sls: S(L(2026, 12, 2, 22, 50)), sle: S(L(2026, 12, 3, 6, 20)) }, '"asleep" (stage unknown) counts to sl, not to a stage');
  assert.deepEqual(r[1], { day: '2026-12-04', sl: 435, sls: S(L(2026, 12, 3, 23, 30)), sle: S(L(2026, 12, 4, 6, 45)) });
  assert.equal(NAP_MIN, 180); assert.equal(reduceNights([android(HC, L(2026, 12, 3, 13), L(2026, 12, 3, 15, 59))]).length, 0, 'under 3 h: a nap');
  assert.equal(reduceNights([android(HC, L(2026, 12, 3, 13), L(2026, 12, 3, 16))]).length, 1, '3 h: a night (on the day it ends)');
  // a night in two pieces (an hour up, nothing written for it) is one night; a gap of 2 h or more is not
  const split = [android(HC, L(2026, 12, 5, 23), L(2026, 12, 6, 2)), android(HC, L(2026, 12, 6, 3), L(2026, 12, 6, 7))];
  assert.deepEqual(reduceNights(split).map(x => [x.day, x.sl, x.sls, x.sle]), [['2026-12-06', 420, S(L(2026, 12, 5, 23)), S(L(2026, 12, 6, 7))]]);
  const apart = [android(HC, L(2026, 12, 5, 21), L(2026, 12, 6, 0, 30)), android(HC, L(2026, 12, 6, 2, 30), L(2026, 12, 6, 7))];
  assert.deepEqual(reduceNights(apart).map(x => [x.day, x.sl]), [['2026-12-06', 270]], 'two sessions of 3 h+ on one day: the longer one is taken, not summed');
  const early = reduceNights([android(HC, L(2026, 12, 7, 19), L(2026, 12, 7, 23, 30))]); assert.equal(early[0].day, '2026-12-07', 'ends before midnight: that day');
});

test('DST nights (Europe/Berlin): real durations, the day of waking up', () => {
  const autumn = reduceNights(ios(GARMIN_IOS, [[L(2026, 10, 24, 23), L(2026, 10, 25, 7), 'light']]));
  assert.deepEqual([autumn[0].day, autumn[0].sl], ['2026-10-25', 540], 'clocks back: 23:00 to 07:00 is 9 h');
  const spring = reduceNights([android('x', L(2026, 3, 28, 23), L(2026, 3, 29, 7), [[L(2026, 3, 28, 23), L(2026, 3, 29, 7), 'deep']])]);
  assert.deepEqual([spring[0].day, spring[0].sl, spring[0].sld], ['2026-03-29', 420, 420], 'clocks forward: 7 h');
  assert.equal(spring[0].sle - spring[0].sls, 7 * 3600);
});

test('empty and broken input: nothing; h:mm; outside the app nothing is offered', () => {
  assert.deepEqual(reduceNights([]), []); assert.deepEqual(reduceNights(null), []); assert.deepEqual(reduceNights(undefined), []);
  assert.deepEqual(reduceNights([null, 1, {}, { dataType: 'steps', startDate: L(2026, 12, 1, 0), endDate: L(2026, 12, 1, 8) }, { startDate: 'x', endDate: 'y', sleepState: 'deep' },
    { startDate: L(2026, 12, 1, 8), endDate: L(2026, 12, 1, 0), sleepState: 'deep' }, { startDate: L(2026, 12, 1, 0), endDate: L(2026, 12, 1, 8), sleepState: 'dreaming' }]), []);
  assert.equal(fmtHM(452), '7:32'); assert.equal(fmtHM(60), '1:00'); assert.equal(fmtHM(5), '0:05'); assert.equal(fmtHM(479.6), '8:00');
  const i = sleepInfo(); assert.equal(i.app, false); assert.equal(i.can, false); assert.equal(i.hint, '');
  assert.match(HINT.ios, /^Garmin Connect > More > Settings > Connected Apps > Apple Health: turn on Sleep$/); assert.match(HINT.android, /Health Connect: turn on Sleep$/);
});

test('every night reduceNights makes is one the server takes (validateNight)', async () => {
  process.env.RIDEFRAME_DATA ||= (await import('node:os')).tmpdir() + '/rf-sleepsync-test-unused'; // validateNight does no I/O; never the real data folder
  const { validateNight } = await import('./health-api.mjs');
  const nights = reduceNights([...ios(GARMIN_IOS, n1()), android('a', L(2026, 12, 2, 22, 50), L(2026, 12, 3, 6, 20))]), now = new Date(2026, 11, 8, 12).getTime();
  assert.equal(nights.length, 2); for (const n of nights) { const v = validateNight(n, 'apple', now); assert.ok(!v.error, v.error); }
});
