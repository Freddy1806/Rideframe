// Wizard points for recorded rides (owner 25.12.: Garmin watch, above all outdoors): js/wizpoints.js activityPoints / creditActivities, the
// wallet's map of paid activities (credited) through clean / merge, two devices, Strava copies, rides that were also ridden in the 3D app,
// and a real serve.mjs with a temp data folder: the watch's own upload is what gets paid, story PUT / GET keeps the map. Usage: node --test tools/watchpoints-test.mjs   (no real data is touched)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';
import { activityPoints, creditActivities, creditText, cleanWallet, mergeWallet, balanceOf, earn, weekKey, WP } from '../js/wizpoints.js';
import { fromStrava, mergeAct, plan } from '../js/actimport.js';
import { WP_INFO } from '../js/story.js';

const NOW = new Date(2026, 11, 25, 18).getTime(), DAY = 864e5; // a Friday; its week began Mon 21 Dec
const ride = (id, o = {}) => ({ id: 'watch-' + id, source: 'watch', sportType: 'Ride', sport: 'ride', routeId: 'ext', start: NOW - DAY, date: NOW - DAY, duration: 3600, elapsed: 3700, distance: 30000, gain: 300, avgPower: 0, ...o });
const ledger = (wp = {}) => ({ week: weekKey(NOW), weekWp: 0, wp: { earned: 1000, spent: 0, owned: [], v: 1, ...wp } });
/** a Strava activity as the import stores it (js/actimport.js) */
const strava = (n, o = {}) => { const { ext, ...r } = fromStrava({ id: n, name: 'Lunch ride', sport_type: 'Ride', start_date: new Date(NOW - DAY).toISOString(), elapsed_time: 3700, moving_time: 3600, distance: 30000, total_elevation_gain: 300, ...o }); return r; };
/** a ride in the 3D app (js/ride.js _rideRecord): date = its end */
const world = (o = {}) => ({ id: 'w0rld1', routeId: 'insel_runde', date: NOW - DAY + 3600e3, duration: 3600, distance: 30000, gain: 300, avgPower: 200, complete: true, ...o });
const opt = { ftp: 250, now: NOW };

