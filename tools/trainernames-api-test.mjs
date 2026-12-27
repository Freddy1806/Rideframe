// The trainers' names on the server (tools/watch-api.mjs /api/watch/trainers, users/<id>/trainers.json) against a real serve.mjs on a free port
// with a temp data folder. A file of its own: watch-test.mjs uses up the pairing limit.
// Usage: node --test tools/trainernames-api-test.mjs   (no real data is touched)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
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

before(async () => {
  DATA = await mkdtemp(join(tmpdir(), 'rf-tn-test-'));
  const port = await free(); base = `http://127.0.0.1:${port}`;
  srv = spawn(process.execPath, ['serve.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/account/ping'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(async () => { srv?.kill(); if (DATA) await rm(DATA, { recursive: true, force: true }); });

/* ---- 27.12.: the account's trainers: their names and the ones seen; the watch from 1.15.1 on gets the names ("tn") and reports its trainer ("tr") ---- */
test('trainers: a login, names merge per trainer (newest wins), the watch gets them only from 1.15.1 on, its ride adds the trainer', async () => {
  const T = await register('Trainer Namer'), B = await register('Other Rider'), t = await pairWith(T), P = '/api/watch/trainers', now = Date.now();
  assert.equal((await call('GET', P)).status, 401); assert.equal((await call('PUT', P, { body: {} })).status, 401); assert.deepEqual((await call('GET', P, { token: T })).j, { n: {}, s: {} });
  assert.deepEqual((await call('GET', '/api/watch/config?v=1.15.1', { bearer: t })).j.tn, {}, 'no names yet: an empty map (the watch then knows the server takes "tr")');
  const r = await call('PUT', P, { token: T, body: { n: { 'KICKR A': { k: 'Mine <b>', at: now - 50 }, 'KICKR B': { k: "Papa's", at: now - 40 }, 'bad\n': { k: 'x', at: now } }, s: { 'KICKR A': now - 9 }, junk: 1 } });
  assert.equal(r.status, 200); assert.deepEqual(r.j, { n: { 'KICKR B': { k: "Papa's", at: now - 40 }, 'KICKR A': { k: 'Mine b', at: now - 50 } }, s: { 'KICKR A': now - 9 } });
  const o = await call('PUT', P, { token: T, body: { n: { 'KICKR A': { k: 'Old', at: now - 500 }, 'KICKR B': { k: 'Dad', at: now - 5 } } } }); assert.equal(o.j.n['KICKR A'].k, 'Mine b'); assert.equal(o.j.n['KICKR B'].k, 'Dad');
  for (const [q, tn] of [['?v=1.15.1', { 'KICKR B': 'Dad', 'KICKR A': 'Mine b' }], ['?v=1.15.0', undefined], ['', undefined]]) assert.deepEqual((await call('GET', '/api/watch/config' + q, { bearer: t })).j.tn, tn, q);
  // an older phone app saves the whole watch config: the names stay
  const c = (await call('GET', '/api/watch/config', { token: T })).j.config; assert.ok(!('tn' in c)); assert.equal((await call('PUT', '/api/watch/config', { token: T, body: c })).status, 200);
  assert.equal((await call('GET', P, { token: T })).j.n['KICKR B'].k, 'Dad');
  const act = { id: 'trnames01', type: 'VirtualRide', start: nowS() - 700, duration: 600, moving: 600, dist: 0, climb: 0, hr: 140, maxHr: 160, kcal: 100, power: 150 };
  assert.equal((await call('POST', '/api/watch/activity', { bearer: t, body: { ...act, tr: 5 } })).status, 400);
  const a = await call('POST', '/api/watch/activity', { bearer: t, body: { ...act, tr: 'Tacx Neo 2T' } }); assert.equal(a.status, 200, JSON.stringify(a.j));
  const s = (await call('GET', P, { token: T })).j.s; assert.ok(Math.abs(s['Tacx Neo 2T'] - (nowS() - 700) * 1000) < 5e3, 'seen when it rode: ' + s['Tacx Neo 2T']);
  assert.deepEqual((await call('GET', P, { token: B })).j, { n: {}, s: {} }, 'another account sees nothing');
});
