// No fitness test without a live heart rate (owner 30.12.: "der Test darf nicht starten, wenn man keinen Pulsfrequenzsensor hat. Sonst ist ja viel zu gefährlich"):
// node tools/testheart-ui.cjs, needs Playwright (NODE_PATH=$(npm root -g)). SHOTS=<dir>. Every way into a test, on the phone page and in the laptop ride,
// with no strap, with a strap that is not worn, with a strap lost in the pause; normal workouts start as before.
const { chromium } = require('playwright'), { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os'), STRAP = require('./fakestrap.js');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '';
const FAKE = fs.readFileSync(path.join(__dirname, 'indoortest-ui.cjs'), 'utf8').match(/function fakeBluetooth[\s\S]*?\n}\n/)[0];
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let pass = 0, fail = 0; const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${i !== '' ? ' · ' + i : ''}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const PORT = await freePort(), BASE = `http://localhost:${PORT}`, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-th-'));
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' }); let browser; const errs = [];
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/index.html`); break; } catch { await wait(100); } }
    if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); browser = await chromium.launch();
    const DAD = { riderKg: 100, ftp: 180, ftpSrc: 'entered', hrMax: 165, profileDone: true };
    const open = async vp => { const c = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: vp.width < 600, hasTouch: vp.width < 600, serviceWorkers: 'block' });
      await c.addInitScript(`(${FAKE})({ getDevices: false }); ${STRAP} navigator.getGamepads = undefined;`); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
      await p.goto(`${BASE}/pure.html`); await p.evaluate(async s => { const { db } = await import('/js/db.js'); await db.kvSet('settings', s); await db.kvDel('pureDraft'); }, DAD); return p; };
    const shot = (p, n) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png') });
    const lbl = p => p.textContent('#pStart'), bpm = (p, v) => p.evaluate(v => { window.__strap.bpm = v; }, v), running = async p => !!(await p.$('#pPause'));
    const label = (p, t, ms = 12000) => p.waitForFunction(t => document.querySelector('#pStart')?.textContent === t, t, { timeout: ms }).then(() => true, () => false);

    const phone = async () => {
      const p = await open({ width: 390, height: 844 });
      for (const id of ['easy', 'ramp', 'ftp20']) {
        await p.goto(`${BASE}/pure.html?workout=${id}`); await p.waitForSelector('.tplan'); if (id === 'easy') ok('easy: the watts come from the FTP of the account (45 % of 180)', /Expected FTP\s*180 W/.test(await p.textContent('.pmode')) && /Start 81 W/.test(await p.textContent('.tplan')));
        ok(`${id}: without a strap the button offers the strap`, await lbl(p) === 'Connect heart rate strap'); await shot(p, `handy_${id}_ohne_puls`);
        await p.keyboard.press('Space'); await wait(200); ok(`${id}: the keyboard does not start it either`, !(await running(p)) && !(await p.$('.tsafe')) && !!(await p.$('.psheet'))); await p.click('#sDone');
        await p.click('#pTr'); await p.waitForSelector('#pTr.on'); ok(`${id}: a trainer alone is not enough`, await lbl(p) === 'Connect heart rate strap');
        await p.click('#pStart'); ok(`${id}: one tap connects; a strap that is not worn does not start it`, await label(p, 'Waiting for heart rate …')); await p.click('#pStart'); await wait(200); ok(`${id}: … not even with another tap`, !(await running(p)) && !(await p.$('.tsafe'))); if (await p.$('#sDone')) await p.click('#sDone');
        await bpm(p, 82); ok(`${id}: the first beats: Start test`, await label(p, 'Start test')); if (id === 'easy') await shot(p, 'handy_easy_mit_puls');
        await p.click('#pStart'); if (await p.$('#tsGo')) await p.click('#tsGo'); await wait(300); ok(`${id}: runs`, await running(p) && !!(await p.$('#pTestEnd')));
        if (id === 'ramp') { await p.click('#pPause'); ok('pause with a heart rate: Resume', await lbl(p) === 'Resume'); await p.evaluate(() => window.__strap.off()); ok('strap lost in the pause: no way on without it', await label(p, 'Connect strap')); await shot(p, 'handy_pause_ohne_puls');
          ok('… but End test and Finish are there', !!(await p.$('#pTestEnd')) && !!(await p.$('#pEnd'))); await p.click('#pTestEnd'); await p.click('#teEnd'); ok('End test in the pause: ride on freely', await label(p, 'Resume')); await p.click('#pStart'); await wait(300); ok('… the ride runs on', await running(p)); }
        await p.evaluate(async () => { window.onbeforeunload = null; const { db } = await import('/js/db.js'); await db.kvDel('pureDraft'); }); await p.goto('about:blank'); await p.goto(`${BASE}/pure.html`); await p.evaluate(async () => { const { db } = await import('/js/db.js'); await db.kvDel('pureDraft'); });
      }
      // a test chosen in the middle of a ride
      await p.goto(`${BASE}/pure.html?workout=vo2_5x3`); await p.waitForSelector('#pWork'); ok('a normal workout starts as before', await lbl(p) === 'Start'); await p.click('#pTr'); await p.waitForSelector('#pTr.on'); await p.click('#pStart'); await wait(400); ok('… without a strap', await running(p));
      await p.selectOption('#pWork', 'easy'); await wait(300); ok('test chosen while riding: it waits, no strap no start', !(await running(p)) && await lbl(p) === 'Connect strap'); await p.keyboard.press('Space'); await wait(200); ok('… the keyboard does not start it', !(await running(p))); await p.click('#sDone');
      await bpm(p, 90); await p.click('#pStart'); await label(p, 'Start test'); await p.click('#pStart'); if (await p.$('#tsGo')) await p.click('#tsGo'); await wait(6500); ok('… with the strap it runs and does not stop at once', await running(p) && !!(await p.$('#pTestEnd')) && !(await p.$('.tres')));
      // the strap dies while the easy test runs: it ends by itself
      await p.evaluate(() => window.__strap.off()); await p.waitForFunction(() => !document.querySelector('#pTestEnd'), null, { timeout: 40000 }).then(() => ok('easy: strap lost while riding, the test ends by itself', true), () => ok('easy: strap lost while riding, the test ends by itself', false));
      await p.context().close();
    };
    const laptop = async () => {
      const p = await open({ width: 1366, height: 768 }), Q = '/?desktop&noprofile&demo&laptest&view=';
      const go = async id => { await p.goto('about:blank'); await p.goto(BASE + Q + 'detail&id=demo'); await p.waitForSelector('#workSel'); await p.selectOption('#workSel', id); await p.click('#rideBtn'); };
      const none = async () => { await wait(500); return !(await p.$('.hud-top')); }, inRide = () => p.waitForFunction(() => window.__ride?.running, null, { timeout: 60000 });
      for (const id of ['ramp', 'ftp20']) { await go(id); await p.click('.mwask [data-k="1"]'); await p.waitForFunction(() => /strap needed/.test(document.querySelector('.mwask')?.textContent)); ok(`laptop ${id}: asks for the strap before the start`, true); if (id === 'ramp') await shot(p, 'laptop_gurt_noetig');
        await p.click('.mwask [data-k="1"]'); ok(`laptop ${id}: Cancel starts nothing`, await none()); }
      await go('ramp'); await p.click('.mwask [data-k="1"]'); await p.waitForFunction(() => /strap needed/.test(document.querySelector('.mwask')?.textContent)); await p.click('.mwask [data-k="0"]'); await wait(9500); ok('laptop: a strap that is not worn starts nothing', await none());
      await bpm(p, 84); await wait(1200); await p.click('#rideBtn'); await p.click('.mwask [data-k="1"]'); await inRide(); ok('laptop: with a heart rate the ramp test starts', await p.evaluate(() => window.__ride.workout?.id) === 'ramp');
      const st = () => p.evaluate(() => ({ paused: window.__ride.paused, w: window.__ride.workout?.id || null, m: window.__ride._menu }));
      await p.keyboard.press('Space'); await p.evaluate(() => window.__strap.off()); await wait(300); await p.keyboard.press('Space'); await wait(300); let s = await st(); ok('laptop: strap lost in the pause, the test does not go on: Devices', s.paused && s.m === 'devices', JSON.stringify(s)); await wait(400); await shot(p, 'laptop_pause_ohne_puls');
      await p.click('#mBack'); await p.click('#pWStop'); await wait(300); s = await st(); ok('laptop: Stop workout, the ride goes on', !s.paused && !s.w, JSON.stringify(s));
      await p.keyboard.press('Space'); await p.click('#pSetup'); await p.click('.rsw [data-w=ftp20]'); await wait(300); s = await st(); ok('laptop: a test chosen in the ride needs the strap: Devices', s.paused && !s.w && s.m === 'devices', JSON.stringify(s));
      await p.click('#mBack'); await p.click('.rsw [data-w=vo2_5x3]'); await p.click('#raGo'); await wait(300); s = await st(); ok('laptop: a normal workout goes without a strap', !s.paused && s.w === 'vo2_5x3', JSON.stringify(s));
      await p.keyboard.press('Space'); await p.click('#pDev'); await p.click('#dvHr').catch(() => {}); await bpm(p, 95); await wait(1500); await p.click('#mBack'); await p.click('#pSetup'); await p.click('.rsw [data-w=ramp]'); await p.click('#raGo'); await wait(300); s = await st(); ok('laptop: with the strap the test starts in the ride', !s.paused && s.w === 'ramp', JSON.stringify(s));
      await p.context().close();
    };
    const guard = (n, f) => f().catch(async e => { fail++; console.log(`FAIL ${n}:`, e.message.slice(0, 500)); if (SHOTS) for (const c of browser.contexts()) for (const q of c.pages()) await q.screenshot({ path: path.join(SHOTS, 'fail.png') }).catch(() => {}); }); await Promise.all([guard('phone', phone), guard('laptop', laptop)]); ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
  } catch (e) { fail++; console.log('FAIL', e.message.slice(0, 600)); } finally { await browser?.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); }
  console.log(`${pass} ok, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
