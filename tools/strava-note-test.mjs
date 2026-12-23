// A workout ridden with the watch gets its RIDEFRAME title and description on Strava once (tools/strava-note.mjs, owner 08.12.):
// the default-name rule, noteActivity() against a mocked fetch (what is sent, what is left alone, errors), and the host's background
// pass (tools/strava-auto.mjs) against a fake Strava in this process: link, one PUT, never again, nothing without write permission.
// Never a real Strava call. Usage: node --test tools/strava-note-test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, writeFile, readFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const nowS = () => Math.floor(Date.now() / 1000);
const fake = { acts: [], one: {}, puts: [], gets: 0, putStatus: 200 };
let F, S, base, DATA, M, A, N;

before(async () => {
  F = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); let b = ''; for await (const c of req) b += c;
    const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'X-RateLimit-Limit': '100,1000', 'X-RateLimit-Usage': '1,10' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/oauth/token') return json(200, { access_token: 'fresh', refresh_token: 'r2', expires_at: nowS() + 21600 });
    if (u.pathname === '/api/v3/athlete/activities') return json(200, fake.acts.filter(a => Date.parse(a.start_date) / 1000 > +u.searchParams.get('after')));
    const m = u.pathname.match(/^\/api\/v3\/activities\/(\d+)$/);
    if (m && req.method === 'GET') { fake.gets++; return fake.one[m[1]] ? json(200, fake.one[m[1]]) : json(404, {}); }
    if (m && req.method === 'PUT') { fake.puts.push({ id: m[1], auth: req.headers.authorization, body: JSON.parse(b) }); if (fake.putStatus === 200) Object.assign(fake.one[m[1]], JSON.parse(b)); return json(fake.putStatus, fake.one[m[1]] || {}); }
    json(404, {});
  }).listen(0, '127.0.0.1');
  await new Promise(r => F.once('listening', r));
  DATA = await mkdtemp(join(tmpdir(), 'rf-strava-note-test-'));
  Object.assign(process.env, { RIDEFRAME_DATA: DATA, STRAVA_BASE: `http://127.0.0.1:${F.address().port}`, RIDEFRAME_INVITE: '' });
  await writeFile(join(DATA, 'strava.json'), JSON.stringify({ client_id: 'test-client', client_secret: 'test-only-not-a-secret' }));
  const tok = (a, scope) => ({ access_token: a, refresh_token: 'r-' + a, expires_at: nowS() + 3600, athlete: { id: 7, name: 'T' }, at: Date.now(), scope });
  await writeFile(join(DATA, 'strava_tokens.json'), JSON.stringify({ ['a'.repeat(48)]: tok('tok-a', 'read,activity:write,activity:read_all'), ['b'.repeat(48)]: tok('tok-b', 'read,activity:read_all') }));
  M = await import('./strava-auto.mjs'); A = await import('./accounts-api.mjs'); N = await import('./strava-note.mjs');
  const { stravaApi } = await import('./strava-api.mjs');
  S = createServer(async (req, res) => { const p = new URL(req.url, 'http://x').pathname; await M.stravaLink(req, p).catch(() => {}); if (!(await A.accountsApi(req, res, p) || await stravaApi(req, res, p))) { res.writeHead(404); res.end(); } }).listen(0, '127.0.0.1');
  await new Promise(r => S.once('listening', r)); base = `http://127.0.0.1:${S.address().port}`;
});
after(async () => { S?.close(); F?.close(); if (DATA) await rm(DATA, { recursive: true, force: true }); });

const call = async (method, path, { token, key, body, ip } = {}) => { const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(ip ? { 'X-Forwarded-For': ip } : {}), ...(token ? { 'X-RF-Token': token } : {}), ...(key ? { 'X-Strava-Key': key } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, j: await r.json().catch(() => null) }; };
let nUser = 0;
const register = async () => { const name = 'Note Rider ' + ++nUser, r = await call('POST', '/api/account/register', { body: { name, email: `n${nUser}@example.test`, password: 'secret123' }, ip: '10.1.0.' + nUser }); assert.equal(r.status, 200, JSON.stringify(r.j));
  const acc = JSON.parse(await readFile(join(DATA, 'accounts.json'), 'utf8')), u = acc.users[name.toLowerCase()]; return { token: r.j.token, id: u.id, dir: join(DATA, 'users', u.id) }; };

