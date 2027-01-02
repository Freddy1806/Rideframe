// Two devices, one account (02.01.2027): an activity deleted on the phone is gone on the laptop too and does not come back from there.
// NODE_PATH=$(npm root -g) node tools/deleted-ui.cjs
const { chromium } = require('playwright'), { spawn } = require('node:child_process'), net = require('node:net'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const free = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); }), wait = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (c, m, i = '') => { if (!c) fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${m}${i === '' ? '' : ' · ' + i}`); };
(async () => {
  const port = await free(), B = `http://localhost:${port}`, srv = spawn(process.execPath, ['serve.mjs'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: port, UE_PORT: await free(), RIDEFRAME_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'rf-del-')), RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  let b; try {
    for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/account/ping'); break; } catch { await wait(100); } }
    const reg = await (await fetch(B + '/api/account/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Two Devices', email: 'two@example.org', password: 'secret-pw-1', password2: 'secret-pw-1' }) })).json();
    b = await chromium.launch(); const errs = [];
    const device = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
      await p.goto(B + '/aktivitaeten.html'); await p.evaluate(r => localStorage.setItem('rf_account', JSON.stringify({ name: 'Two Devices', token: r.token })), reg); await p.goto(B + '/handy.html'); await p.waitForTimeout(800); return p; };
    const sync = p => p.evaluate(async () => { const a = await import('/js/account.js'); await a.pullRides(); await a.syncKraft(); });
    const ids = p => p.evaluate(async () => { const { db } = await import('/js/db.js'); const k = await import('/js/account.js'); return [(await db.all('rides')).map(r => r.id).sort().join(), ((await db.kvGet('kraft')) || []).map?.(s => s.id).sort().join() ?? '']; });
    const A = await device(), L = await device();
    await A.evaluate(async () => { const { db } = await import('/js/db.js'), a = await import('/js/account.js'); for (const id of ['r-keep', 'r-del']) { const r = { id, routeId: 'pure', name: id, date: Date.now() - 864e5, dist: 9000, time: 1200, samples: [...Array(60)].map((_, i) => [i + 1, i * 8, 180, 30, 90, 140]) }; await db.put('rides', r); await a.pushRide(r); } });
    await sync(A); await sync(L); ok((await ids(L))[0] === 'r-del,r-keep', 'the laptop has both rides', (await ids(L))[0]);
    await A.evaluate(async () => { const { db } = await import('/js/db.js'), a = await import('/js/account.js'); await db.del('rides', 'r-del'); await a.deleteRideRemote("r-del"); });
    await sync(A); ok((await ids(A))[0] === 'r-keep', 'deleted on the phone');
    await sync(L); ok((await ids(L))[0] === 'r-keep', 'gone on the laptop too', (await ids(L))[0]);
    await sync(L); await sync(A); ok((await ids(A))[0] === 'r-keep', 'and it does not come back to the phone', (await ids(A))[0]);
    ok(!errs.length, 'no page errors', errs.slice(0, 3).join(' | '));
  } catch (e) { fail++; console.log('FAIL', e.stack.slice(0, 500)); } finally { await b?.close(); srv.kill(); }
  console.log(fail ? `${fail} failed` : 'all green'); process.exit(fail ? 1 : 0);
})();
