// "One email = one account", also against a mistyped provider (Freddy 23.12.: his father got a second account through
// "t-onlien.de"). Against a real serve.mjs on a free port with a temp data folder, like tools/body-test.mjs.
// Usage: node --test tools/account-mail-test.mjs   (no real data is touched)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';

const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv, base, DATA, ipN = 0;
const post = async (p, body, token) => { const r = await fetch(base + p, { method: p.endsWith('/email') ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.9.0.${ipN++ & 255}`, ...(token ? { 'X-RF-Token': token } : {}) }, body: JSON.stringify(body) }); let j = {}; try { j = await r.json(); } catch {} return { status: r.status, j }; };
const reg = (name, email, extra = {}) => post('/api/account/register', { name, email, password: 'secret-pw-1', password2: 'secret-pw-1', ...extra });

before(async () => {
  DATA = await mkdtemp(join(tmpdir(), 'rf-mail-test-'));
  const port = await free(); base = `http://127.0.0.1:${port}`;
  srv = spawn(process.execPath, ['serve.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/account/ping'); break; } catch { await wait(100); } }
});
after(async () => { srv?.kill(); if (DATA) await rm(DATA, { recursive: true, force: true }); });

test('the same email never gets a second name (case and spaces do not matter)', async () => {
  assert.equal((await reg('Dirk', 'papa@t-online.de')).status, 200);
  for (const e of ['papa@t-online.de', ' PAPA@T-Online.DE ']) { const r = await reg('Dirk111165', e); assert.equal(r.status, 409, e); assert.match(r.j.error, /already an account with this email/); }
});
test('the mistyped provider of an existing account is refused, even when insisted on', async () => {
  let r = await reg('Dirk111165', 'papa@t-onlien.de');
  assert.equal(r.status, 409); assert.equal(r.j.suggest, 'papa@t-online.de'); assert.match(r.j.error, /Did you mean papa@t-online\.de\? There is already an account/);
  r = await reg('Dirk111165', 'papa@t-onlien.de', { mailSure: 'papa@t-onlien.de' });
  assert.equal(r.status, 409, 'insisting does not create the second account');
});
test('a mistyped provider of a new person: asked once, the corrected address goes through', async () => {
  let r = await reg('Neu', 'neu@gmial.com');
  assert.equal(r.status, 400); assert.equal(r.j.suggest, 'neu@gmail.com');
  assert.equal((await reg('Neu', 'neu@gmail.com')).status, 200);
  r = await reg('Eigen', 'ich@gmial.com'); assert.equal(r.status, 400);
  assert.equal((await reg('Eigen', 'ich@gmial.com', { mailSure: 'ich@gmial.com' })).status, 200, 'the same address again is kept');
  assert.equal((await reg('Firma', 'a@firma-schmidt.de')).status, 200, 'an unknown domain is not questioned');
});
test('changing the email asks the same question', async () => {
  const a = await reg('Wechsel', 'w@example.org'); assert.equal(a.status, 200);
  let r = await post('/api/account/email', { email: 'w@t-onlien.de', password: 'secret-pw-1' }, a.j.token);
  assert.equal(r.status, 400); assert.equal(r.j.suggest, 'w@t-online.de');
  r = await post('/api/account/email', { email: 'w@t-online.de', password: 'secret-pw-1' }, a.j.token);
  assert.equal(r.status, 200); assert.equal(r.j.email, 'w@t-online.de');
});