/** a watch workout ride as tools/watch-feed.mjs stores it: 3 × 13 × 30/15 with the steps as ridden, set 3 ended after 11 */
function watchRide(id, start) {
  const st = [{ l: 'Warm-up', k: 'warm', at: 0, t: 600, d: 600, w: 150 }]; let at = 600, n = 0;
  for (let s = 1; s <= 3; s++) for (let k = 1; k <= 13; k++) {
    const ran = !(s === 3 && k > 11); st.push({ l: `Interval ${++n}`, k: 'work', at: ran ? at : null, t: ran ? 30 : 0, d: 30, w: 370, ...(ran ? { aw: 368 - s * 2, ahr: 170 + s * 3 } : { s: 'n' }) }); if (ran) at += 30;
    if (k < 13) { st.push({ l: 'Rest', k: 'rest', at: ran && k < 11 || s < 3 ? at : null, t: ran && (k < 11 || s < 3) ? 15 : 0, d: 15, w: 125, ...(ran && (k < 11 || s < 3) ? { aw: 130 } : { s: 'n' }) }); if (ran && (k < 11 || s < 3)) at += 15; }
    else if (s < 3) { st.push({ l: 'Rest', k: 'rest', at, t: 180, d: 180, w: 130, aw: 131 }); at += 180; }
  }
  st.push({ l: 'Cool-down', k: 'cool', at: null, t: 0, d: 600, w: 120, s: 'n' });
  return { id: 'watch-' + id, routeId: 'ext', sportType: 'VirtualRide', sport: 'ride', start: start * 1000, date: start * 1000, duration: at, elapsed: at + 30, complete: true, avgPower: 231, np: 268, avgHr: 152,
    source: 'watch', workout: 'Virtual ride', distance: 0, gain: 0, outdoor: false, wkName: '30/15, 3 x 13', wkId: 'c_30_15_3x13', wSteps: st };
}
const EXPECT = `30/15, 3 x 13 · target 370 W · ended early
Set 1: 13/13 · avg 366 W · 173 bpm
Set 2: 13/13 · avg 364 W · 176 bpm
Set 3: 11/13 · avg 362 W · 179 bpm
Work total 18:30 at 364 W · ride 43:30, avg 231 W

Ridden on the trainer with the RIDEFRAME watch app.`;

test('default names: Strava\'s time of day (English, German) and bare sport names; anything typed is the rider\'s own', () => {
  for (const n of ['Afternoon Ride', 'Morning Virtual Ride', 'Evening Workout', 'Lunch Ride', 'Night Ride', 'Fahrt am Nachmittag', 'Morgendliche Radfahrt', 'Radfahrt am Abend', 'Abendliche Fahrt', 'Nächtliche Radfahrt',
    'Virtuelle Radfahrt am Mittag', 'Indoor Cycling', 'Indoor ride', ' afternoon  ride ', 'Radfahren']) assert.ok(N.isDefaultName(n), n);
  for (const n of ['30/15 mit Tom', 'Afternoon Ride with Tom', 'RIDEFRAME · 30/15', 'Fahrt am Nachmittag 🔥', 'Hamburg Radfahren', '', null, 'Lunch Ride to the lake']) assert.ok(!N.isDefaultName(n), String(n));
});

test('noteActivity: default name and no description -> one GET, one PUT with the RIDEFRAME title and the intervals', async () => {
  const calls = [], mock = async (url, o = {}) => { calls.push({ url, method: o.method || 'GET', auth: o.headers?.Authorization, body: o.body && JSON.parse(o.body) });
    return { status: 200, headers: new Headers(), json: async () => o.method === 'PUT' ? {} : { id: 42, name: 'Fahrt am Nachmittag', description: null } }; };
  const r = await N.noteActivity(watchRide('w1', nowS() - 3600), '42', 'dummy-token', { fetch: mock });
  assert.deepEqual(r.done, true); assert.equal(r.why, 'set');
  assert.deepEqual(calls.map(c => [c.method, c.url.replace(/^.*\/api\/v3/, '')]), [['GET', '/activities/42'], ['PUT', '/activities/42']]);
  assert.equal(calls[1].auth, 'Bearer dummy-token');
  assert.deepEqual(calls[1].body, { name: 'RIDEFRAME · 30/15, 3 x 13', description: EXPECT });
});

