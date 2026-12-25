// "What this ride did" (js/ridegain.js) on the real summaries: the laptop's 3D ride and the phone's indoor ride, with saved history.
// NODE_PATH=$(npm root -g) node tools/ridegain-ui.cjs [SHOTS=<dir>]
const { chromium } = require('playwright'), { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '';
const FAKE = fs.readFileSync(path.join(__dirname, 'indoortest-ui.cjs'), 'utf8').match(/function fakeBluetooth[\s\S]*?\n}\n/)[0];
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let bad = 0; const errs = [], ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' · ' + x : ''}`); };
const seed = p => p.evaluate(async () => { const { db } = await import('/js/db.js'), DAY = 864e5, now = Date.now();
  const mk = (id, d, w, min) => ({ id, routeId: 'pure', workout: 'ERG', date: now - d * DAY, duration: min * 60, distance: min * 500, gain: 0, avgPower: w, maxPower: w, samples: Array.from({ length: min * 60 }, (_, i) => [i, i * 8, w, 30, 90, 140]) });
  for (const r of [mk('h1', 9, 180, 40), mk('h2', 17, 175, 60), mk('h3', 26, 185, 50), mk('h4', 150, 400, 30)]) await db.put('rides', r); });
(async () => {
  const PORT = await freePort(), BASE = `http://localhost:${PORT}`;
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), UE_PORT: String(await freePort()), RIDEFRAME_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'rf-rg-')), RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  const browser = await chromium.launch(), shot = (p, n) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true });
  const text = async p => (await p.textContent('.rgain')).replace(/\s+/g, ' ');
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/index.html`); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    const phone = async () => {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      await c.addInitScript(`(${FAKE})({ getDevices: false }); navigator.getGamepads = undefined;
        __fake.ride = (kmh, rpm, w, hr) => { const b = new DataView(new ArrayBuffer(9)); b.setUint16(0, 0x244, true); b.setUint16(2, kmh * 100, true); b.setUint16(4, rpm * 2, true); b.setInt16(6, w, true); b.setUint8(8, hr || 100); __fake.trainer.chars['00002ad2-0000-1000-8000-00805f9b34fb'].emit([...new Uint8Array(b.buffer)]); };`);
      const p = await c.newPage(); await p.clock.install({ time: new Date('2026-12-24T10:00:00') }); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
      await p.goto(`${BASE}/pure.html`); await seed(p); await p.evaluate(async () => { const { db } = await import('/js/db.js'); await db.kvSet('settings', { riderKg: 75, ftp: 200, hrMax: 185 }); }); await p.reload();
      await p.click('#pTr'); await p.clock.runFor(1500); await p.waitForSelector('#pTr.on'); await p.click('#pStart');
      await p.evaluate(() => { setInterval(() => window.__fake.ride(30, 88, 210, 140), 1000); }); await p.clock.runFor(400000);
      await p.click('#pPause'); await p.click('#pEnd'); await p.click('#eSave'); await p.waitForSelector('.pdone .rgain'); const t = await text(p); await shot(p, 'gain_phone');
      ok('phone: 5 s, 1 min, 5 min as 90-day best (the 400 W ride is older)', (t.match(/90-day best/g) || []).length === 4 && !/Best ever|20 min/.test(t), t);
      ok('phone: this week and fitness', /This week ?0:0[67]h/.test(t) && /Fitness/.test(t));
      ok('phone: nothing wider than the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    };
    const laptop = async () => {
      const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
      await p.goto(`${BASE}/?desktop&noprofile&demo&laptest&nowizard`); await p.waitForSelector('.card[data-id="demo"]'); await seed(p);
      await p.click('.card[data-id="demo"]'); await p.click('#rideBtn'); await p.waitForFunction(() => window.__ride?.running && !document.querySelector('.countdown'), null, { timeout: 60000 });
      await p.evaluate(() => { const r = window.__ride, t = r.state.trainer; r.eg = null; t.device = { gatt: { connected: true } }; t.mode = 'ftms'; t.cp = { writeValueWithResponse: async () => {} }; t.data = { power: 210, cadence: 90, speed: 9, hr: 140 }; setInterval(() => { t.lastData = performance.now(); }, 50); });
      await p.waitForTimeout(9000); await p.evaluate(() => { const r = window.__ride; r.elapsed = 400; r.samples = Array.from({ length: 400 }, (_, i) => [i, i * 8, 210, 30, 90, 140]); r._end(true); });
      await p.waitForSelector('.finish .rgain'); const t = await text(p); await shot(p, 'gain_laptop');
      ok('laptop: best watts, week, fitness', (t.match(/90-day best/g) || []).length === 4 && /This week/.test(t) && /Fitness/.test(t), t);
      await p.click('#fDone'); ok('laptop: Done closes the summary', !(await p.$('.finish')));
    };
    await Promise.all([phone(), laptop()]);
    ok('no page errors', !errs.length, errs.join(' | '));
  } catch (e) { ok('run', false, e.message); } finally { await browser.close(); srv.kill(); }
  console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
