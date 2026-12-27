// Whose Strava is it (tools/strava-owner.mjs, js/stravaup.js), 27.12.: signed in with another account in the same browser, a ride must not
// reach the first one's Strava. serve.mjs with a temp data folder and a fake Strava; the real browser module runs here with a small
// localStorage and window.open that logs in at the fake Strava. Usage: node --test tools/strava-owner-test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm, mkdir, readdir, utimes } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const free = () => new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const nowS = () => Math.floor(Date.now() / 1000), SCOPE = 'read,activity:write,activity:read_all';
const fake = { login: 'freddy', uploads: [], acts: {} }; // login = who is logged in at strava.com in this browser
let F, srv, base, DATA, DATA2, U, log = '', store = new Map(), alerts = [];
const realFetch = globalThis.fetch;

async function serve(dir) {
  const port = await free(); base = `http://127.0.0.1:${port}`; log = '';
  srv = spawn(process.execPath, ['serve.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: dir, RIDEFRAME_INVITE: '', STRAVA_BASE: `http://127.0.0.1:${F.address().port}`, RIDEFRAME_STRAVA_AUTO: '1', RIDEFRAME_STRAVA_AUTO_MS: '1000' } });
  srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  for (let i = 0; i < 80; i++) { try { await realFetch(base + '/api/account/ping'); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
}
const stop = () => new Promise(r => { srv.once('exit', r); srv.kill(); });
const call = async (method, p, { token, key, body } = {}) => { const r = await realFetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { 'X-RF-Token': token } : {}), ...(key ? { 'X-Strava-Key': key } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json().catch(() => null) }; };
const register = async name => (await call('POST', '/api/account/register', { body: { name, email: name.toLowerCase() + '@example.test', password: 'secret123' } })).j.token;
const tokens = async (d = DATA) => JSON.parse(await readFile(join(d, 'strava_tokens.json'), 'utf8'));
const idOf = async (name, d = DATA) => JSON.parse(await readFile(join(d, 'accounts.json'), 'utf8')).users[name.toLowerCase()].id;
const conf = d => writeFile(join(d, 'strava.json'), JSON.stringify({ client_id: 'test-client', client_secret: 'test-only-not-a-secret' }));
const act = (id, hAgo) => ({ id, name: 'Act ' + id, sport_type: 'Run', type: 'Run', start_date: new Date((nowS() - hAgo * 3600) * 1000).toISOString(), elapsed_time: 3000, moving_time: 2900, distance: 8000, total_elevation_gain: 40 });

before(async () => {
  F = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); let b = ''; for await (const c of req) b += c.toString('latin1'); const who = String(req.headers.authorization || '').slice(7);
    const json = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (u.pathname === '/oauth/token') { const a = JSON.parse(b).code; return json(200, { access_token: a, refresh_token: 'r-' + a, expires_at: nowS() + 9999, athlete: { id: 'ath-' + a, firstname: a } }); }
    if (u.pathname === '/api/v3/uploads') { fake.uploads.push(who); return json(200, { id: 55 }); }
    if (u.pathname === '/api/v3/uploads/55') return json(200, { id: 55, activity_id: 4711 });
    if (u.pathname === '/api/v3/athlete/activities') return json(200, fake.acts[who] || []);
    json(200, {});
  }).listen(0, '127.0.0.1');
  await new Promise(r => F.once('listening', r));
  DATA = await mkdtemp(join(tmpdir(), 'rf-strava-owner-')); DATA2 = await mkdtemp(join(tmpdir(), 'rf-strava-owner2-')); await conf(DATA); await conf(DATA2);
  await serve(DATA);
  Object.assign(globalThis, {
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    alert: t => alerts.push(t), fetch: (u, o) => realFetch(String(u).startsWith('/') ? base + u : u, o),
    window: { open: url => { const w = { closed: false }; (async () => { // the popup: strava.com says who is logged in there
      const st = new URL((await realFetch(base + url, { redirect: 'manual' })).headers.get('location')).searchParams.get('state');
      w.html = await (await realFetch(`${base}/api/strava/callback?state=${st}&code=${fake.login}&scope=${SCOPE}`)).text(); w.closed = true; })(); globalThis.popup = w; return w; } },
  });
  U = await import('../js/stravaup.js');
});
after(async () => { srv?.kill(); F?.close(); for (const d of [DATA, DATA2]) if (d) await rm(d, { recursive: true, force: true }); });

const signIn = (name, token) => localStorage.setItem('rf_account', JSON.stringify({ name, token })), signOut = () => localStorage.removeItem('rf_account');
const ride = { id: 'r1', date: Date.now(), duration: 600, distance: 5000, gain: 10, avgPower: 160, samples: [[0, 0, 160, 30, 90, 120], [1, 8, 160, 30, 90, 120]] };
let A, B;

