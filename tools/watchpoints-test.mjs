// Wizard points for rides recorded with the Garmin watch (owner 25.12.): js/wizpoints.js activityPoints / creditActivities, the wallet's
// list of paid activities (credited) through clean / merge, two devices, and a real serve.mjs with a temp data folder: the watch's
// own upload is what gets paid, story PUT / GET keeps the list. Usage: node --test tools/watchpoints-test.mjs   (no real data is touched)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';
import { activityPoints, creditActivities, creditText, cleanWallet, mergeWallet, weekKey, WP } from '../js/wizpoints.js';
import { WP_INFO } from '../js/story.js';

const NOW = new Date(2026, 11, 25, 18).getTime(), DAY = 864e5; // a Friday; its week began Mon 21 Dec
const ride = (id, o = {}) => ({ id: 'watch-' + id, source: 'watch', sportType: 'Ride', sport: 'ride', routeId: 'ext', start: NOW - DAY, date: NOW - DAY, duration: 3600, elapsed: 3700, distance: 30000, gain: 300, avgPower: 0, ...o });
const ledger = (wp = {}) => ({ week: weekKey(NOW), weekWp: 0, wp: { earned: 1000, spent: 0, owned: [], v: 1, ...wp } });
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
  assert.equal(L.wp.earned, 1060); assert.equal(L.weekWp, 60); assert.deepEqual(L.wp.credited, ['watch-a']);
  assert.deepEqual(creditActivities(L, [ride('a'), ride('a')], opt), []); assert.equal(L.wp.earned, 1060); assert.equal(L.weekWp, 60);
});
test('creditActivities: 30 days back; a ride of an earlier week is not in this week\'s total', () => {
  const L = ledger(), r = creditActivities(L, [ride('old', { start: NOW - 31 * DAY }), ride('last', { start: NOW - 29 * DAY }), ride('sun', { start: new Date(2026, 11, 20, 23, 59).getTime() }), ride('mon', { start: new Date(2026, 11, 21, 0, 1).getTime() })], opt);
  assert.deepEqual(r.map(x => x.id), ['watch-last', 'watch-sun', 'watch-mon']); assert.equal(L.wp.earned, 1180); assert.equal(L.weekWp, 60, 'only Monday\'s');
});
test('creditActivities: 3D rides, Strava and phone records and other sports are skipped; a 0-point ride is remembered quietly', () => {
  const L = ledger(), r = creditActivities(L, [{ ...ride('x'), id: 'abc123', source: undefined }, { ...ride('x'), source: undefined }, { ...ride('x'), id: 'st99', source: 'strava' }, { ...ride('x'), id: 'abc', source: 'watch' },
    ride('run', { sportType: 'Run' }), ride('short', { duration: 300 }), null], opt);
  assert.deepEqual(r, []); assert.equal(L.wp.earned, 1000); assert.deepEqual(L.wp.credited, ['watch-short']);
});
test('creditActivities: the day caps run over the rides of one calendar day', () => {
  const at = h => new Date(2026, 11, 24, h).getTime(), big = (id, h) => ride(id, { start: at(h), distance: 100e3, gain: 2000 });
  const r = creditActivities(ledger(), [big('b', 14), big('a', 8), ride('c', { distance: 100e3, gain: 2000, start: NOW - 5 * DAY })], opt), p = Object.fromEntries(r.map(x => [x.id, [x.parts.distance, x.parts.climbing]]));
  assert.deepEqual(p, { 'watch-a': [100, 200], 'watch-b': [50, 100], 'watch-c': [100, 200] });
});
test('two devices: A credits, the wallets merge, B credits nothing more', () => {
  const A = ledger(), B = ledger(), list = [ride('a'), ride('b', { start: NOW - 2 * DAY })];
  creditActivities(A, list, opt); assert.equal(A.wp.earned, 1120);
  Object.assign(B.wp, mergeWallet(B.wp, cleanWallet(A.wp)));
  assert.deepEqual(creditActivities(B, list, opt), []); assert.equal(B.wp.earned, 1120);
});
test('credited in the wallet: cleaned, a union, survives an old client, the newest 500 stay', () => {
  const w = { earned: 10, spent: 0, owned: [], credited: ['watch-aB_1', '../x', 7, 'watch-aB_1', 'a b'] };
  assert.deepEqual(cleanWallet(w).credited, ['watch-aB_1']); assert.ok(!('credited' in cleanWallet({ earned: 1 })));
  assert.deepEqual(mergeWallet(w, { earned: 20, spent: 0, owned: [] }).credited, ['watch-aB_1']); assert.deepEqual(mergeWallet({ earned: 20 }, w).credited, ['watch-aB_1']);
  assert.deepEqual(mergeWallet({ credited: ['a', 'b'] }, { credited: ['b', 'c'] }).credited.sort(), ['a', 'b', 'c']);
  const n = [...Array(501)].map((_, i) => 'watch-' + i);
  assert.deepEqual(cleanWallet({ credited: n }).credited, n.slice(1));
  for (const m of [mergeWallet({ credited: n.slice(0, 500) }, { credited: ['watch-new'] }), mergeWallet({ credited: ['watch-new'] }, { credited: n.slice(0, 500) })]) { assert.equal(m.credited.length, 500); assert.ok(m.credited.includes('watch-new') && m.credited.includes('watch-499') && !m.credited.includes('watch-0')); }
});
test('texts: the toast and the "?"', () => {
  const L = ledger(), one = creditActivities(L, [ride('a')], opt); assert.equal(creditText(one), '+60 Wizard points · Outdoor ride 24 Dec');
  assert.equal(creditText(creditActivities(ledger(), [ride('v', { sportType: 'VirtualRide' })], opt)), '+60 Wizard points · Indoor ride 24 Dec');
  assert.equal(creditText(creditActivities(ledger(), ['a', 'b', 'c'].map(x => ride(x)), opt)), '+180 Wizard points · 3 watch rides');
  assert.match(WP_INFO, /Garmin watch too/);
});

// ---- the server ----
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv = null, DATA = null;
after(async () => { srv?.kill(); if (DATA) await rm(DATA, { recursive: true, force: true }); });
test('server: a ride as the watch stores it gets paid; story PUT / GET keeps credited, also after an old client and with a full list', async () => {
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
  assert.deepEqual((await story()).wallet, { earned: 110, spent: 0, owned: [], v: 1, credited: ['watch-ride12345'] });
  await call('PUT', 'story', { token, body: { week: wk, wp: 0, wallet: { earned: 90, spent: 20, owned: [] } } });
  const w = (await story()).wallet; assert.deepEqual(w, { earned: 110, spent: 20, owned: [], v: 1, credited: ['watch-ride12345'] }, 'an old client never wipes the list');
  const B = { week: wk, weekWp: 0, wp: mergeWallet(null, w) }; assert.deepEqual(creditActivities(B, [got], { ftp: 250, now }), [], 'a new device pays nothing again');
  const full = [...Array(500)].map((_, i) => 'watch-' + String(i).padStart(40, 'x')); // the longest ids the watch may send
  assert.equal((await call('PUT', 'story', { token, body: { week: wk, wallet: { earned: 1, spent: 0, owned: [], credited: full } } })).status, 200, 'a full list fits');
  assert.equal((await story()).wallet.credited.length, 500);
});
