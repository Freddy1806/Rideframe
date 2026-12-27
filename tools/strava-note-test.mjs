// A workout ridden with the watch gets its RIDEFRAME title and description on Strava once (tools/strava-note.mjs, owner 08.12.):
// the default-name rule, noteActivity() against a mocked fetch (what is sent, what is left alone, errors), and the host's background
// pass (tools/strava-auto.mjs) against a fake Strava in this process: link, one PUT, never again, nothing without write permission.
// Never a real Strava call. Usage: node --test tools/strava-note-test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, writeFile, readFile, readdir, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const nowS = () => Math.floor(Date.now() / 1000);
const fake = { acts: [], one: {}, puts: [], gets: 0, putStatus: 200, afters: [] };
let F, S, base, DATA, M, A, N;

before(async () => {
  F = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); let b = ''; for await (const c of req) b += c;
    const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'X-RateLimit-Limit': '100,1000', 'X-RateLimit-Usage': '1,10' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/oauth/token') return json(200, { access_token: 'fresh', refresh_token: 'r2', expires_at: nowS() + 21600 });
    if (u.pathname === '/api/v3/athlete/activities') { fake.afters.push(+u.searchParams.get('after')); return json(200, fake.acts.filter(a => Date.parse(a.start_date) / 1000 > +u.searchParams.get('after'))); }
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
  S = createServer(async (req, res) => { const p = new URL(req.url, 'http://x').pathname; if (!(await A.accountsApi(req, res, p) || await stravaApi(req, res, p))) { res.writeHead(404); res.end(); } }).listen(0, '127.0.0.1');
  await new Promise(r => S.once('listening', r)); base = `http://127.0.0.1:${S.address().port}`;
});
after(async () => { S?.close(); F?.close(); if (DATA) await rm(DATA, { recursive: true, force: true }); });

