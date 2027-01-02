// The fitness tests as a rider starts them on the laptop (24.12.: the owner's father took the ramp test for the easy one):
// node tools/laptoptest-ui.cjs, needs Playwright (NODE_PATH=$(npm root -g)). SHOTS=<dir>. Every way in (History, Training, route page) for the easy
// test ends on the Indoor page and stops at the heart rate limit; every way into a test to the limit asks first; the way out into the cool-down.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '';
const FAKE = fs.readFileSync(path.join(__dirname, 'indoortest-ui.cjs'), 'utf8').match(/function fakeBluetooth[\s\S]*?\n}\n/)[0];
const STRAP = require('./fakestrap.js'); // no test starts without a heart rate (30.12.)
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${info !== '' ? ' · ' + info : ''}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const PORT = await freePort(), BASE = `http://localhost:${PORT}`, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-ft-'));
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  let browser; const errs = [];
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/index.html`); break; } catch { await wait(100); } }
    if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
    browser = await chromium.launch();
    const phone = async (clock, vp = { width: 390, height: 844 }) => { const c = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: vp.width < 600, hasTouch: vp.width < 600, serviceWorkers: 'block' });
      await c.addInitScript(`(${FAKE})({ getDevices: false }); navigator.getGamepads = undefined; ${STRAP} __strap.bpm = 90;
        __fake.ride = (kmh, rpm, w, hr) => { const b = new DataView(new ArrayBuffer(9)); b.setUint16(0, 0x244, true); b.setUint16(2, kmh * 100, true); b.setUint16(4, rpm * 2, true); b.setInt16(6, w, true); b.setUint8(8, hr || 100); __fake.trainer.chars['00002ad2-0000-1000-8000-00805f9b34fb'].emit([...new Uint8Array(b.buffer)]); };`); const p = await c.newPage(); if (clock) await p.clock.install({ time: new Date('2026-12-24T10:00:00') }); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
    const settings = p => p.evaluate(async () => { const { db } = await import('/js/db.js'); return db.kvGet('settings'); });
    const set = (p, s) => p.evaluate(async s => { const { db } = await import('/js/db.js'); await db.kvSet('settings', s); await db.kvDel('pureDraft'); }, s);
    const shot = (p, n, full) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: !!full });
    const erg = p => p.evaluate(() => window.__fake.ergs().at(-1));
    // rides sec seconds: mode 'hold' = the watts asked for up to max (then the legs stop), or fixed watts; one trainer message a second
    const ride = (p, sec, o) => p.evaluate(o => { window.__ride = o; if (!window.__rider) window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 250); /* 4 pictures a second are enough on the fast clock */ if (!window.__rider) window.__rider = setInterval(() => { const r = window.__ride, f = window.__fake; if (!r) return; const t = f.ergs().at(-1) || 0;
      const w = r.w ?? (t <= r.max ? t : 0); f.ride(w ? 30 : 0, w ? 88 : 0, w, Math.min(172, 80 + Math.round(w * .35))); }, 1000); }, o).then(() => p.clock.runFor(sec * 1000));


    const LAP = { width: 1366, height: 768 }, Q = '/?desktop&noprofile&demo&laptest&view=';
    const DAD = { riderKg: 80, ftp: 150, ftpSrc: 'entered', birthYear: 1965, profileDone: true };
    // ---- the easy test, ridden to the end from each way in ----
    const easyFrom = async (name, clickIt, vp = LAP, full = false) => {
      const p = await phone(true, vp); await p.goto(`${BASE}/pure.html`); await set(p, DAD); await clickIt(p);
      await p.waitForURL(/pure\.html\?workout=easy/); await p.waitForSelector('.tplan');
      ok(`${name}: the easy test is chosen, stops at 140 bpm`, await p.$eval('#pWork', e => e.value) === 'easy' && /Stops at 140 bpm/.test(await p.textContent('.tplan')));
      if (!full) return p.context().close();
      await shot(p, `${full}_1_vorher`); await p.click('#pTr'); await p.clock.runFor(1500); await p.waitForSelector('#pTr.on');
      await p.evaluate(() => { const f = window.__fake, r = f.ride; f.ride = (k, c, w) => { const h = Math.min(165, Math.round(85 + w * .4)); window.__hr = Math.max(window.__hr || 0, h); r(k, c, w, h); }; }); await ride(p, 2, { w: 1 });
      await p.click('#pStart'); await p.click('#tsGo'); await p.waitForSelector('#pTestEnd');
      let hot = 0, sec = 0; while (!(await p.$('.tres')) && sec < 2400) { await ride(p, 20, { max: 999 }); sec += 20; if (sec === 900) await shot(p, `${full}_2_laeuft`); hot = Math.max(hot, await p.evaluate(() => window.__hr)); }
      ok(`${name}: stopped by itself at the limit after ${(sec / 60).toFixed(0)} min, highest ${hot} bpm`, !!(await p.$('.tres')) && hot >= 140 && hot <= 147);
      ok(`${name}: result and cool-down`, /estimated FTP/.test(await p.textContent('.tres')) && await erg(p) < 80, (await p.textContent('.tres')).replace(/\s+/g, ' ').slice(0, 90) + ` · ${await erg(p)} W`); await shot(p, `${full}_3_gestoppt`); await p.context().close();
    };
    const go = async (p, view, sel) => { await p.goto(BASE + Q + view); await p.waitForSelector(sel); await p.locator(sel).first().scrollIntoViewIfNeeded(); };
    const easyPart = async () => {
      await easyFrom('laptop, History', async p => { await go(p, 'history', '#dTest'); await shot(p, 'laptop_history'); await p.click('#dTest'); await p.click('[data-wid=easy] a'); }, LAP, 'laptop');
      await easyFrom('laptop, Training', async p => { await go(p, 'training', '[data-wid=easy]'); const tc = await p.$eval('[data-wid=easy] a', e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]); ok('Training: the Start label is readable', tc[0] !== tc[1], tc.join(' on ')); await shot(p, 'laptop_training'); await p.click('[data-wid=easy] a'); });
      await easyFrom('laptop, route page', async p => { await go(p, 'detail&id=demo', '#workSel'); ok('route page: the tests under one heading, easy first', (await p.$$eval('#workSel optgroup[label="Fitness test"] option', o => o.map(x => x.value))).join() === 'easy,ramp,ftp20');
        await p.selectOption('#workSel', 'easy'); ok('route page: a test cannot be customised', !(await p.isVisible('#wCustom'))); await shot(p, 'laptop_strecke'); await p.click('#rideBtn'); });
      await easyFrom('phone, Workouts', async p => { await p.goto(`${BASE}/workouts.html`); await p.waitForSelector('#wk-ride .wkr'); await p.click('#wk-ride .wkr:has-text("Easy test")'); await p.clock.runFor(500); await shot(p, 'handy_workouts'); if (await p.$('#wkSheet')) await p.click('#wkSheet a[href*="workout=easy"]'); }, { width: 412, height: 915 }, 'handy');
    };
    // ---- the tests to the limit: asked first, then a way out ----
    const limitPart = async () => {
      const p = await phone(false, LAP); await p.goto(`${BASE}/pure.html`); await set(p, DAD);
      const none = async () => { await wait(400); return !(await p.$('#hWork')) && !/pure/.test(p.url()); };
      for (const id of ['ramp', 'ftp20']) { await go(p, 'training', `[data-go=${id}]`); await p.click(`[data-go=${id}]`); await p.waitForSelector('.mwask'); ok(`${id}: asks first, says it does not stop at a heart rate`, /to your limit/.test(await p.textContent('.mwask')) && /does not stop at a heart rate/.test(await p.textContent('.mwask')));
        if (id === 'ramp') await shot(p, 'laptop_nachfrage'); await p.keyboard.press('Escape'); ok(`${id}: Escape starts nothing`, await none()); }
      await go(p, 'training', '[data-go=ramp]'); await p.click('[data-go=ramp]'); await p.click('.mwask [data-k="0"]'); await p.waitForURL(/pure\.html\?workout=easy/); ok('ramp: "Easy test instead" opens the easy test', true);
      await go(p, 'detail&id=demo', '#workSel'); await p.selectOption('#workSel', 'ramp'); await p.click('#rideBtn'); await p.waitForSelector('.mwask'); await p.click('.mwask [data-k="1"]'); await p.waitForFunction(() => /strap needed/.test(document.querySelector('.mwask')?.textContent)); await p.click('.mwask [data-k="0"]');
      await p.waitForSelector('#hWork', { state: 'attached', timeout: 40000 }); await p.waitForFunction(() => /your limit/.test(document.querySelector('#hWOf').textContent), null, { timeout: 30000 }); ok('ramp: the ride says "to your limit"', true);
      const S = () => p.evaluate(() => ({ t: window.__ride.wNow.target, lbl: document.querySelector('#hWStep').textContent, btn: document.querySelector('#hWNextBtn').textContent }));
      ok('warm-up: the button is Next step', /Next step/.test((await S()).btn)); await p.click('#hWNextBtn'); await wait(700); await p.click('#hWStop'); ok('End offers "Cool down now"', await p.isVisible('#hWCool')); const s1 = await S(); ok('ramp step: the button is End test', s1.lbl === 'Step 1' && /End test/.test(s1.btn), JSON.stringify(s1)); await shot(p, 'laptop_rampe'); await p.click('#hWNo');
      await p.evaluate(() => { const t = window.__ride.state.trainer, f = t.setPower.bind(t); t.setPower = x => { window.__sp?.push(x); return f(x); }; document.querySelector('#hWNextBtn').addEventListener('click', () => { window.__sp = []; }, true); });
      await p.click('#hWNextBtn'); await wait(900); const s2 = await S(), mx = await p.evaluate(() => Math.max(...window.__sp)); ok('End test: straight to the cool-down, no harder watts on the way', s2.lbl === 'Cool-down' && mx <= s2.t + 2, `${JSON.stringify(s2)} highest ${mx} W`); await shot(p, 'laptop_ausfahren');
      // the workout goes, the ride stays: from End and from the pause menu; − goes down to 30 W; one ride is saved with all of it
      await go(p, 'detail&id=demo', '#workSel'); await p.selectOption('#workSel', 'ramp'); await p.click('#rideBtn'); /* the demo road: Training starts on the 3D Coast Road, too slow without a graphics card */ await p.click('.mwask [data-k="1"]'); await p.waitForFunction(() => /strap needed/.test(document.querySelector('.mwask')?.textContent)); await p.click('.mwask [data-k="0"]'); await p.waitForSelector('#hWork', { state: 'attached', timeout: 40000 }); await p.waitForFunction(() => window.__ride?.elapsed > 1, null, { timeout: 30000 });
      await p.evaluate(() => { const r = window.__ride; r.state.trainer.device = { name: 'Fake', gatt: { connected: true, disconnect() {} } }; r.state.trainer.lastData = 1e12; r.state.trainer.data = { power: 120, cadence: 85, hr: 110 }; window.__tl = setInterval(() => { r.state.trainer.lastData = performance.now(); }, 200); });
      await wait(1200); await p.evaluate(() => { const r = window.__ride; r._wRun.i = 14; r._wRun.t0 = r._wClock(); r._wRun.durs = Array(14).fill(0); r._wRun.same = false; }); await wait(500);
      const t0 = (await S()).t; for (let i = 0; i < 60; i++) await p.click('#hWAdj [data-wa="-5"]'); await wait(200); const lo = await p.evaluate(() => [window.__ride.wNow.target, window.__ride.wAdj]); ok('− takes the ramp step below −150 W, down to 30 W', t0 === 207 && lo[0] === 30 && lo[1] === -177, `${t0} W → ${lo[0]} W (${lo[1]} W)`); await shot(p, 'laptop_minus');
      await p.evaluate(() => { window.__ride.state.trainer.lastData = 0; clearInterval(window.__tl); }); await p.keyboard.press('ArrowDown'); ok('an arrow key while the trainer is lost does not spoil the ride', !(await p.evaluate(() => window.__ride.keyPower)));
      await p.evaluate(() => { const r = window.__ride; window.__tl = setInterval(() => { r.state.trainer.lastData = performance.now(); }, 200); });
      await p.click('#hWStop'); await p.click('#hWFree'); await wait(600); const f1 = await p.evaluate(() => ({ w: window.__ride.workout, n: window.__ride.samples.length, run: window.__ride.running, bar: !!document.querySelector('#hWork') })); ok('Stop workout: no workout, the ride runs on', f1.w === null && f1.run && !f1.bar, JSON.stringify(f1)); await shot(p, 'laptop_frei_weiter');
      await wait(3000); ok('… and is still recorded', await p.evaluate(() => window.__ride.samples.length) >= f1.n + 2);
      await p.evaluate(async () => { const m = await import('/js/ridesetup.js'), W = await import('/js/workouts.js'); m.setWorkout(window.__ride, W.workoutById('rec30')); }); await p.waitForSelector('#hWork', { state: 'attached' }); await p.keyboard.press('Space'); await p.waitForSelector('#pWStop'); await shot(p, 'laptop_pause'); await p.click('#pWStop'); await wait(500); ok('pause menu: Stop workout, the ride runs on', await p.evaluate(() => !window.__ride.workout && !window.__ride.paused && !document.querySelector('#hWork')));
      await p.keyboard.press('Space'); await p.waitForSelector('#pEnd'); ok('pause menu: no Stop workout without a workout', !(await p.$('#pWStop')));
      await p.evaluate(() => { window.__ride.elapsed = Math.max(31, window.__ride.elapsed); }); await p.click('#pEnd'); await p.click('#pSave'); await p.waitForSelector('.finish'); const rec = await p.evaluate(async () => { const { db } = await import('/js/db.js'); return (await db.all('rides')).sort((a, b) => b.date - a.date)[0]; }); ok('one saved ride with the part after the workout', rec.samples.length >= f1.n + 2, `${rec.workout} · ${rec.samples.length} s`);
      await p.goto('about:blank'); await go(p, 'training', '[data-go=rec30]'); await p.click('[data-go=rec30]'); await p.waitForSelector('#hWork', { state: 'attached', timeout: 40000 }); ok('a normal workout starts without a question', !(await p.$('.mwask')));
    };
    const guard = (n, f) => f().catch(e => { fail++; console.log(`FAIL ${n}:`, e.message.slice(0, 500)); });
    await Promise.all([guard('easy', easyPart), guard('limit', limitPart)]);
    ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
  } catch (e) { fail++; console.log('FAIL', e.message.slice(0, 600)); }
  finally { await browser?.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); }
  console.log(`${pass} ok, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