test('activityPoints: distance and climbing without power; NP before average power; no FTP, no load', () => {
  const p = activityPoints(ride('a'), 250); assert.deepEqual([p.distance, p.climbing, p.intensity, p.total], [30, 30, 0, 60]);
  assert.equal(activityPoints(ride('a', { avgPower: 250 }), 250).intensity, 50, 'one hour at FTP: load 100, half of it');
  assert.equal(activityPoints(ride('a', { avgPower: 200, np: 250 }), 250).intensity, 50, 'NP counts when there');
  assert.equal(activityPoints(ride('a', { avgPower: 250 }), 0).intensity, 0);
  assert.equal(activityPoints(ride('a', { sportType: 'VirtualRide', distance: 0, gain: 0, avgPower: 250 }), 250).total, 50, 'the indoor trainer');
});
test('activityPoints: only bike rides, at least 10 minutes, day caps', () => {
  for (const t of ['Run', 'VirtualRun', 'Walk', 'Hike', 'WeightTraining', 'Swim', 'Workout', undefined]) assert.equal(activityPoints(ride('a', { sportType: t }), 250), null, t);
  assert.equal(activityPoints(null, 250), null);
  assert.equal(activityPoints(ride('a', { duration: 599 }), 250).total, 0); assert.ok(activityPoints(ride('a', { duration: 600 }), 250).total > 0);
  const p = activityPoints(ride('a', { distance: 400e3, gain: 9000 }), 250); assert.deepEqual([p.distance, p.climbing], [WP.dayKm, WP.dayHm / WP.hmPer]);
});
test('creditActivities: pays once into wallet and week, a second call pays nothing', () => {
  const L = ledger(), r = creditActivities(L, [ride('a')], opt);
  assert.deepEqual(r.map(x => [x.id, x.points, x.parts.total]), [['watch-a', 60, 60]]);
  assert.equal(L.wp.earned, 1000, 'earned is what was ridden here'); assert.equal(balanceOf(L.wp), 1060, 'spendable'); assert.equal(L.weekWp, 60); assert.deepEqual(L.wp.credited, { 'watch-a': 60 });
  assert.deepEqual(creditActivities(L, [ride('a'), ride('a')], opt), []); assert.equal(balanceOf(L.wp), 1060); assert.equal(L.weekWp, 60);
});
test('creditActivities: 30 days back; a ride of an earlier week is not in this week\'s total', () => {
  const L = ledger(), r = creditActivities(L, [ride('old', { start: NOW - 31 * DAY }), ride('last', { start: NOW - 29 * DAY }), ride('sun', { start: new Date(2026, 11, 20, 22).getTime() }), ride('mon', { start: new Date(2026, 11, 21, 0, 1).getTime() })], opt);
  assert.deepEqual(r.map(x => x.id), ['watch-last', 'watch-sun', 'watch-mon']); assert.equal(balanceOf(L.wp), 1180); assert.equal(L.weekWp, 60, 'only Monday\'s');
});
test('creditActivities: 3D rides, phone, file and hand-written records and other sports are skipped; a 0-point ride is remembered quietly', () => {
  const L = ledger(), r = creditActivities(L, [{ ...ride('x'), id: 'abc123', source: undefined }, { ...ride('x'), source: undefined }, { ...ride('x'), id: 'man1', source: 'manual' }, { ...ride('x'), id: 'abc', source: 'watch' },
    ride('run', { sportType: 'Run' }), ride('short', { duration: 300 }), null], opt);
  assert.deepEqual(r, []); assert.equal(balanceOf(L.wp), 1000); assert.deepEqual(L.wp.credited, { 'watch-short': 0 });
});
test('creditActivities: the day caps run over the rides of one calendar day', () => {
  const at = h => new Date(2026, 11, 24, h).getTime(), big = (id, h) => ride(id, { start: at(h), distance: 100e3, gain: 2000 });
  const r = creditActivities(ledger(), [big('b', 14), big('a', 8), ride('c', { distance: 100e3, gain: 2000, start: NOW - 5 * DAY })], opt), p = Object.fromEntries(r.map(x => [x.id, [x.parts.distance, x.parts.climbing]]));
  assert.deepEqual(p, { 'watch-a': [100, 200], 'watch-b': [50, 100], 'watch-c': [100, 200] });
});
test('two devices: A credits, the wallets merge, B credits nothing more', () => {
  const A = ledger(), B = ledger(), list = [ride('a'), ride('b', { start: NOW - 2 * DAY })];
  creditActivities(A, list, opt); assert.equal(balanceOf(A.wp), 1120);
  Object.assign(B.wp, mergeWallet(B.wp, cleanWallet(A.wp)));
  assert.deepEqual(creditActivities(B, list, opt), []); assert.equal(balanceOf(B.wp), 1120);
});
test('two devices earn at the same time: nothing is lost, nothing doubled, in either order', () => {
  const A = ledger(), B = ledger(); // the laptop rides in 3D while the phone credits two watch rides; both credit ride a
  earn(A, 88); creditActivities(A, [ride('a')], opt); creditActivities(B, [ride('a'), ride('b', { start: NOW - 2 * DAY })], opt);
  for (const m of [mergeWallet(A.wp, B.wp), mergeWallet(B.wp, A.wp), mergeWallet(mergeWallet(A.wp, B.wp), A.wp)]) { assert.equal(balanceOf(m), 1000 + 88 + 120); assert.equal(m.earned, 1088); }
});
test('credited in the wallet: cleaned, a union, survives an old client, the newest 500 stay', () => {
  const w = { earned: 10, spent: 3, owned: [], credited: { 'watch-aB_1': 60.4, '../x': 5, 'a b': 5, 77: 5, __proto__x: 5, st1: -4, st2: 1e9, st3: 'x' } };
  assert.deepEqual(cleanWallet(w).credited, { 'watch-aB_1': 60, st1: 0, st2: 5000, st3: 0 }); assert.ok(!('credited' in cleanWallet({ earned: 1 })));
  assert.ok(!('credited' in cleanWallet({ credited: ['watch-a'] })), 'a list is dropped'); assert.equal(balanceOf({ earned: 5, spent: 0, credited: ['watch-a'] }), 5);
  const c = { earned: 10, spent: 3, credited: { st1: 7 } }; assert.equal(balanceOf(c), 14); assert.equal(balanceOf({ ...c, grant: 100 }), 114);
  assert.deepEqual(mergeWallet(c, { earned: 20 }).credited, { st1: 7 }); assert.deepEqual(mergeWallet({ earned: 20 }, c).credited, { st1: 7 });
  assert.deepEqual(mergeWallet({ credited: { a: 1, b: 9 } }, { credited: { b: 2, c: 3 } }).credited, { a: 1, b: 9, c: 3 }, 'the higher value on both sides');
  const of = (a, b) => Object.fromEntries([...Array(b - a)].map((_, i) => ['watch-' + (a + i), 1])), keys = m => Object.keys(m.credited);
  assert.deepEqual(keys(cleanWallet({ credited: of(0, 501) })), Object.keys(of(1, 501)));
  for (const m of [mergeWallet({ credited: of(0, 500) }, { credited: { 'watch-new': 5 } }), mergeWallet({ credited: { 'watch-new': 5 } }, { credited: of(0, 500) })]) { assert.equal(keys(m).length, 500); assert.ok(keys(m).includes('watch-new') && keys(m).includes('watch-499') && !keys(m).includes('watch-0')); }
});
test('our watch ride and its Strava copy pay once under the watch\'s key, whichever came first', () => {
  const w = ride('tw1n567'), st = strava(501), merged = { ...mergeAct(st, w), watch: 'tw1n567' }; // tools/watch-feed.mjs storeActivity: Strava was first
  const L = ledger(), p = creditActivities(L, [merged], opt); assert.deepEqual(L.wp.credited, { 'watch-tw1n567': 60 }); assert.equal(p.length, 1);
  assert.deepEqual(creditActivities(L, [w], opt), []); assert.deepEqual(creditActivities(L, [merged, w], opt), []); assert.equal(balanceOf(L.wp), 1060);
  const M = ledger(); creditActivities(M, [st], opt); assert.deepEqual(M.wp.credited, { st501: 60 }); // paid before the watch sent it
  assert.deepEqual(creditActivities(M, [merged], opt), []); assert.deepEqual(creditActivities(M, [st, w], opt), []); assert.equal(balanceOf(M.wp), 1060);
  const N = ledger(); assert.deepEqual(creditActivities(N, [st, w], opt).map(x => x.id), ['watch-tw1n567'], 'both stored: the watch\'s own record is paid');
  const v = { ...strava(502, { sport_type: 'VirtualRide' }), watch: 'erg12345' }; assert.deepEqual(creditActivities(ledger(), [v], opt).map(x => [x.id, x.indoor]), [['watch-erg12345', true]], 'our trainer ride too');
});
test('an outdoor ride from Garmin\'s own app, only on Strava, is paid under its record id; indoor, virtual and other sports are not', () => {
  const L = ledger(), r = creditActivities(L, [strava(601)], opt); assert.deepEqual(r.map(x => [x.id, x.points]), [['st601', 60]]); assert.equal(creditText(r), '+60 Wizard points · Outdoor ride 24 Dec');
  for (const o of [{ sport_type: 'VirtualRide' }, { trainer: true }, { sport_type: 'Run' }, { sport_type: 'Hike' }]) assert.deepEqual(creditActivities(ledger(), [strava(602, o)], opt), [], JSON.stringify(o));
  assert.equal(creditActivities(ledger(), [strava(603, { sport_type: 'GravelRide' })], opt).length, 1);
  assert.equal(activityPoints(strava(604, { average_watts: 250 }), 250).intensity, 0, 'guessed watts do not count'); assert.equal(activityPoints(strava(605, { average_watts: 200, device_watts: true, weighted_average_watts: 250 }), 250).intensity, 50);
});
test('a Strava copy of a ride from the 3D app is never paid', () => {
  const up = fromStrava({ id: 701, sport_type: 'Ride', start_date: new Date(NOW - DAY).toISOString(), elapsed_time: 3600, external_id: 'rideframe-w0rld1.tcx' });
  assert.deepEqual(plan([world()], [up]).add, [], 'our own upload is not even imported');
  assert.deepEqual(creditActivities(ledger(), [world(), strava(702, { sport_type: 'VirtualRide' })], opt), []);
  assert.deepEqual(creditActivities(ledger(), [world({ date: NOW - 5 * DAY, strava: 'https://www.strava.com/activities/703' }), strava(703)], opt), [], 'linked');
});
test('more than half the time shared with a 3D ride or a ride already paid: skipped for good', () => {
  const L = ledger(), w = ride('a'); assert.deepEqual(creditActivities(L, [world(), w], opt), []); assert.deepEqual(L.wp.credited, { 'watch-a': 0 });
  assert.deepEqual(creditActivities(L, [w], opt), [], 'also after the 3D ride was deleted');
  assert.equal(creditActivities(ledger(), [world({ date: NOW - DAY + 1000e3 }), w], opt).length, 1, 'only the first minutes shared');
  for (const routeId of ['outdoor', 'pure']) assert.equal(creditActivities(ledger(), [world({ routeId }), w], opt).length, 1, routeId + ': that page pays no points itself');
  const M = ledger(), two = [strava(801), strava(802, { start_date: new Date(NOW - DAY + 60e3).toISOString() })]; // two devices, one ride
  assert.equal(creditActivities(M, two, opt).length, 1); assert.deepEqual(M.wp.credited, { st801: 60, st802: 0 });
  const N = ledger(); creditActivities(N, [two[0]], opt); assert.deepEqual(creditActivities(N, two, opt), [], 'paid in an earlier pass');
});
test('texts: the toast and the "?"', () => {
  const L = ledger(), one = creditActivities(L, [ride('a')], opt); assert.equal(creditText(one), '+60 Wizard points · Outdoor ride 24 Dec');
  assert.equal(creditText(creditActivities(ledger(), [ride('v', { sportType: 'VirtualRide' })], opt)), '+60 Wizard points · Indoor ride 24 Dec');
  assert.equal(creditText(creditActivities(ledger(), ['a', 'b', 'c'].map((x, i) => ride(x, { start: NOW - (i + 1) * DAY })), opt)), '+180 Wizard points · 3 watch rides');
  assert.equal(creditText(creditActivities(ledger(), [ride('a'), strava(9, { start_date: new Date(NOW - 3 * DAY).toISOString() })], opt)), '+120 Wizard points · 2 rides');
  assert.match(WP_INFO, /Garmin watch too/);
});