const call = async (method, path, { token, key, body, ip } = {}) => { const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(ip ? { 'X-Forwarded-For': ip } : {}), ...(token ? { 'X-RF-Token': token } : {}), ...(key ? { 'X-Strava-Key': key } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, j: await r.json().catch(() => null) }; };
/** key becomes U's: as a page that has just connected Strava while signed in (each key its own athlete; whoever had it before no longer does) */
const connect = async (U, key) => { const f = join(DATA, 'strava_tokens.json'), t = JSON.parse(await readFile(f, 'utf8')); t[key] = { ...t[key], v: 2, athlete: { id: 'of-' + key[0], name: 'T' } }; delete t[key].acc; await writeFile(f, JSON.stringify(t));
  const r = await call('GET', '/api/strava/status', { token: U.token, key }); assert.equal(r.j.connected, true); return r; };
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
const EXPECT = `30/15, 3 x 13 · ended early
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

test('watch rides without steps: the ride\'s numbers, nothing from the ERG target', async () => {
  const { watchText } = await import('../js/workoutlaps.js');
  const sm = Array.from({ length: 300 }, (_, i) => [i * 10 + 5, 0, i % 3 ? 365 : 130, 0, 90, 165]), tg = sm.map((_, i) => i % 3 ? 370 : 125);
  const t = watchText({ wkName: 'VO2max 5 x 3', elapsed: 3010, duration: 3000, avgPower: 287, np: 310, avgHr: 160, samples: sm, ergTarget: tg });
  assert.equal(t.name, 'RIDEFRAME · VO2max 5 x 3');
  assert.equal(t.description, 'VO2max 5 x 3\nRide 50:10 · avg 287 W · NP 310 W · 160 bpm\n\nRidden on the trainer with the RIDEFRAME watch app.');
  assert.equal(watchText({ wkName: '' }), null);
});

test('background pass: the import links the watch workout to its Strava activity and names it once; never again; nothing without write permission', async () => {
  const U = await register(), start = nowS() - 4 * 3600;
  assert.equal((await call('PUT', '/api/account/stravagone', { token: U.token, body: { ids: [] } })).status, 200);
  await connect(U, 'a'.repeat(48)); // the account's Strava key (signed-in browser)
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
  await connect(V, 'b'.repeat(48));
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
  await connect(U, 'a'.repeat(48));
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

/* ---- 23.12. (owner: "RIDEFRAME and then the name of the workout, on Strava and also in the app"): every workout from the watch app ---- */
const linkUser = async key => { const U = await register(); await call('PUT', '/api/account/stravagone', { token: U.token, body: { ids: [] } }); await connect(U, key.repeat(48));
  await mkdir(join(U.dir, 'rides'), { recursive: true }); await mkdir(join(U.dir, 'kraft'), { recursive: true }); return U; };
const rd = (U, sub, id) => readFile(join(U.dir, sub, id + '.json'), 'utf8').then(JSON.parse);
const stAct = (id, start, o = {}) => ({ id, name: 'Fahrt am Nachmittag', sport_type: 'VirtualRide', type: 'VirtualRide', start_date: new Date(start * 1000).toISOString(), elapsed_time: 3000, moving_time: 2990, distance: 0, trainer: true, ...o });
const offer = (...a) => { fake.acts = a; for (const x of a) fake.one[x.id] = { ...x, description: '' }; };
/** the body the watch's trainer sends (garmin/source/Trainer.mc body + toBody): 300 samples of 10 s, ERG target per sample */
const trainerBody = (id, start, tgt, o = {}) => ({ id, type: 'VirtualRide', start, duration: 3000, moving: 2990, dist: 0, climb: 0, hr: 150, maxHr: 178, kcal: 640, power: 230, np: 250,
  s: { dt: 10, pw: tgt.map(t => t ? t - 3 : 140), cad: tgt.map(() => 90), hr: tgt.map(t => t ? 160 : 130), tgt }, ...o });

test('end to end: the watch uploads a structured workout -> record -> Strava "RIDEFRAME · VO2max 5 x 3" -> the same title in the app, also after a merge', async () => {
  const W = await import('./watch-feed.mjs'), { watchTitle } = await import('../js/watchtitle.js'), { mergeAct, fromStrava } = await import('../js/actimport.js');
  const U = await linkUser('a'), start = nowS() - 2 * 3600, tgt = Array.from({ length: 300 }, (_, i) => i % 3 ? 0 : 380);
  const v = await W.validateAct(trainerBody('e2eVO2max1', start, tgt, { wk: 'VO2max 5 x 3', wid: 'c_vo2_5x3' })); assert.equal(v.error, undefined);
  assert.deepEqual((await W.storeActivity(U.id, v))[0], 200);
  const sa = stAct(6601, start + 20); offer(sa);
  await M.runStravaAuto();
  const r = await rd(U, 'rides', 'watch-e2eVO2max1');
  assert.equal(r.wkName, 'VO2max 5 x 3'); assert.equal(r.stravaId, '6601');
  const put = fake.puts.filter(p => p.id === '6601'); assert.equal(put.length, 1); assert.equal(put[0].body.name, 'RIDEFRAME · VO2max 5 x 3'); assert.match(put[0].body.description, /^VO2max 5 x 3\nRide /);
  assert.equal(r.workout, 'RIDEFRAME · VO2max 5 x 3'); assert.equal(watchTitle(r), 'RIDEFRAME · VO2max 5 x 3', 'the app: the same string as Strava');
  const stale = fromStrava(sa); // a phone that read the activity before it was renamed merges Strava's old name in
  assert.equal(watchTitle(mergeAct(r, stale)), 'RIDEFRAME · VO2max 5 x 3'); assert.equal(mergeAct(r, stale).workout, 'RIDEFRAME · VO2max 5 x 3');
  assert.equal(watchTitle({ ...r, workout: 'RIDEFRAME · VO2max 5 x 3' }), 'RIDEFRAME · VO2max 5 x 3', 'never branded twice');
});

test('a trainer ride without a structured workout: "RIDEFRAME · Indoor ride · 230 W", never the ERG target; an outdoor watch ride keeps Strava\'s name', async () => {
  const W = await import('./watch-feed.mjs'), U = await linkUser('a'), s1 = nowS() - 9 * 3600, s2 = nowS() - 7 * 3600, s3 = nowS() - 5 * 3600;
  await W.storeActivity(U.id, await W.validateAct(trainerBody('ergRide0001', s1, Array.from({ length: 300 }, (_, i) => i < 30 ? 0 : 200))));
  await W.storeActivity(U.id, await W.validateAct(trainerBody('freeRide001', s2, Array(300).fill(0))));
  await W.storeActivity(U.id, await W.validateAct({ id: 'outRide0001', type: 'Ride', start: s3, duration: 5400, moving: 5300, dist: 45000, climb: 300, hr: 140, maxHr: 170, kcal: 1100 }));
  offer(stAct(6701, s1 + 15), stAct(6702, s2 + 10, { name: 'Afternoon Ride' }), stAct(6703, s3 + 5, { sport_type: 'Ride', type: 'Ride', elapsed_time: 5400, moving_time: 5300, distance: 45000, trainer: false }));
  const n0 = fake.puts.length; await M.runStravaAuto();
  const by = Object.fromEntries(fake.puts.slice(n0).map(p => [p.id, p.body]));
  assert.equal(by[6701]?.name, 'RIDEFRAME · Indoor ride · 230 W'); assert.match(by[6701].description, /^Ride 50:00 · avg 230 W · NP 250 W · 150 bpm\n\nRidden on the trainer/);
  assert.equal(by[6702]?.name, 'RIDEFRAME · Indoor ride · 230 W');
  assert.equal(by[6703], undefined, 'an outdoor ride is no workout: nothing sent');
  assert.equal((await rd(U, 'rides', 'watch-ergRide0001')).workout, 'RIDEFRAME · Indoor ride · 230 W');
  assert.equal((await rd(U, 'rides', 'watch-outRide0001')).stravaNote, undefined);
});

test('the rides of the last 7 days (linked before, never named) are named on the next passes, 3 per pass; older ones never', async () => {
  const U = await linkUser('a'), tg = Array(30).fill(220);
  const old = (id, daysAgo, sid) => ({ id, routeId: 'ext', sportType: 'VirtualRide', sport: 'ride', start: Date.now() - daysAgo * 864e5, date: Date.now() - daysAgo * 864e5, duration: 300, elapsed: 300, source: 'watch',
    workout: 'Fahrt am Nachmittag', outdoor: false, avgPower: 215, samples: tg.map((t, i) => [i * 10 + 5, 0, 218, 0, 90, 150]), ergTarget: tg, stravaId: String(sid), strava: 'https://www.strava.com/activities/' + sid });
  const recs = [old('watch-o1', 1, 6801), old('watch-o2', 2, 6802), old('watch-o3', 4, 6803), old('watch-o4', 6, 6804), old('watch-o5', 8, 6805)];
  for (const r of recs) { await writeFile(join(U.dir, 'rides', r.id + '.json'), JSON.stringify(r)); fake.one[r.stravaId] = { id: +r.stravaId, name: 'Fahrt am Nachmittag', description: '' }; }
  fake.acts = [];
  const n0 = fake.puts.length; await M.runStravaAuto();
  assert.equal(fake.puts.length - n0, 3, 'NOTE_MAX per pass');
  await M.runStravaAuto(); await M.runStravaAuto();
  const ids = fake.puts.slice(n0).map(p => p.id).sort(); assert.deepEqual(ids, ['6801', '6802', '6803', '6804'], 'the 8 days old one is left alone, each once');
  assert.ok(fake.puts.slice(n0).every(p => p.body.name === 'RIDEFRAME · Indoor ride · 215 W'));
  assert.equal((await rd(U, 'rides', 'watch-o5')).stravaNote, undefined);
});

test('strength from the watch: linked to its Strava copy (WeightTraining / Workout) and named; a seen copy is found again once, reaching back', async () => {
  const WA = await import('./watch-api.mjs'), U = await linkUser('a'), s1 = nowS() - 6 * 3600, s2 = nowS() - 3 * 3600;
  const free = WA.toRecord(WA.validate({ id: 'kfree00001', start: s1, duration: 2400, sets: [], free: true, areas: ['legs', 'push'], hr: { avg: 120, max: 160 } }), new Map(), []);
  const info = new Map([['bench', { n: 'Bench press', t: 'w' }]]);
  const named = WA.toRecord(WA.validate({ id: 'knamed0001', start: s2, duration: 1800, name: 'Push A', sets: [{ ex: 'bench', kg: 80, reps: 8, t: 300 }, { ex: 'bench', kg: 80, reps: 8, t: 600 }] }), info, []);
  assert.equal(named.wkName, 'Push A'); assert.equal(free.wkName, undefined);
  for (const k of [free, named]) await writeFile(join(U.dir, 'kraft', k.id + '.json'), JSON.stringify(k));
  offer(stAct(6901, s1 + 30, { name: 'Krafttraining am Nachmittag', sport_type: 'WeightTraining', type: 'WeightTraining', elapsed_time: 2430, moving_time: 2430, trainer: false, average_heartrate: 121 }),
    stAct(6902, s2 + 20, { name: 'Afternoon Workout', sport_type: 'Workout', type: 'Workout', elapsed_time: 1810, moving_time: 1810, trainer: false }));
  const n0 = fake.puts.length; await M.runStravaAuto();
  const by = Object.fromEntries(fake.puts.slice(n0).map(p => [p.id, p.body]));
  assert.deepEqual(by[6901], { name: 'RIDEFRAME · Strength: Push, Legs', description: 'Strength: Push, Legs\nTime 40:00 · 120 bpm\n\nRecorded with the RIDEFRAME watch app.' });
  assert.deepEqual(by[6902], { name: 'RIDEFRAME · Push A', description: 'Bench press: 2 × 8 @ 80 kg\n\n2 sets · 1280 kg volume · time 30:00\n\nRecorded with the RIDEFRAME watch app.' });
  const k1 = await rd(U, 'kraft', 'watch-kfree00001'); assert.equal(k1.stravaId, '6901'); assert.deepEqual([k1.stravaNote.name, k1.stravaNote.desc], [true, true]);
  assert.equal((await rd(U, 'kraft', 'watch-knamed0001')).stravaId, '6902');
  assert.deepEqual((await readdir(join(U.dir, 'rides'))).filter(f => /^st69/.test(f)), [], 'the Strava copies are not stored as rides of their own');
  await M.runStravaAuto(); assert.equal(fake.puts.length - n0, 2, 'once');
  // a strength session whose Strava copy the host read before (seen) and older than the usual re-read: one pass reaches back to it, once
  const V = await linkUser('a'), s3 = nowS() - 5 * 86400;
  const k3 = WA.toRecord(WA.validate({ id: 'kseen00001', start: s3, duration: 2000, sets: [], free: true, areas: [] }), new Map(), []);
  await writeFile(join(V.dir, 'kraft', k3.id + '.json'), JSON.stringify(k3));
  await writeFile(join(V.dir, 'strava-auto.json'), JSON.stringify({ cursor: Date.now() - 3600e3, seen: ['6903'] }));
  offer(stAct(6903, s3 + 40, { name: 'Abendliches Krafttraining', sport_type: 'WeightTraining', type: 'WeightTraining', elapsed_time: 2010, moving_time: 2010, trainer: false }));
  const a0 = fake.afters.length; await M.runStravaAuto();
  assert.ok(fake.afters.slice(a0).some(x => x <= s3 - 600), 'the one page reaches back to the session'); 
  assert.equal((await rd(V, 'kraft', 'watch-kseen00001')).stravaId, '6903'); assert.equal(fake.puts.at(-1).body.name, 'RIDEFRAME · Strength');
  assert.deepEqual((await readdir(join(V.dir, 'rides'))).filter(f => /^st/.test(f)), []);
  await M.runStravaAuto(); assert.ok(fake.afters.at(-1) > nowS() - 4 * 86400, 'once: then the usual window');
});

test('27.12. rides named with the ERG target: renamed once more (7 days, 3 per pass), our description replaced; what the rider wrote stays', async () => {
  const U = await linkUser('a'), tg = Array(30).fill(245), T = 'RIDEFRAME · ERG 245 W', N2 = 'RIDEFRAME · Indoor ride · 128 W';
  const D = 'ERG 245 W\nAt 245 W: 5:00 · avg 145 W · 125 bpm\nRide 5:00 · avg 128 W · NP 144 W · 121 bpm\n\nRidden on the trainer with the RIDEFRAME watch app.', D2 = 'Ride 5:00 · avg 128 W · NP 144 W · 121 bpm\n\nRidden on the trainer with the RIDEFRAME watch app.';
  const put = async (sid, daysAgo, name, description, o = {}) => { const id = 'watch-e' + sid, start = Date.now() - daysAgo * 864e5; fake.one[sid] = { id: sid, name, description };
    await writeFile(join(U.dir, 'rides', id + '.json'), JSON.stringify({ id, routeId: 'ext', sportType: 'VirtualRide', sport: 'ride', start, date: start, duration: 300, elapsed: 300, source: 'watch', workout: T, outdoor: false, avgPower: 128, np: 144, avgHr: 121,
      samples: tg.map((t, i) => [i * 10 + 5, 0, 145, 0, 90, 125]), ergTarget: tg, stravaId: String(sid), stravaNote: { at: start, name: true, desc: true }, ...o })); };
  await put(7001, 1, T, D); await put(7002, 2, 'Sunday with Tom', D); await put(7003, 3, T, D + '\nLegs were empty'); await put(7004, 4, 'My ride', 'mine'); await put(7005, 5, T, ''); await put(7006, 8, T, D);
  await put(7007, 1.5, T, D, { stravaNote: { at: 1, v: 2, name: true, desc: true } });
  fake.acts = []; const n0 = fake.puts.length, g0 = fake.gets; await M.runStravaAuto(); assert.equal(fake.gets - g0, 3, 'NOTE_MAX per pass');
  for (let i = 0; i < 4; i++) await M.runStravaAuto();
  assert.equal(fake.gets - g0, 5, 'each once'); const by = Object.fromEntries(fake.puts.slice(n0).map(p => [p.id, p.body]));
  assert.deepEqual(by, { 7001: { name: N2, description: D2 }, 7002: { description: D2 }, 7003: { name: N2 }, 7005: { name: N2 } }, 'typed names and texts, and an emptied description, stay');
  const w = async n => (await rd(U, 'rides', 'watch-e' + n)); assert.equal((await w(7001)).workout, N2); assert.equal((await w(7001)).stravaNote.v, 2); assert.equal((await w(7002)).workout, 'Sunday with Tom'); assert.equal((await w(7004)).workout, 'My ride');
});