test('A connects: the connection is the account\'s, on every device, and the browser keeps no key', async () => {
  A = await register('Freddy'); B = await register('Dirk'); signIn('Freddy', A); fake.login = 'freddy';
  assert.equal((await U.stravaStatus()).connected, false);
  assert.equal(await U.stravaConnect(), true); const st = await U.stravaStatus(); assert.equal(st.connected, true); assert.equal(st.canImport, true); assert.equal(st.athlete.name, 'freddy');
  assert.equal(store.has('rf_strava_key'), false); assert.doesNotMatch(popup.html, /rf_strava_key/);
  assert.equal((await call('GET', '/api/strava/status', { token: A })).j.connected, true, 'another device: only the login');
  assert.match(await U.stravaUpload(ride, 'Ride', null), /activities\/4711$/); assert.deepEqual(fake.uploads, ['freddy']);
});

test('B signs in on the same browser: not connected, the upload is refused, nothing is attached again', async () => {
  signIn('Dirk', B); fake.uploads = [];
  assert.equal((await U.stravaStatus()).connected, false);
  await assert.rejects(U.stravaUpload(ride, 'Ride', null), /Connect Strava/);
  const key = Object.keys(await tokens())[0]; // a page from before 27.12. still sends the first one's key with the new login
  for (const [m, p] of [['GET', 'status'], ['GET', 'activities'], ['POST', 'upload'], ['POST', 'activity'], ['GET', 'routes']]) {
    const r = await call(m, '/api/strava/' + p, { token: B, key, body: m === 'POST' ? { tcx: 'x' } : undefined });
    if (p === 'status') assert.equal(r.j.connected, false); else { assert.equal(r.status, 401, p); assert.equal(r.j.connect, true); }
  }
  assert.deepEqual(fake.uploads, []); assert.equal(Object.values(await tokens())[0].acc, await idOf('Freddy'));
  assert.equal(existsSync(join(DATA, 'users', await idOf('Dirk'), 'strava-link.json')), false);
});

test('B taps Connect while strava.com is still logged in as A: refused with a reason; A keeps it', async () => {
  alerts = []; assert.equal(await U.stravaConnect(), false); assert.match(alerts[0], /another RIDEFRAME account/);
  assert.equal((await U.stravaStatus()).connected, false); assert.equal(Object.keys(await tokens()).length, 1, 'the refused connection is not kept');
});

test('A signs back in: connected again. B connects an own Strava: both have theirs, the background import keeps them apart', async () => {
  signIn('Freddy', A); assert.equal((await U.stravaStatus()).athlete.name, 'freddy');
  signIn('Dirk', B); fake.login = 'dirk'; assert.equal(await U.stravaConnect(), true); assert.equal((await U.stravaStatus()).athlete.name, 'dirk');
  fake.acts = { freddy: [act(101, 5)], dirk: [act(202, 5)] };
  const rides = async n => (await readdir(join(DATA, 'users', await idOf(n), 'rides')).catch(() => [])).sort();
  for (let i = 0; i < 40 && !((await rides('Freddy')).length && (await rides('Dirk')).length); i++) await new Promise(r => setTimeout(r, 150));
  assert.deepEqual(await rides('Freddy'), ['st101.json']); assert.deepEqual(await rides('Dirk'), ['st202.json']);
});

test('signed out: an own slot, never an account\'s connection; signing in does not take it along', async () => {
  signOut(); assert.equal((await U.stravaStatus()).connected, false, 'A and B are connected, this browser is not');
  for (const k of Object.keys(await tokens())) assert.equal((await call('GET', '/api/strava/status', { key: k })).j.connected, false, 'an account\'s key does nothing without its login');
  fake.login = 'guest'; assert.equal(await U.stravaConnect(), true); assert.ok(store.get('rf_strava_key')); assert.equal((await U.stravaStatus()).athlete.name, 'guest');
  const C = await register('Clara'); signIn('Clara', C); assert.equal((await U.stravaStatus()).connected, false);
  signOut(); assert.equal((await U.stravaStatus()).athlete.name, 'guest');
  await U.stravaDisconnect(); assert.equal((await U.stravaStatus()).connected, false); assert.equal(store.has('rf_strava_key'), false);
});

test('somebody else signs in while the Strava login is open: nobody gets it', async () => {
  signIn('Freddy', A); fake.login = 'late'; const p = U.stravaConnect(); signIn('Clara', (await call('POST', '/api/account/login', { body: { name: 'Clara', password: 'secret123' } })).j.token);
  assert.equal(await p, false); assert.equal((await U.stravaStatus()).connected, false);
});