// ---- the server ----
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv = null, DATA = null;
after(async () => { srv?.kill(); if (DATA) await rm(DATA, { recursive: true, force: true }); });
test('server: a ride as the watch stores it gets paid; story PUT / GET keeps credited, also after an old client and with a full map', async () => {
  DATA = await mkdtemp(join(tmpdir(), 'rf-watchpoints-test-')); const port = await free(), base = `http://127.0.0.1:${port}`;
  srv = spawn(process.execPath, ['serve.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/account/ping'); break; } catch { await wait(100); } }
  const call = async (method, p, { body, token } = {}) => { const r = await fetch(base + '/api/account/' + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { 'X-RF-Token': token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const reg = await call('POST', 'register', { body: { name: 'Watch Points', email: 'wp@example.org', password: 'secret-pw-1', password2: 'secret-pw-1' } }); assert.equal(reg.status, 200);
  const token = reg.j.token, now = Date.now(), wk = weekKey();
  // the watch's record through the real validation and record code of tools/watch-feed.mjs, then through the account's ride store
  const { validateAct, toActivity } = await import('./watch-feed.mjs');
  const v = await validateAct({ id: 'ride12345', type: 'Ride', start: Math.floor(now / 1000) - 4000, duration: 3700, moving: 3600, dist: 30000, climb: 300, hr: 140, maxHr: 160, kcal: 700, power: 250 }); assert.ok(!v.error, v.error);
  const rec = await toActivity(v); assert.equal((await call('PUT', 'rides/' + rec.id, { token, body: rec })).status, 200);
  const got = (await call('GET', 'rides/' + rec.id, { token })).j, L = { week: wk, weekWp: 0, wp: cleanWallet(null) };
  assert.equal(creditActivities(L, [got], { ftp: 250, now })[0].points, 110, '30 km + 300 m + one hour at FTP');
  assert.equal((await call('PUT', 'story', { token, body: { week: wk, wp: L.weekWp, wallet: L.wp } })).status, 200);
  const story = async () => (await call('GET', 'story', { token })).j;
  assert.deepEqual((await story()).wallet, { earned: 0, spent: 0, owned: [], v: 1, credited: { 'watch-ride12345': 110 } });
  await call('PUT', 'story', { token, body: { week: wk, wp: 0, wallet: { earned: 90, spent: 20, owned: [] } } });
  const w = (await story()).wallet; assert.equal(balanceOf(w), 180, 'both devices\' points'); assert.deepEqual(w, { earned: 90, spent: 20, owned: [], v: 1, credited: { 'watch-ride12345': 110 } }, 'an old client never wipes the map');
  const B = { week: wk, weekWp: 0, wp: mergeWallet(null, w) }; assert.deepEqual(creditActivities(B, [got], { ftp: 250, now }), [], 'a new device pays nothing again');
  const full = Object.fromEntries([...Array(500)].map((_, i) => ['watch-' + String(i).padStart(40, 'x'), 5000])); // the longest ids the watch may send
  assert.equal((await call('PUT', 'story', { token, body: { week: wk, wallet: { earned: 1, spent: 0, owned: [], credited: full } } })).status, 200, 'a full map fits');
  assert.equal(Object.keys((await story()).wallet.credited).length, 500);
});