test('noteActivity: a typed name stays (only the empty description is set), a RIDEFRAME name or a full activity is left alone, errors retry', async () => {
  const run = async (act, putStatus = 200, getStatus = 200) => { const calls = []; const mock = async (url, o = {}) => { calls.push({ method: o.method || 'GET', body: o.body && JSON.parse(o.body) });
    return { status: o.method === 'PUT' ? putStatus : getStatus, json: async () => o.method === 'PUT' ? {} : act }; };
    return { r: await N.noteActivity(watchRide('w2', nowS() - 3600), '43', 'dummy-token', { fetch: mock }), calls }; };
  let x = await run({ name: 'Hard 30/15 with Tom', description: '' });
  assert.deepEqual(x.calls[1].body, { description: EXPECT }); assert.equal(x.r.done, true);
  x = await run({ name: 'Afternoon Ride', description: 'Legs were empty' });
  assert.deepEqual(x.calls[1].body, { name: 'RIDEFRAME · 30/15, 3 x 13' });
  x = await run({ name: 'RIDEFRAME · 30/15, 3 x 13', description: '' }); assert.equal(x.calls.length, 1); assert.deepEqual([x.r.done, x.r.why], [true, 'named already']);
  x = await run({ name: 'Tom', description: 'mine' }); assert.equal(x.calls.length, 1); assert.equal(x.r.done, true);
  x = await run({ name: 'Afternoon Ride' }, 403); assert.deepEqual([x.r.done, x.r.why], [false, 'no write permission']);
  x = await run({ name: 'Afternoon Ride' }, 500); assert.deepEqual([x.r.done, x.r.why], [false, 'strava 500']);
  x = await run(null, 200, 429); assert.deepEqual([x.r.done, x.r.why, x.calls.length], [false, 'limit', 1]);
  x = await run(null, 200, 404); assert.deepEqual([x.r.done, x.r.why], [true, 'gone']);
  // 23.12.: a trainer ride without a structured workout is named too (tools/watchtitle-test.mjs); an outdoor ride without one is no workout
  assert.deepEqual(await N.noteActivity({ ...watchRide('w3', 1), wkName: '', sportType: 'Ride', outdoor: true }, '1', 't', { fetch: () => assert.fail('no call without a workout') }), { done: true, why: 'no workout' });
});

test('watch rides without steps: the part at the ERG target from the 10 s series', async () => {
  const { watchText } = await import('../js/workoutlaps.js');
  const sm = Array.from({ length: 300 }, (_, i) => [i * 10 + 5, 0, i % 3 ? 365 : 130, 0, 90, 165]), tg = sm.map((_, i) => i % 3 ? 370 : 125);
  const t = watchText({ wkName: 'VO2max 5 x 3', elapsed: 3010, duration: 3000, avgPower: 287, np: 310, avgHr: 160, samples: sm, ergTarget: tg });
  assert.equal(t.name, 'RIDEFRAME · VO2max 5 x 3');
  assert.equal(t.description, 'VO2max 5 x 3 · target 370 W\nAt target: 33:20 · avg 365 W · 165 bpm\nRide 50:10 · avg 287 W · NP 310 W · 160 bpm\n\nRidden on the trainer with the RIDEFRAME watch app.');
  assert.equal(watchText({ wkName: '' }), null);
});

