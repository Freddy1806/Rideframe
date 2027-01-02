// Deleted stays deleted (02.01.2027): the lists name what was deleted in the account, a push of it from a device that still has its copy is
// refused (tools/accounts-api.mjs noteDeleted), and nothing of it touches another account. Real serve.mjs, temp data folder.
// Usage: node --test tools/deleted-test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';

const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
let srv, base, DATA;
const call = async (method, p, { body, token } = {}) => { const r = await fetch(base + '/api/account/' + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { 'X-RF-Token': token } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
const register = async name => (await call('POST', 'register', { body: { name, email: name + '@example.org', password: 'secret-pw-1', password2: 'secret-pw-1' } })).j.token;
before(async () => {
  DATA = await mkdtemp(join(tmpdir(), 'rf-del-test-')); const port = await free(); base = `http://127.0.0.1:${port}`;
  srv = spawn(process.execPath, ['serve.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/account/ping'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
});
after(async () => { srv?.kill(); if (DATA) await rm(DATA, { recursive: true, force: true }); });

for (const kind of ['rides', 'kraft']) test(`${kind}: deleted on one device, refused from the other, named in the list; another account is untouched`, async () => {
  const A = await register('del' + kind), B = await register('oth' + kind), rec = id => ({ id, date: 1, duration: 60 });
  for (const id of ['r1', 'r2']) assert.equal((await call('PUT', `${kind}/${id}${kind}`, { token: A, body: rec(id + kind) })).status, 200);
  assert.deepEqual((await call('GET', kind, { token: A })).j.gone, []);
  assert.equal((await call('DELETE', `${kind}/r1${kind}`, { token: A })).status, 200);
  const l = (await call('GET', kind, { token: A })).j; assert.deepEqual(l.ids, ['r2' + kind]); assert.deepEqual(l.gone, ['r1' + kind]);
  const p = await call('PUT', `${kind}/r1${kind}`, { token: A, body: rec('r1' + kind) }); assert.equal(p.status, 409); assert.equal(p.j.code, 'gone');
  assert.equal((await call('PUT', `${kind}/r2${kind}`, { token: A, body: rec('r2' + kind) })).status, 200, 'the others can still be changed');
  assert.deepEqual((await call('GET', kind, { token: B })).j, { ids: [], gone: [] });
  assert.equal((await call('PUT', `${kind}/r1${kind}`, { token: B, body: rec('r1' + kind) })).status, 200, 'the other account keeps its own');
  // put back by hand on the host: no longer deleted
  for (const u of await readdir(join(DATA, 'users'))) { const d = join(DATA, 'users', u, kind); if ((await readdir(d).catch(() => [])).includes(`r2${kind}.json`)) await writeFile(join(d, `r1${kind}.json`), JSON.stringify(rec('r1' + kind))); }
  assert.deepEqual((await call('GET', kind, { token: A })).j.gone, []); assert.equal((await call('PUT', `${kind}/r1${kind}`, { token: A, body: rec('r1' + kind) })).status, 200);
});