test('Disconnect and deleting the account free the Strava for another account', async () => {
  signIn('Dirk', B); await U.stravaDisconnect(); assert.equal((await U.stravaStatus()).connected, false);
  const E = await register('Emma'); signIn('Emma', E); fake.login = 'dirk'; assert.equal(await U.stravaConnect(), true);
  assert.equal((await call('POST', '/api/account/delete', { token: E, body: { password: 'secret123' } })).status, 200);
  assert.ok(!Object.values(await tokens()).some(t => t.athlete.id === 'ath-dirk'));
});

test('the switch at the end of a ride: remembered per account, the first time what "upload automatically" said', () => {
  signIn('Freddy', A); assert.equal(U.choiceOf({}), false); assert.equal(U.choiceOf({ autoStrava: true }), true);
  assert.equal(U.choiceOf({ autoStrava: true, stravaUp: { who: 'freddy', on: false } }), false);
  assert.equal(U.choiceOf({ stravaUp: { who: 'dirk', on: true } }), false, 'another account\'s choice does not count');
});

test('repair at the server start: a double attachment stays with the account that had it first; unclear ones go to nobody; one log line each', async () => {
  signOut(); await stop(); await serve(DATA2);
  const names = ['Owner', 'Dad', 'Solo', 'Left', 'Right'], tk = {}, id = {}; for (const n of names) { tk[n] = await register(n); id[n] = await idOf(n, DATA2); }
  await stop();
  const k = c => c.repeat(48), t = (a, o) => ({ access_token: a, refresh_token: 'r', expires_at: nowS() + 9999, athlete: { id: 'ath-' + a, name: a }, at: 1, scope: SCOPE, ...o });
  // Owner: phone and Mac connected (two keys, one athlete); Dad signed in on that Mac. The link files know only the last use: Owner's is the newer one
  await writeFile(join(DATA2, 'strava_tokens.json'), JSON.stringify({ [k('1')]: t('own'), [k('2')]: t('own'), [k('3')]: t('solo'), [k('4')]: t('twin'), [k('5')]: t('lost') }));
  const put = async (n, key, at, seen, daysAgo) => { const d = join(DATA2, 'users', id[n]); await mkdir(join(d, 'rides'), { recursive: true }); await writeFile(join(d, 'strava-link.json'), JSON.stringify({ key, at }));
    if (seen) await writeFile(join(d, 'strava-auto.json'), JSON.stringify({ cursor: 1, seen }));
    for (const s of seen || []) { const f = join(d, 'rides', `st${s}.json`); await writeFile(f, JSON.stringify({ id: 'st' + s, source: 'strava', stravaId: s, start: 1, date: 1 })); await utimes(f, nowS() - daysAgo * 86400, nowS() - daysAgo * 86400); } };
  await put('Owner', k('1'), Date.now(), ['11', '12'], 20); await put('Dad', k('2'), Date.now() - 7200e3, ['12', '13'], 0.1);
  await put('Solo', k('3'), 5); await put('Left', k('4'), 5); await put('Right', k('4'), 9);
  await serve(DATA2); const st = async n => (await call('GET', '/api/strava/status', { token: tk[n], key: k('2') })).j.connected;
  assert.deepEqual(await Promise.all(names.map(st)), [true, false, true, false, false]);
  const T = await tokens(DATA2); assert.equal(T[k('1')].acc, id.Owner); assert.equal(T[k('2')].acc, id.Owner, 'the Mac\'s key too'); assert.equal(T[k('4')].acc, undefined); assert.equal(T[k('5')].acc, undefined);
  assert.equal((await call('GET', '/api/strava/status', { token: tk.Left, key: k('5') })).j.connected, false, 'an old key of unknown origin is nobody\'s');
  assert.equal((await call('GET', '/api/strava/status', { key: k('5') })).j.connected, true, '... but still works signed out');
  const dad = join(DATA2, 'users', id.Dad); assert.deepEqual((await readdir(join(dad, 'rides'))).sort(), ['st12.json', 'st13.json'], 'no activity is deleted');
  assert.deepEqual(JSON.parse(await readFile(join(dad, 'strava-auto.detached.json'), 'utf8')).seen, ['12', '13']); assert.ok(!existsSync(join(dad, 'strava-link.json')));
  const lines = log.split('\n').filter(l => /attached to/.test(l)); assert.equal(lines.length, 2, log); assert.ok(lines.some(l => l.includes(`first (${id.Owner}), taken off ${id.Dad}`)));
  for (const c of '12345') assert.ok(!log.includes(k(c)), 'no key in the log'); assert.doesNotMatch(log, /own\b.*token|Bearer/);
  await stop(); await serve(DATA2); assert.deepEqual(await Promise.all(names.map(st)), [true, false, true, false, false], 'the next start changes nothing'); assert.doesNotMatch(log, /attached to/);
});
