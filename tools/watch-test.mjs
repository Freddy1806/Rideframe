// Garmin watch API (tools/watch-api.mjs) against a real serve.mjs on a free port with a temp data folder:
// pairing (expiry, single use, wrong codes, limits), auth, setup size, session validation / idempotency / records, summary, revoke,
// the watch config (phone auth, defaults, strict validation and limits, compact form for the watch, workouts / top 20 in the setup).
// Usage: node --test tools/watch-test.mjs   (no real data is touched)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';

const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
let srv, base, DATA, ipN = 0;
const ip = () => `10.9.${ipN >> 8}.${ipN++ & 255}`;
const call = async (method, p, { body, token, bearer, raw, xip } = {}) => {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': xip || ip(), ...(token ? { 'X-RF-Token': token } : {}), ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch {}
  return { status: r.status, j, size: Buffer.byteLength(text) };
};
const register = async name => { const r = await call('POST', '/api/account/register', { body: { name, email: name.replace(/\W/g, '') + '@example.org', password: 'secret-pw-1', password2: 'secret-pw-1' } }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j.token; };
const pairWith = async (token, label = 'Forerunner 265') => { const c = await call('POST', '/api/watch/code', { token }); assert.equal(c.status, 200); const p = await call('POST', '/api/watch/pair', { body: { code: c.j.code, label } }); assert.equal(p.status, 200, JSON.stringify(p.j)); return p.j.token; };
const nowS = () => Math.floor(Date.now() / 1000);
let A, B; // phone tokens of two accounts

before(async () => {
  DATA = await mkdtemp(join(tmpdir(), 'rf-watch-test-'));
  const port = await free(); base = `http://127.0.0.1:${port}`;
  srv = spawn(process.execPath, ['serve.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/account/ping'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  A = await register('Watch Tester'); B = await register('Other Lifter');
});
after(async () => { srv?.kill(); if (DATA) await rm(DATA, { recursive: true, force: true }); });

test('a pairing code needs a signed-in phone, has 6 digits and lives 10 minutes', async () => {
  assert.equal((await call('POST', '/api/watch/code')).status, 401);
  assert.equal((await call('POST', '/api/watch/code', { token: 'nope' })).status, 401);
  const c = await call('POST', '/api/watch/code', { token: A }); assert.equal(c.status, 200); assert.match(c.j.code, /^\d{6}$/); assert.equal(c.j.ttl, 600);
  assert.ok(Math.abs(c.j.exp - Date.now() - 600e3) < 5e3);
  const W = JSON.parse(await readFile(join(DATA, 'watches.json'), 'utf8')); assert.ok(!JSON.stringify(W).includes(c.j.code), 'only a hash of the code is stored');
});
test('pair: wrong code, right code, single use, a new code replaces the old one', async () => {
  const c1 = await call('POST', '/api/watch/code', { token: A }), c2 = await call('POST', '/api/watch/code', { token: A });
  assert.equal((await call('POST', '/api/watch/pair', { body: { code: c1.j.code } })).status, 401, 'the first code died with the second');
  const wrong = String((+c2.j.code + 1) % 1e6).padStart(6, '0');
  assert.equal((await call('POST', '/api/watch/pair', { body: { code: wrong } })).status, 401);
  assert.equal((await call('POST', '/api/watch/pair', { body: { code: '12a' } })).status, 400);
  const p = await call('POST', '/api/watch/pair', { body: { code: c2.j.code, label: 'Forerunner 265 <b>' } }); assert.equal(p.status, 200);
  assert.match(p.j.token, /^rfw_[A-Za-z0-9_-]{43}$/); assert.equal(p.j.name, 'Watch Tester'); assert.equal(p.j.label, 'Forerunner 265 b');
  assert.equal((await call('POST', '/api/watch/pair', { body: { code: c2.j.code } })).status, 401, 'single use');
  const W = await readFile(join(DATA, 'watches.json'), 'utf8'); assert.ok(!W.includes(p.j.token), 'only a hash of the token is stored');
  assert.equal((await call('GET', '/api/watch/me', { bearer: p.j.token })).j.name, 'Watch Tester');
});
test('pair: an expired code is refused', async () => {
  const c = await call('POST', '/api/watch/code', { token: B }), f = join(DATA, 'watches.json'), W = JSON.parse(await readFile(f, 'utf8'));
  for (const k in W.codes) W.codes[k].exp = Date.now() - 1; await writeFile(f, JSON.stringify(W));
  assert.equal((await call('POST', '/api/watch/pair', { body: { code: c.j.code } })).status, 401);
});
test('watch calls need a valid bearer token', async () => {
  for (const p of ['/api/watch/strength/setup', '/api/watch/summary']) {
    assert.equal((await call('GET', p)).status, 401);
    assert.equal((await call('GET', p, { bearer: 'rfw_' + 'x'.repeat(43) })).status, 401);
    assert.equal((await call('GET', p, { token: A })).status, 401, 'a phone login is not a watch token');
  }
  assert.equal((await call('POST', '/api/watch/strength', { body: {} })).status, 401);
  assert.equal((await call('GET', '/api/watch/nothing')).status, 404);
});

test('setup: own exercises, most recent first, last sets and best, short names, under 8 KB', async () => {
  const t = await pairWith(A), day = 864e5, now = Date.now();
  const empty = await call('GET', '/api/watch/strength/setup', { bearer: t });
  assert.equal(empty.status, 200); assert.equal(empty.j.rest, 90); assert.equal(empty.j.unit, 'kg'); assert.equal(empty.j.ex[0].id, 'squat', 'nothing done: the catalogue'); assert.equal(empty.j.last, null);
  assert.equal(empty.j.ex.filter(e => e.t === 'time').map(e => e.id).join(), 'plank', 'timed exercises only as one of the top 20 (plank)');
  assert.equal(empty.j.top.length, 21); assert.ok(empty.j.top.every(id => empty.j.ex.some(e => e.id === id)), 'every top exercise is described in ex'); assert.deepEqual(empty.j.recent, []); assert.deepEqual(empty.j.workouts, []);
  const gx = id => empty.j.ex.find(e => e.id === id); // 1.14.3: "g" only for exercises outside the watch's table, and only a group the watch has
  assert.equal(gx('hipthrust').g, 'Legs'); assert.equal(gx('facepull').g, 'Shoulders'); assert.equal(gx('chin').g, 'Back');
  assert.equal(gx('burpee').g, undefined, 'Full body: none (Other on the watch)'); assert.equal(gx('bench').g, undefined, 'in the table: none'); assert.equal(gx('lateral').g, undefined);
  assert.equal(gx('lateral').n, 'Lateral raise'); assert.equal(gx('lateral').t, 'w');
  const own = [...Array(45)].map((_, i) => ({ k: 'my_' + i, n: 'Thai kick on the heavy bag variant ' + i, t: 'w', g: i === 3 ? 'Beine' : 'Custom' }));
  assert.equal((await call('PUT', '/api/account/settings', { token: A, body: { settings: { kraftRest: 120, kraftEx: own }, at: now } })).status, 200);
  const sess = (id, ago, ex) => call('PUT', '/api/account/kraft/' + id, { token: A, body: { id, name: 'Push day', start: now - ago * day, date: now - ago * day + 3600e3, dur: 3600, ex } });
  await sess('k1', 10, [{ k: 'bench', n: 'Bench press', t: 'w', sets: [{ kg: 80, r: 8, done: true }, { kg: 85, r: 5, done: true }] }, { k: 'pull', n: 'Pull-ups', t: 'bw', sets: [{ kg: '', r: 12, done: true }] }]);
  await sess('k2', 2, [{ k: 'bench', n: 'Bench press', t: 'w', sets: [{ kg: 60, r: 10, warm: true, done: true }, { kg: 82.5, r: 8, done: true }, { kg: 82.5, r: 7, done: true }] }, { k: 'my_3', n: own[3].n, t: 'w', sets: [{ kg: 20, r: 15, done: true }] }]);
  for (let i = 0; i < 30; i++) await sess('old' + i, 200 + i, [{ k: 'my_' + (10 + i), n: own[10 + i].n, t: 'w', sets: [{ kg: 100.25, r: 10, done: true }, { kg: 100.25, r: 10, done: true }, { kg: 100.25, r: 10, done: true }, { kg: 100.25, r: 10, done: true }, { kg: 100.25, r: 10, done: true }, { kg: 100.25, r: 10, done: true }, { kg: 100.25, r: 10, done: true }] }]);
  const r = await call('GET', '/api/watch/strength/setup', { bearer: t }), S = r.j;
  assert.equal(r.status, 200); assert.ok(r.size < 8192, `setup is ${r.size} bytes`); console.log(`  setup payload: ${r.size} bytes, ${S.ex.length} exercises`);
  assert.equal(S.rest, 120); assert.equal(S.ex.length, 40 + S.top.filter(id => !S.ex.slice(0, 40).some(e => e.id === id)).length); assert.ok(S.ex.every(e => e.n.length <= 18 && /^[\w-]+$/.test(e.id)));
  assert.deepEqual(S.ex.slice(0, 3).map(e => e.id), ['bench', 'my_3', 'pull'], 'used recently and often first');
  const bench = S.ex[0]; assert.deepEqual(bench.s, [[82.5, 8], [82.5, 7]], 'the last session, without the warm-up'); assert.equal(bench.b, 104.5, 'best e1RM: 82.5 x 8'); assert.equal(bench.n, 'Bench press');
  assert.equal(S.ex[2].t, 'bw'); assert.equal(S.ex[2].b, 12);
  assert.equal(S.ex[1].n, 'Thai kick on the.', 'long own names are cut to 18'); assert.equal(S.ex[1].g, 'Legs', '1.14.3: an own exercise\'s group (an old German one too)'); assert.equal(S.ex.find(e => e.id === 'my_10').g, undefined, 'Custom: none');
  assert.ok(S.ex.find(e => e.id === 'my_10').s.length <= 6);
  assert.equal(S.last.sets, 3); assert.equal(S.last.n, 'Push day'); assert.ok(Math.abs(S.last.at - (now - 2 * day) / 1000) < 2);
  assert.ok(S.ex.slice(0, 33).every(e => e.s), 'everything done comes first'); assert.deepEqual(S.recent.slice(0, 2), ['bench', 'my_3'], 'recent: newest first'); assert.ok(S.ex.slice(33, 40).every(e => e.id.startsWith('my_') && !e.s), 'then own exercises not done yet, before the catalogue');
});

test('session: validated, stored once as a strength record with records, shows in the account', async () => {
  const t = await pairWith(A), start = nowS() - 3000;
  const good = { id: 'abc123def', start, duration: 2700, sets: [{ ex: 'bench', kg: 85, reps: 8, t: 300 }, { ex: 'pull', kg: 0, reps: 13, t: 600 }, { ex: 'bench', kg: 80, reps: 8, t: 450 }, { ex: 'curl', kg: 12.5, reps: 10, t: 900 }], hr: { avg: 118, max: 162 }, kcal: 310 };
  const bad = [[{ ...good, id: 'x' }, /id/], [{ ...good, id: '../../etc' }, /id/], [{ ...good, start: start - 90 * 86400 }, /start/], [{ ...good, start: start + 86400 }, /start/], [{ ...good, duration: -5 }, /duration/],
    [{ ...good, sets: [] }, /sets/], [{ ...good, sets: Array(121).fill(good.sets[0]) }, /sets/], [{ ...good, sets: [{ ex: 'bench', kg: 80, reps: 0, t: 1 }] }, /reps/], [{ ...good, sets: [{ ex: 'bench', kg: 80, reps: 2.5, t: 1 }] }, /reps/],
    [{ ...good, sets: [{ ex: 'bench', kg: -1, reps: 5, t: 1 }] }, /kg/], [{ ...good, sets: [{ ex: '<x>', kg: 1, reps: 5, t: 1 }] }, /ex/], [{ ...good, sets: [{ ex: 'bench', kg: 1, reps: 5, t: 99999 }] }, /set\.t/]];
  for (const [b, re] of bad) { const r = await call('POST', '/api/watch/strength', { bearer: t, body: b }); assert.equal(r.status, 400, JSON.stringify(b).slice(0, 80)); assert.match(r.j.error, re); }
  assert.equal((await call('POST', '/api/watch/strength', { bearer: t, raw: '{nope' })).status, 400);
  assert.equal((await call('POST', '/api/watch/strength', { bearer: t, raw: JSON.stringify({ ...good, pad: 'x'.repeat(40e3) }) })).status, 413);
  const r = await call('POST', '/api/watch/strength', { bearer: t, body: good }); assert.equal(r.status, 200); assert.equal(r.j.id, 'watch-abc123def'); assert.equal(r.j.prs, 2);
  const again = await call('POST', '/api/watch/strength', { bearer: t, body: { ...good, sets: [good.sets[0]] } }); assert.equal(again.status, 200); assert.equal(again.j.dup, true, 'idempotent by id');
  const ids = (await call('GET', '/api/account/kraft', { token: A })).j.ids; assert.equal(ids.filter(x => x === 'watch-abc123def').length, 1);
  const w = (await call('GET', '/api/account/kraft/watch-abc123def', { token: A })).j;
  assert.equal(w.source, 'watch'); assert.equal(w.start, start * 1000); assert.equal(w.dur, 2700); assert.equal(w.date, start * 1000 + 2700e3); assert.match(w.name, /workout$/);
  assert.deepEqual([w.avgHr, w.maxHr, w.kcal, w.prs], [118, 162, 310, 2]);
  assert.deepEqual(w.ex.map(x => [x.k, x.n, x.t, x.sets.length]), [['bench', 'Bench press', 'w', 2], ['pull', 'Pull-ups', 'bw', 1], ['curl', 'Biceps curls', 'w', 1]], 'one block per exercise, in the order done');
  assert.deepEqual(w.ex[0].sets, [{ kg: 85, r: 8, s: '', done: true, pr: true }, { kg: 80, r: 8, s: '', done: true }], '85 x 8 (e1RM 107.7) beats the best 104.5, 80 x 8 (101.3) does not');
  assert.deepEqual(w.ex[1].sets, [{ kg: '', r: 13, s: '', done: true, pr: true }]); assert.ok(!w.ex[2].sets[0].pr, 'first time is no record');
  const other = await call('GET', '/api/account/kraft', { token: B }); assert.deepEqual(other.j.ids, [], 'nothing lands in another account');
});

test('1.14.0 free session: free: true allows no sets and carries the areas; without it the old shape holds', async () => {
  const t = await pairWith(A), start = nowS() - 2000;
  const good = { id: 'free00001', start, duration: 1200, sets: [], free: true, areas: ['legs', 'push', 'core'], hr: { avg: 121, max: 158 } };
  const bad = [[{ ...good, free: undefined }, /sets: 1/], [{ ...good, free: 'yes' }, /sets: 1/], [{ ...good, areas: ['arms'] }, /areas/], [{ ...good, areas: 'legs' }, /areas/],
    [{ ...good, areas: Array(7).fill('legs') }, /areas/], [{ ...good, duration: 30 }, /duration/], [{ ...good, sets: Array(121).fill({ ex: 'bench', kg: 1, reps: 1, t: 1 }) }, /sets: 0/]];
  for (const [b, re] of bad) { const r = await call('POST', '/api/watch/strength', { bearer: t, body: b }); assert.equal(r.status, 400, JSON.stringify(b).slice(0, 80)); assert.match(r.j.error, re); }
  const r = await call('POST', '/api/watch/strength', { bearer: t, body: good }); assert.equal(r.status, 200); assert.equal(r.j.prs, 0);
  const w = (await call('GET', '/api/account/kraft/watch-free00001', { token: A })).j;
  assert.deepEqual([w.free, w.areas, w.dur, w.avgHr, w.maxHr, w.ex], [true, ['push', 'legs', 'core'], 1200, 121, 158, []], 'the areas in a fixed order');
  const n = await call('POST', '/api/watch/strength', { bearer: t, body: { ...good, id: 'free00002', areas: undefined } }); assert.equal(n.status, 200, 'no areas: skipped');
  assert.equal((await call('GET', '/api/account/kraft/watch-free00002', { token: A })).j.areas, undefined);
  const s = await call('POST', '/api/watch/strength', { bearer: t, body: { id: 'notfree01', start, duration: 300, sets: [{ ex: 'bench', kg: 50, reps: 5, t: 10 }], areas: ['legs'] } });
  assert.equal(s.status, 200); const x = (await call('GET', '/api/account/kraft/watch-notfree01', { token: A })).j; assert.equal(x.areas, undefined); assert.equal(x.free, undefined);
  for (const id of ['watch-free00001', 'watch-free00002', 'watch-notfree01']) assert.equal((await call('DELETE', '/api/account/kraft/' + id, { token: A })).status, 200, 'removed again: ' + id);
});

test('setup after a watch session: last time is the newest session, also one from earlier the same day', async () => {
  const t = await pairWith(A), ex = async id => (await call('GET', '/api/watch/strength/setup', { bearer: t })).j.ex.find(e => e.id === id);
  assert.deepEqual((await ex('bench')).s, [[85, 8], [80, 8]], 'the watch session above (an hour ago) beats the phone one from 2 days ago, sets in the order done');
  const r = await call('POST', '/api/watch/strength', { bearer: t, body: { id: 'sameday01', start: nowS() - 600, duration: 300, sets: [{ ex: 'bench', kg: 87.5, reps: 5, t: 30 }, { ex: 'bench', kg: 87.5, reps: 4, t: 200 }] } });
  assert.equal(r.status, 200);
  assert.deepEqual((await ex('bench')).s, [[87.5, 5], [87.5, 4]], 'a second session today: the newer one');
  await call('POST', '/api/watch/strength', { bearer: t, body: { id: 'sameday00', start: nowS() - 5000, duration: 300, sets: [{ ex: 'bench', kg: 50, reps: 20, t: 30 }] } });
  assert.deepEqual((await ex('bench')).s, [[87.5, 5], [87.5, 4]], 'an older one uploaded late does not take over');
  const S = (await call('GET', '/api/watch/strength/setup', { bearer: t })).j; assert.equal(S.recent[0], 'bench'); assert.ok(Math.abs(S.last.at - (nowS() - 600)) < 3, 'last: the newest session');
});

test('standard one-arm workouts: every exercise the watch sends comes back in the setup with name, type and last time', async () => {
  const { STD_W } = await import('../js/watchflow.js');
  const t = await pairWith(A), its = STD_W.filter(w => /^std-oap/.test(w.id)).flatMap(w => w.it);
  const r = await call('POST', '/api/watch/strength', { bearer: t, body: { id: 'onearm001', start: nowS() - 60, duration: 50, sets: its.map((it, i) => ({ ex: it[0], kg: 0, reps: it[2], t: i + 1 })) } });
  assert.equal(r.status, 200);
  const S = (await call('GET', '/api/watch/strength/setup', { bearer: t })).j;
  for (const it of its) { const e = S.ex.find(x => x.id === it[0]); assert.ok(e, `${it[0]} is in the setup`); assert.equal(e.t, it[6], `${it[0]} type`); assert.notEqual(e.n, it[0]); assert.ok(e.n.length <= 18, e.n);
    assert.deepEqual(e.s, [[0, it[2]]], `${it[0]} last time`); }
  assert.ok(JSON.stringify(S).length < 8000, 'the setup stays small');
});
test('1.14.4 the one-arm workouts\' new exercises keep name, type and the added kg; the retired ones (an older watch) keep theirs', async () => {
  const { STD_OLD } = await import('../js/watchflow.js'), { catalog, toRecord } = await import('./watch-api.mjs');
  const info = new Map((await catalog()).map(e => [e.k, e]));
  const r = toRecord({ start: 1, sets: [{ ex: 'wpull', kg: 7.5, reps: 5, t: 1 }, { ex: 'oap_negr_r', kg: 0, reps: 4, t: 2 }, { ex: 'oap_hold_l', kg: 0, reps: 11, t: 3 }] }, info, []);
  assert.deepEqual(r.ex.map(x => [x.k, x.n, x.t]), [['wpull', 'Weighted pull-ups', 'w'], ['oap_negr_r', 'OA neg reps right', 'bw'], ['oap_hold_l', 'One-arm lock-off hold (left)', 'time']]);
  assert.deepEqual([r.ex[0].sets[0].kg, r.ex[0].sets[0].r, r.ex[2].sets[0].s], [7.5, 5, 11]);
  for (const [k, n, t] of STD_OLD) { const x = toRecord({ start: 1, sets: [{ ex: k, kg: 0, reps: 6, t: 1 }] }, info, []).ex[0]; assert.equal(x.t, t, k); assert.notEqual(x.n, k, k + ': named'); }
  const tk = await pairWith(A);
  assert.equal((await call('POST', '/api/watch/strength', { bearer: tk, body: { id: 'onearm002', start: nowS() - 30, duration: 20, sets: [{ ex: 'wpush', kg: 10, reps: 8, t: 1 }] } })).status, 200);
  const e = (await call('GET', '/api/watch/strength/setup', { bearer: tk })).j.ex.find(x => x.id === 'wpush'); assert.deepEqual([e.n, e.t, e.ls], ['Weighted push-ups', 'w', [10, 8]]);
});

test('summary: week points, change, sessions, streak', async () => {
  const t = await pairWith(A), r = await call('GET', '/api/watch/summary', { bearer: t });
  assert.equal(r.status, 200); assert.equal(typeof r.j.pts, 'number'); assert.ok(r.j.pts >= 30, 'the 45 min watch session counts (45 points per hour)'); assert.equal(r.j.delta, r.j.pts - r.j.prev);
  assert.ok(r.j.strength >= 1); assert.equal(typeof r.j.streak, 'number');
});

test('list and revoke watches; a revoked or deleted account token stops working', async () => {
  const t1 = await pairWith(B, 'fenix 7X Pro'), t2 = await pairWith(B, 'Forerunner 265');
  const l = await call('GET', '/api/watch/devices', { token: B }); assert.deepEqual(l.j.watches.map(w => w.label).sort(), ['Forerunner 265', 'fenix 7X Pro']);
  assert.ok(l.j.watches.every(w => /^[0-9a-f]{12}$/.test(w.id) && w.created > 0 && !('key' in w) && !('uid' in w)));
  assert.equal((await call('GET', '/api/watch/devices')).status, 401);
  const fx = l.j.watches.find(w => w.label === 'fenix 7X Pro');
  assert.equal((await call('DELETE', '/api/watch/devices/' + fx.id, { token: A })).status, 404, 'not your watch');
  assert.equal((await call('DELETE', '/api/watch/devices/' + fx.id, { token: B })).status, 200);
  assert.equal((await call('GET', '/api/watch/strength/setup', { bearer: t1 })).status, 401);
  assert.equal((await call('GET', '/api/watch/strength/setup', { bearer: t2 })).status, 200);
  assert.equal((await call('POST', '/api/account/delete', { token: B, body: { password: 'secret-pw-1' } })).status, 200);
  const B2 = await register('Other Lifter'); // same name again: must not inherit the old watch
  assert.equal((await call('GET', '/api/watch/strength/setup', { bearer: t2 })).status, 401);
  assert.deepEqual((await call('GET', '/api/watch/devices', { token: B2 })).j.watches, []);
});

/* ---- watch config (18.11.): phone edits, server checks and keeps it per account, the watch gets the compact form ---- */
// CFG: an older phone's (v 1, pages with fields, the route page switch); CFG2 (1.12.2): screens { lay, f } per activity, the map a screen
const CFG = () => ({ v: 1, sports: { run: { pages: [{ fields: ['pace', 'hr'] }, { fields: ['lapTime'] }], map: false, segWarn: true, autoLap: true, autoPause: true, vibrate: false },
  ride: { pages: [{ fields: ['power3s', 'speed', 'hr', 'np'] }], map: true, segWarn: false, autoLap: false, autoPause: true, vibrate: true }, other: { pages: [{ fields: ['hr', 'time', 'clock', 'kcal'] }] } },
  more: ['Basketball', 'Yoga'], workouts: [{ id: 'w1', name: 'Push day', items: [{ ex: 'bench', sets: 3, reps: 8, kg: 80, rest: 120 }, { ex: 'plank', sets: 2, reps: 60, kg: 0, rest: 60 }, { ex: 'my_9', sets: 3, reps: 12, kg: 22.5, rest: 90 }] }] });
const S = (...l) => l.map(f => ({ lay: f.length, f }));
const CFG2 = () => ({ v: 2, sports: { run: { scr: S(['pace', 'hr'], ['lapTime']), segWarn: true, autoPause: true, vibrate: false },
  ride: { scr: S(['power3s', 'speed', 'hr', 'np'], ['time', 'power3s', 'speed', 'hr', 'dist', 'cadence'], ['map']), rect: S(['power3s', 'speed', 'hr', 'np', 'time', 'dist', 'cadence', 'climb']), segWarn: false, autoPause: true, vibrate: true },
  swim: { scr: S(['lengths', 'pace100']), vibrate: true, pool: 50 }, other: { scr: S(['hr', 'time', 'clock', 'kcal'], ['speed', 'climb']), vibrate: true } },
  more: CFG().more, workouts: CFG().workouts });
test('config: phone needs a login, defaults until saved, saved per account with mode 600; an older phone\'s v 1 is taken as v 2', async () => {
  const C = await register('Config Carla'), O = await register('Config Other');
  assert.equal((await call('GET', '/api/watch/config')).status, 401); assert.equal((await call('PUT', '/api/watch/config', { body: CFG2() })).status, 401);
  assert.equal((await call('GET', '/api/watch/config', { token: 'nope' })).status, 401);
  const d = await call('GET', '/api/watch/config', { token: C }); assert.equal(d.status, 200); assert.equal(d.j.stored, false); assert.equal(d.j.config.v, 2);
  assert.deepEqual(d.j.config.sports.run.scr.map(p => p.f), [['pace', 'dist', 'time', 'hr'], ['lapPace', 'lapDist', 'avgPace', 'hrZone'], ['map']]);
  assert.deepEqual(d.j.config.sports.ride.scr.map(p => p.f), [['time', 'power3s', 'speed', 'hr', 'dist'], ['lapPower', 'hrBar', 'lapTime', 'cadence'], ['grade', 'elev', 'climb', 'dist'], ['clock', 'fuel', 'kcal', 'batt', 'pmBatt'], ['lapNo', 'lapPower', 'lapTime', 'lapHrMax', 'lapHr'], ['map']], '1.12.: the outdoor ride\'s five pages, 1.12.2 the map screen');
  assert.ok(d.j.config.sports.ride.scr.every(p => p.lay === p.f.length)); assert.equal(d.j.config.sports.ride.rect, undefined, 'no Edge screens: the watch\'s');
  assert.deepEqual(d.j.config.sports.other.scr[0].f, ['hr', 'time', 'clock', 'kcal']); assert.deepEqual(d.j.config.sports.swim.scr.map(p => p.f), [['time', 'swDist', 'pace100', 'lengths'], ['restT', 'hr', 'strokeRate', 'clock']]); assert.deepEqual(d.j.config.workouts, []);
  const p = await call('PUT', '/api/watch/config', { token: C, body: CFG2() }); assert.equal(p.status, 200, JSON.stringify(p.j)); assert.ok(p.j.at > 0);
  const g = await call('GET', '/api/watch/config', { token: C }); assert.equal(g.j.stored, true); assert.deepEqual(g.j.config, CFG2()); assert.equal(g.j.at, p.j.at);
  assert.equal((await call('GET', '/api/watch/config', { token: O })).j.stored, false, 'another account keeps its own');
  const dir = join(DATA, 'users'), files = []; for (const u of await readdir(dir)) if ((await readdir(join(dir, u))).includes('watch.json')) files.push(join(dir, u, 'watch.json'));
  assert.equal(files.length, 1); const { stat } = await import('node:fs/promises'); assert.equal((await stat(files[0])).mode & 0o777, 0o600);
  // an older phone (cached app) still saves its v 1: stored as v 2, the route page switch as the map screen
  const o = await call('PUT', '/api/watch/config', { token: O, body: CFG() }); assert.equal(o.status, 200, JSON.stringify(o.j)); assert.equal(o.j.config.v, 2);
  assert.deepEqual(o.j.config.sports.run.scr, S(['pace', 'hr'], ['lapTime'])); assert.deepEqual(o.j.config.sports.ride.scr, S(['power3s', 'speed', 'hr', 'np'], ['map']));
  assert.equal(o.j.config.sports.run.autoPause, true); assert.equal(o.j.config.sports.run.map, undefined);
  assert.equal(o.j.config.sports.run.autoLap, undefined, '1.13.4: an older phone\'s autoLap is taken and dropped (no auto lap)');
  const ol = CFG2(); ol.sports.run.autoLap = true; ol.sports.ride.autoLap = false; const q = await call('PUT', '/api/watch/config', { token: O, body: ol });
  assert.equal(q.status, 200, JSON.stringify(q.j)); assert.equal(q.j.config.sports.run.autoLap, undefined); assert.equal(q.j.config.sports.ride.autoLap, undefined);
  // a v 1 file on disk (stored before 1.12.2) is read as v 2
  const f = join(dir, (await readdir(dir)).find(u => files[0].includes(u)), 'watch.json'), { writeFile } = await import('node:fs/promises');
  await writeFile(f, JSON.stringify({ cfg: CFG(), at: 1234 })); const m = await call('GET', '/api/watch/config', { token: C });
  assert.equal(m.j.stored, true); assert.equal(m.j.config.v, 2); assert.deepEqual(m.j.config.sports.ride.scr.map(x => x.f), [['power3s', 'speed', 'hr', 'np'], ['map']]); assert.deepEqual(m.j.config.workouts, CFG().workouts);
});
test('config: strict validation, limits, unknown keys, size', async () => {
  const C = await register('Config Checker'), put = b => call('PUT', '/api/watch/config', { token: C, body: b });
  const run = x => { const c = CFG2(); Object.assign(c.sports.run, x); return c; }, ride = x => { const c = CFG2(); Object.assign(c.sports.ride, x); return c; };
  const W = (n, items = 1) => [...Array(n)].map((_, i) => ({ id: 'w' + i, name: 'W ' + i, items: [...Array(items)].map(() => ({ ex: 'bench', sets: 3, reps: 8, kg: 60, rest: 90 })) }));
  const bad = [[null, /object/], [{ ...CFG2(), v: 3 }, /v: 2/], [{ ...CFG2(), extra: 1 }, /unknown key "extra"/], [{ ...CFG2(), sports: { ...CFG2().sports, kraft: {} } }, /unknown key "kraft"/],
    [run({ scr: [] }), /1 to 8 screens/], [run({ scr: S(...Array(9).fill(['hr'])) }), /1 to 8 screens/], [run({ scr: [{ lay: 0, f: [] }] }), /lay: 1 to 6/], [run({ scr: [{ lay: 1, f: [] }] }), /1 to 6 fields/],
    [run({ scr: S(['pace', 'hr', 'dist', 'time', 'clock', 'kcal', 'cadence']) }), /lay: 1 to 6/], [run({ scr: [{ lay: 7, f: ['pace', 'hr', 'dist', 'time', 'clock', 'kcal', 'cadence'] }] }), /lay: 1 to 6/],
    [run({ scr: [{ lay: 3, f: ['pace', 'hr'] }] }), /2 fields for layout 3|3 fields for layout 3/], [run({ scr: S(['power']) }), /not a run field/], [run({ scr: S(['hr', 'hr']) }), /twice/],
    [run({ scr: [{ lay: 1, f: ['hr'], big: 1 }] }), /unknown key "big"/], [run({ autoPause: 'yes' }), /true or false/], [run({ color: 'red' }), /unknown key/], [run({ map: true }), /unknown key "map"/],
    [run({ scr: S(['hrBar', 'pace']) }), /top field is a number/], [run({ scr: S(['pace', 'hrBar', 'elev']) }), /one graphic/], [run({ scr: S(['pace', 'map']) }), /map is a screen of its own/],
    [run({ scr: S(['pace', 'hr', 'dist', 'time', 'clock', 'hrBar']) }), /no graphic on 6/], [run({ scr: S(['hrBar', 'pace', 'hr', 'dist', 'time']) }), /top field|header line/],
    [ride({ rect: S(...Array(9).fill(['hr'])) }), /1 to 8 screens/], [ride({ rect: [{ lay: 11, f: [] }] }), /lay: 1 to 10/], [ride({ rect: S(['power', 'map']) }), /map is a screen of its own/], [ride({ drink: 121 }), /0 to 120/],
    [{ ...CFG2(), sports: { other: { scr: S(['hr']), segWarn: true } } }, /unknown key "segWarn"/], [{ ...CFG2(), sports: { swim: { scr: S(['lengths']), pool: 5 } } }, /pool: 10 to 100/], [{ ...CFG2(), sports: { swim: { scr: S(['power']) } } }, /not a swim field/],
    [{ ...CFG(), sports: { run: { pages: S(['hr']) } } }, /unknown key "lay"/], [{ ...CFG(), sports: { swim: {} } }, /unknown key "swim"/], [{ ...CFG(), sports: { run: { pages: [{ fields: ['map'] }] } } }, /not a run field/],
    [{ ...CFG2(), more: ['Run'] }, /not a sport/], [{ ...CFG2(), more: Array(41).fill('Yoga') }, /up to 40/],
    [{ ...CFG2(), workouts: W(31) }, /up to 30/], [{ ...CFG2(), workouts: W(1, 21) }, /up to 20 exercises/], [{ ...CFG2(), workouts: [...W(1), ...W(1)] }, /unique/], [{ ...CFG2(), workouts: [{ ...W(1)[0], name: ' ' }] }, /name: 1 to 40/],
    [{ ...CFG2(), workouts: [{ ...W(1)[0], name: 'x'.repeat(41) }] }, /name: 1 to 40/], [{ ...CFG2(), workouts: [{ ...W(1)[0], id: '../x' }] }, /id/]];
  for (const [field, val, re] of [['sets', 0, /sets/], ['sets', 11, /sets/], ['reps', 101, /reps/], ['reps', 2.5, /reps/], ['kg', -1, /kg/], ['kg', 501, /kg/], ['kg', 80.1, /kg/], ['kg', '80', /kg/], ['rest', 601, /rest/], ['rest', 7, /rest/], ['ex', '<b>', /ex/], ['note', 'x', /unknown key "note"/]])
    bad.push([{ ...CFG2(), workouts: [{ id: 'w', name: 'W', items: [{ ex: 'bench', sets: 3, reps: 8, kg: 60, rest: 90, [field]: val }] }] }, re]);
  for (const [b, re] of bad) { const r = await put(b); assert.equal(r.status, 400, JSON.stringify(b)?.slice(0, 160)); assert.match(r.j.error, re); }
  assert.equal((await call('PUT', '/api/watch/config', { token: C, raw: '{nope' })).status, 400);
  assert.equal((await call('PUT', '/api/watch/config', { token: C, raw: JSON.stringify({ ...CFG2(), pad: 'x'.repeat(70e3) }) })).status, 413);
  assert.equal((await call('GET', '/api/watch/config', { token: C })).j.stored, false, 'nothing bad was stored');
  const full = { ...CFG2(), more: (await import('../js/watchfields.js')).MORE.slice(0, 40), workouts: W(30, 20).map(w => ({ ...w, name: 'Upper body heavy and long name x' })) };
  full.sports.ride.scr = S(...Array(8).fill(['time', 'power3s', 'speed', 'hr', 'dist', 'cadence'])); full.sports.ride.rect = S(...Array(8).fill(['time', 'power3s', 'speed', 'hr', 'dist', 'cadence', 'np', 'climb', 'kcal', 'clock']));
  const r = await put(full); assert.equal(r.status, 200, r.j.error); assert.equal(r.j.config.workouts.length, 30); assert.equal(r.j.config.sports.ride.rect[7].lay, 10);
  const tidy = await put({ ...CFG2(), sports: { run: CFG2().sports.run }, more: ['Yoga', 'Yoga'], workouts: [{ id: 'a', name: '  Leg   day <3 ', items: [] }] });
  assert.equal(tidy.status, 200); assert.deepEqual(tidy.j.config.more, ['Yoga']); assert.equal(tidy.j.config.workouts[0].name, 'Leg day 3'); assert.deepEqual(tidy.j.config.sports.ride.scr[0].f, ['time', 'power3s', 'speed', 'hr', 'dist'], 'a missing sport gets the defaults');
});
test('config: the watch gets the compact form with its token (1.12.2: by its version), the strength setup brings workouts, top 20 and recent', async () => {
  const C = await register('Config Watch'), t = await pairWith(C);
  assert.equal((await call('GET', '/api/watch/config', { bearer: 'rfw_' + 'y'.repeat(43) })).status, 401, 'a wrong watch token is not taken for the phone');
  const d = await call('GET', '/api/watch/config', { bearer: t }); assert.equal(d.status, 200);
  assert.deepEqual(d.j.run, { p: [['pace', 'dist', 'time', 'hr'], ['lapPace', 'lapDist', 'avgPace', 'hrZone']], map: 1, seg: 1, pause: 0, vib: 1 }, 'the defaults as 1.12.1 had them (1.13.4: no "lap")'); assert.deepEqual(d.j.w, []); assert.equal(d.j.at, 0);
  await call('PUT', '/api/account/settings', { token: C, body: { settings: { kraftEx: [{ k: 'my_9', n: 'Thai kick heavy bag combo', t: 'w', g: 'Custom' }] }, at: Date.now() } });
  await call('PUT', '/api/watch/config', { token: C, body: CFG2() });
  // a watch without ?v= (1.12.1, 27.11.7): only what it draws: no map screen (its route page: "map"), a 6 as two of 3, no new fields, no swim
  for (const q of ['', '?v=1.12.1', '?v=27.11.7', '?v=junk']) {
    const c = await call('GET', '/api/watch/config' + q, { bearer: t }); assert.ok(c.size < 4096, `compact config is ${c.size} bytes`);
    assert.deepEqual(c.j.run, { p: [['pace', 'hr'], ['lapTime']], map: 0, seg: 1, pause: 1, vib: 0 }, q); assert.deepEqual(c.j.ride.p, [['power3s', 'speed', 'hr', 'np'], ['time', 'power3s', 'speed'], ['hr', 'dist', 'cadence']]);
    assert.equal(c.j.ride.map, 1); assert.equal(c.j.ride.seg, 0); assert.deepEqual(c.j.other, { p: [['hr', 'time', 'clock', 'kcal']] }, 'speed and climb are new for other: left out'); assert.equal(c.j.swim, undefined);
    assert.deepEqual(Object.keys(c.j), ['v', 'run', 'ride', 'other', 'more', 'tp', 'w', 'at']);
  }
  // 1.13 on: the screens as they are
  const n = await call('GET', '/api/watch/config?v=1.13.1', { bearer: t });
  assert.deepEqual(n.j.ride.p, [['power3s', 'speed', 'hr', 'np'], ['time', 'power3s', 'speed', 'hr', 'dist', 'cadence'], ['map']]); assert.equal(n.j.ride.map, 1);
  assert.deepEqual(n.j.other, { p: [['hr', 'time', 'clock', 'kcal'], ['speed', 'climb']], map: 0, vib: 1 }); assert.deepEqual(n.j.swim, { p: [['lengths', 'pace100']], vib: 1, pool: 50 });
  const c = await call('GET', '/api/watch/config', { bearer: t });
  assert.deepEqual(c.j.more, [['Basketball', 'Basketball'], ['Yoga', 'Yoga']]);
  assert.deepEqual(c.j.w, [{ id: 'w1', n: 'Push day', it: [['bench', 3, 8, 80, 120], ['plank', 2, 60, 0, 60], ['my_9', 3, 12, 22.5, 90]] }]); assert.ok(c.j.at > 1e9);
  assert.equal((await call('GET', '/api/watch/config', { token: C })).j.config.v, 2, 'the phone still gets the full form');
  const now = Date.now(); await call('PUT', '/api/account/kraft/r1', { token: C, body: { id: 'r1', name: 'Legs', start: now - 864e5, date: now - 864e5 + 3600e3, dur: 3600, ex: [{ k: 'squat', n: 'Squat (barbell)', t: 'w', sets: [{ kg: 100, r: 5, done: true }] }, { k: 'plank', n: 'Plank', t: 'time', sets: [{ s: 90, done: true }] }] } });
  const s = (await call('GET', '/api/watch/strength/setup', { bearer: t })); assert.ok(s.size < 8192, `setup is ${s.size} bytes`); const SU = s.j;
  assert.deepEqual(SU.workouts, c.j.w); assert.deepEqual(SU.top, ['bench', 'incline', 'ohp', 'dip', 'push', 'pull', 'lat', 'row', 'cable', 'squat', 'frontsquat', 'legpress', 'dead', 'rdl', 'lunge', 'legcurl', 'calf', 'curl', 'tri', 'lateral', 'plank']);
  assert.deepEqual(SU.recent, ['squat', 'plank'], 'recent: what was done lately');
  for (const id of [...SU.top, 'my_9']) assert.ok(SU.ex.some(e => e.id === id), id + ' is described in ex');
  assert.equal(SU.ex.find(e => e.id === 'my_9').n, 'Thai kick heavy b.'); assert.equal(SU.ex.find(e => e.id === 'cable').n, 'Cable row', 'the short top-20 names');
  assert.deepEqual(SU.ex.find(e => e.id === 'plank'), { id: 'plank', n: 'Plank', t: 'time', s: [[0, 90]], ls: [0, 90], b: 90 }); assert.deepEqual(SU.ex.find(e => e.id === 'squat').ls, [100, 5], '1.14.2: ls = the last set (the watch starts on it)');
  const r = await call('POST', '/api/watch/strength', { bearer: t, body: { id: 'plank12345', start: nowS() - 600, duration: 500, sets: [{ ex: 'plank', kg: 0, reps: 75, t: 100 }, { ex: 'bench', kg: 80, reps: 8, t: 300 }] } });
  assert.equal(r.status, 200); const w = (await call('GET', '/api/account/kraft/watch-plank12345', { token: C })).j;
  assert.deepEqual(w.ex[0], { k: 'plank', n: 'Plank', t: 'time', sets: [{ kg: '', r: '', s: 75, done: true }] }, 'a timed set keeps its seconds');
});
test('23.11. workout saved on the watch: into the account config (phone and watch see it), same id replaces, bad ones refused', async () => {
  const C = await register('Template Saver'), w = await pairWith(C);
  const post = b => call('POST', '/api/watch/workout', { bearer: w, body: b });
  assert.equal((await call('POST', '/api/watch/workout', { body: { id: 'wx' } })).status, 401, 'needs the watch token');
  const r = await post({ id: 'wab12', n: 'Pull-ups + Front squat', it: [['pull', 3, 10, 0, 90], ['frontsquat', 4, 5, 72.5, 120]] }); assert.equal(r.status, 200); assert.deepEqual(r.j, { ok: true, id: 'wab12', new: true });
  let ph = await call('GET', '/api/watch/config', { token: C }); assert.deepEqual(ph.j.config.workouts, [{ id: 'wab12', name: 'Pull-ups + Front squat', items: [{ ex: 'pull', sets: 3, reps: 10, kg: 0, rest: 90 }, { ex: 'frontsquat', sets: 4, reps: 5, kg: 72.5, rest: 120 }] }], 'the phone sees it');
  const st = await call('GET', '/api/watch/strength/setup', { bearer: w }); assert.deepEqual(st.j.workouts, [{ id: 'wab12', n: 'Pull-ups + Front squat', it: [['pull', 3, 10, 0, 90], ['frontsquat', 4, 5, 72.5, 120]] }], 'back to the watch');
  assert.ok(st.j.ex.some(e => e.id === 'frontsquat' && e.n === 'Front squat'), 'front squat is a standard exercise');
  ph.j.config.workouts[0].name = 'Leg + pull'; assert.equal((await call('PUT', '/api/watch/config', { token: C, body: ph.j.config })).status, 200);
  assert.equal((await post({ id: 'wab12', n: 'whatever', it: [['frontsquat', 5, 5, 75, 120]] })).j.new, false);
  ph = await call('GET', '/api/watch/config', { token: C }); assert.deepEqual(ph.j.config.workouts, [{ id: 'wab12', name: 'Leg + pull', items: [{ ex: 'frontsquat', sets: 5, reps: 5, kg: 75, rest: 120 }] }], 'update: new items, the phone name kept');
  for (const [b, why] of [[{ id: 'bad id!', n: 'x', it: [['pull', 1, 1, 0, 0]] }, 'id'], [{ id: 'w2', n: 'x', it: [] }, 'no items'], [{ id: 'w2', n: 'x', it: [['pull', 11, 1, 0, 0]] }, 'sets over 10'], [{ id: 'w2', n: 'x', it: [['pull', 1, 1, 0.3, 0]] }, 'kg not in 0.25']])
    assert.equal((await post(b)).status, 400, why);
  for (let i = 0; i < 29; i++) assert.equal((await post({ id: 'f' + i, n: 'F' + i, it: [['pull', 1, 5, 0, 60]] })).status, 200);
  const full = await post({ id: 'f99', n: 'one too many', it: [['pull', 1, 5, 0, 60]] }); assert.equal(full.status, 400, 'full: refused for good (the watch drops it)'); assert.match(full.j.error, /30/);
});
test('27.11. GET /api/watch/rides: the trainer workouts in watts with the rider\'s FTP, own ones first, repeats folded, small; open / non-power ones left out', async () => {
  assert.equal((await call('GET', '/api/watch/rides')).status, 401, 'only for a paired watch');
  const T = await register('Interval Ida'), t = await pairWith(T, 'fenix 8');
  const r0 = await call('GET', '/api/watch/rides', { bearer: t }); assert.equal(r0.status, 200); assert.equal(r0.j.ftp, 250, 'no FTP set: 250 W');
  const WO = await import('../js/workouts.js'), WT = await import('../js/watchtrainer.js');
  const c = r0.j.rides.find(w => w.id === 'c_30_15_3x13'); assert.ok(c, 'the owner\'s 30 / 15'); assert.equal(r0.j.rides[0].id, 'c_30_15_3x13', 'the coach workouts first');
  assert.ok(!r0.j.rides.some(w => w.id === 'ftp20'), 'the 20-min test (a free block, no ERG) is left out');
  const W = WT.newWk(c), wo = WO.WORKOUTS.find(w => w.id === 'c_30_15_3x13'); WO.setFtp(250);
  assert.equal(W.tot, WO.workoutDuration(wo)); assert.deepEqual(W.dur, wo.steps.map(s => s.dur));
  assert.deepEqual([...new Set(W.w.filter((x, i) => W.hard[i] && W.dur[i] === 30))], [wo.steps.find(s => s.dur === 30 && WO.isHard(s)).watts], 'the hard watts of js/workouts.js');
  assert.equal(W.w[0], 100, '40 % of 250'); assert.ok(JSON.stringify(c).length < 480, `the 30 / 15: ${JSON.stringify(c).length} bytes`);
  assert.ok(r0.size < 9500, `the whole answer: ${r0.size} bytes`); console.log(`  rides payload: ${r0.size} bytes, ${r0.j.rides.length} workouts, the 30 / 15 ${JSON.stringify(c).length} bytes`);
  assert.ok(r0.j.rides.every(w => /^[\x20-\x7e]*$/.test(JSON.stringify(w))), 'ASCII only');
  // FTP 300, a Training tab workout and two personal ones (one with a free, non-ERG block: left out)
  assert.equal((await call('PUT', '/api/account/settings', { token: T, body: { settings: { ftp: 300, myWorkouts: [{ id: 'my_a', name: 'My 4 x 4', warm: false, cool: false, rows: [{ t: 'i', n: 4, onMin: 4, onPct: 110, offMin: 3, offPct: 50, label: 'Hard' }] }] }, at: Date.now() } })).status, 200);
  const pw = (id, name, steps) => call('PUT', '/api/account/workouts/' + id, { token: T, body: { id, name, base: null, steps, updated: Date.now() } });
  assert.equal((await pw('pw_ok01', 'Mine: tempo', [{ min: 10, pct: 60, pct2: 80, label: 'Up' }, { min: 20, pct: 85, label: 'Tempo' }])).status, 200);
  assert.equal((await pw('pw_free1', 'Mine: free test', [{ min: 10, pct: 60, label: 'Up' }, { min: 20, pct: 100, label: 'Test', free: true }])).status, 200);
  const r1 = (await call('GET', '/api/watch/rides', { bearer: t })).j; assert.equal(r1.ftp, 300);
  assert.deepEqual(r1.rides.slice(0, 2).map(w => w.id), ['my_a', 'pw_ok01'], 'own ones first'); assert.ok(!r1.rides.some(w => w.id === 'pw_free1'), 'a free block: left out');
  assert.deepEqual(r1.rides[0].s, [[4, [[240, 330, null, 1, 'Hard'], [180, 150, null, 0, 'Rest']], 1]], '4 x (4 min 330 W / 3 min 150 W), folded');
  assert.deepEqual(r1.rides[1].s, [[600, 180, 240, 0, 'Up'], [1200, 255, null, 0, 'Tempo']], 'a ramp: watts to watts');
  assert.equal(WT.newWk(r1.rides.find(w => w.id === 'c_30_15_3x13')).w[0], 120, '40 % of 300');
});
test('1.12.1 GET /api/watch/today: the plan\'s workout of today (a known ride workout = trainer) and up to two suggestions, ≤ 3 words why', async () => {
  assert.equal((await call('GET', '/api/watch/today')).status, 401, 'only for a paired watch');
  const T = await register('Today Toni'), t = await pairWith(T, 'fenix 8');
  const r0 = await call('GET', '/api/watch/today', { bearer: t }); assert.equal(r0.status, 200);
  assert.equal(r0.j.today, null, 'nothing planned'); assert.deepEqual(r0.j.sug.map(x => x.id), ['z2_60', 'rec30'], 'no readiness data: endurance + recovery');
  for (const x of r0.j.sug) { assert.equal(x.sp, 'trainer'); assert.ok(x.min > 0); assert.ok(x.why && x.why.split(' ').length <= 3, x.why); }
  const pad = n => String(n).padStart(2, '0'), d = new Date(), day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const p = await call('POST', '/api/account/plan', { token: T, body: { day, kind: 'ride', title: 'Threshold day', ref: 'thr2x20' } }); assert.equal(p.status, 200, JSON.stringify(p.j));
  const r1 = (await call('GET', '/api/watch/today', { bearer: t })).j;
  assert.deepEqual([r1.today.id, r1.today.n, r1.today.sp], ['thr2x20', 'Threshold day', 'trainer']); assert.ok(r1.today.min > 60);
  const rides = (await call('GET', '/api/watch/rides', { bearer: t })).j.rides;
  assert.ok(rides.some(w => w.id === 'thr2x20') ? !r1.today.s : Array.isArray(r1.today.s), 'steps only when the watch\'s list does not have it');
  assert.ok(JSON.stringify(r1).length < 2000, `small: ${JSON.stringify(r1).length} bytes`);
});
test('limits: codes per account, pair tries per address, wrong codes for everyone', async () => {
  const C = await register('Code Spammer');
  for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/api/watch/code', { token: C })).status, 200);
  assert.equal((await call('POST', '/api/watch/code', { token: C })).status, 429);
  const one = '10.200.0.1';
  for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/api/watch/pair', { xip: one, body: { code: '000000' } })).status, 401);
  assert.equal((await call('POST', '/api/watch/pair', { xip: one, body: { code: '000000' } })).status, 429, '11th try from one address');
  const D = await register('Late Pairer'), c = await call('POST', '/api/watch/code', { token: D });
  for (let i = 0; i < 60; i++) await call('POST', '/api/watch/pair', { body: { code: '000001' } }); // spread over many addresses
  const r = await call('POST', '/api/watch/pair', { body: { code: c.j.code } }); assert.equal(r.status, 429, 'after 60 wrong codes pairing pauses for everyone');
  const files = await readdir(DATA); assert.ok(files.includes('watches.json'));
});