test('background pass: the import links the watch workout to its Strava activity and names it once; never again; nothing without write permission', async () => {
  const U = await register(), start = nowS() - 4 * 3600;
  assert.equal((await call('PUT', '/api/account/stravagone', { token: U.token, body: { ids: [] } })).status, 200);
  await call('GET', '/api/strava/status', { token: U.token, key: 'a'.repeat(48) }); // the account's Strava key (signed-in browser)
  await mkdir(join(U.dir, 'rides'), { recursive: true });
  await writeFile(join(U.dir, 'rides', 'watch-w9.json'), JSON.stringify(watchRide('w9', start)));
  const sa = { id: 5551, name: 'Fahrt am Nachmittag', sport_type: 'VirtualRide', type: 'VirtualRide', start_date: new Date((start + 15) * 1000).toISOString(), elapsed_time: 2500, moving_time: 2480, distance: 0, trainer: true };
  fake.acts = [sa]; fake.one = { 5551: { ...sa, description: '' } };
  await M.runStravaAuto();
  const r = JSON.parse(await readFile(join(U.dir, 'rides', 'watch-w9.json'), 'utf8'));
  assert.equal(r.stravaId, '5551', 'linked'); assert.deepEqual([r.stravaNote.name, r.stravaNote.desc], [true, true]); assert.equal(r.workout, 'RIDEFRAME · 30/15, 3 x 13', 'the feed shows the new name too');
  assert.equal(fake.puts.length, 1); assert.deepEqual(fake.puts[0].body, { name: 'RIDEFRAME · 30/15, 3 x 13', description: EXPECT });
  assert.equal(fake.puts[0].auth, 'Bearer tok-a');
  await M.runStravaAuto(); await M.runStravaAuto();
  assert.equal(fake.puts.length, 1, 'once: the flag in the ride');
  // a connection without activity:write: nothing is sent, the ride stays open for a reconnect
  const V = await register(), s2 = nowS() - 3 * 3600;
  await call('PUT', '/api/account/stravagone', { token: V.token, body: { ids: [] } });
  await call('GET', '/api/strava/status', { token: V.token, key: 'b'.repeat(48) });
  await mkdir(join(V.dir, 'rides'), { recursive: true });
  await writeFile(join(V.dir, 'rides', 'watch-w8.json'), JSON.stringify(watchRide('w8', s2)));
  const sb = { ...sa, id: 5552, start_date: new Date((s2 + 10) * 1000).toISOString() }; fake.acts = [sb]; fake.one[5552] = { ...sb };
  const logs = [], log = console.log; console.log = (...a) => logs.push(a.join(' '));
  try { await M.runStravaAuto(); await M.runStravaAuto(); } finally { console.log = log; }
  const v = JSON.parse(await readFile(join(V.dir, 'rides', 'watch-w8.json'), 'utf8'));
  assert.equal(v.stravaId, '5552'); assert.equal(v.stravaNote, undefined); assert.equal(fake.puts.length, 1);
  assert.equal(logs.filter(l => /not named on Strava/.test(l)).length, 1, 'one log line');
  assert.ok(!logs.some(l => /tok-|secret/.test(l)), 'no token in the log');
});

test('background pass: a Strava activity the rider already renamed keeps its name; a failing PUT is tried 3 times, then given up', async () => {
  const U = await register(), start = nowS() - 6 * 3600;
  await call('PUT', '/api/account/stravagone', { token: U.token, body: { ids: [] } });
  await call('GET', '/api/strava/status', { token: U.token, key: 'a'.repeat(48) });
  await mkdir(join(U.dir, 'rides'), { recursive: true });
  const linked = { ...watchRide('w7', start), stravaId: '5553', strava: 'https://www.strava.com/activities/5553' }; // the phone's import linked it already
  await writeFile(join(U.dir, 'rides', 'watch-w7.json'), JSON.stringify(linked));
  fake.acts = []; fake.one[5553] = { id: 5553, name: 'Sufferfest with Tom', description: '' };
  const n0 = fake.puts.length; await M.runStravaAuto();
  assert.deepEqual(fake.puts.slice(n0).map(p => p.body), [{ description: EXPECT }]);
  const w = JSON.parse(await readFile(join(U.dir, 'rides', 'watch-w7.json'), 'utf8')); assert.deepEqual([w.stravaNote.name, w.stravaNote.desc, w.workout], [false, true, 'Virtual ride']);
  const bad = { ...watchRide('w6', start - 3600), stravaId: '5554' }; fake.one[5554] = { id: 5554, name: 'Afternoon Ride' }; fake.putStatus = 500;
  await writeFile(join(U.dir, 'rides', 'watch-w6.json'), JSON.stringify(bad));
  const logs = [], log = console.log; console.log = (...a) => logs.push(a.join(' '));
  try { for (let i = 0; i < 5; i++) await M.runStravaAuto(); } finally { console.log = log; fake.putStatus = 200; }
  const b = JSON.parse(await readFile(join(U.dir, 'rides', 'watch-w6.json'), 'utf8'));
  assert.equal(fake.puts.filter(p => p.id === '5554').length, 3); assert.deepEqual(b.stravaNote.skip, 'failed');
  assert.equal(logs.filter(l => /naming a watch workout failed/.test(l)).length, 3);
});

