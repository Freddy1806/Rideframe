// 27.12.: a workout without a route (start page, Training switch, picker before and during the ride) and the phone's display (clock, ride
// numbers) next to the laptop, for the Indoor page. Fake trainer, no hardware, no 3D: node tools/puredisplay-ui.cjs (SHOTS=<dir>)
const { chromium } = require('playwright'), { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '';
const src = fs.readFileSync(path.join(__dirname, 'ridefree-ui.cjs'), 'utf8'), fake = src.slice(src.indexOf('function fakeBluetooth'), src.indexOf('const freePort')); // the same fake trainer and strap
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let pass = 0, fail = 0; const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${i !== '' ? ' · ' + i : ''}`); }, wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const PORT = await freePort(), BASE = `http://localhost:${PORT}`, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-pd-'));
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, RF_DATA: DATA, RIDEFRAME_DATA: DATA }, stdio: 'ignore' }); let b;
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/index.html'); break; } catch { await wait(100); } }
    b = await chromium.launch(); const errs = [];
    const dc = await b.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' }); await dc.addInitScript(`(${fake.trim()})({ getDevices: false })`);
    const D = await dc.newPage(); D.on('pageerror', e => errs.push('laptop: ' + e.message)); D.on('dialog', d => d.accept());
    const P = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage(); P.on('pageerror', e => errs.push('phone: ' + e.message));
    const shot = (p, n) => SHOTS ? p.screenshot({ path: path.join(SHOTS, n + '.png') }) : null; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
    const txt = (p, s) => p.textContent(s).then(t => t.trim());
    await D.goto(BASE + '/?desktop&noprofile'); await D.waitForSelector('#freeWork', { timeout: 20000 }); await wait(1500); await shot(D, '1_start');
    ok('start page: both ways without a route in sight', await D.evaluate(() => ['#freeRide', '#freeWork'].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })));
    await D.waitForFunction(() => /^\d{6}$/.test(window.__remote?.session?.code || ''), null, { timeout: 15000 }); const code = await D.evaluate(() => window.__remote.session.code);
    await P.goto(BASE + '/remote.html'); await P.fill('#rCode', code); await P.dispatchEvent('#rCode', 'input'); await P.waitForSelector('#rPad:not([hidden])', { timeout: 8000 });
    await D.click('.tab[data-view="training"]'); await D.waitForSelector('[data-nr="1"]'); await D.click('[data-nr="1"]'); await shot(D, '2_training');
    await D.click('[data-go="vo2_5x5"]'); await D.waitForSelector('#fWork', { timeout: 10000 });
    ok('Training, without a route: the workout on the Indoor page', /free/.test(D.url()) && /5 × 5/.test(await txt(D, '.psens:has(#fWork)')), await txt(D, '.psens:has(#fWork)'));
    await D.goto(BASE + '/?desktop&noprofile'); await D.click('#freeWork'); await D.waitForSelector('[data-w="vo2_5x5"]', { timeout: 10000 }); await wait(400); await shot(D, '3_picker');
    await D.click('[data-w=""]'); ok('No workout: ride free', /None/.test(await txt(D, '.psens:has(#fWork)')));
    await D.click('#fWork'); await D.click('[data-w="vo2_5x5"]'); await D.click('#fTr'); await D.waitForFunction(() => !document.querySelector('#fTr')); await shot(D, '4_ready');
    await P.waitForFunction(() => /Ready/.test(document.querySelector('#rCtx')?.textContent), null, { timeout: 15000 }).catch(() => {}); await shot(P, '5_phone_ready');
    ok('phone: Ready with Start', /Ready/.test(await txt(P, '#rCtx')) && await txt(P, '#rResume') === 'Start');
    await D.evaluate(() => { setInterval(() => { try { window.__fake.ride(28, 87, 143); } catch {} }, 250); });
    await P.click('#rResume'); await D.waitForSelector('#pPause', { timeout: 5000 }); await wait(4000);
    ok('started from the phone, ERG watts sent', (await D.evaluate(() => window.__fake.ergs())).some(w => w > 50), JSON.stringify(await D.evaluate(() => window.__fake.ergs().slice(-3))));
    const g = await P.evaluate(() => ({ clock: document.querySelector('#rBig').textContent, vis: !document.querySelector('#rDisp').hidden, f: Object.fromEntries([...document.querySelectorAll('.rdv')].map(e => [e.dataset.f, e.querySelector('b').textContent])), wo: document.querySelector('#rDwo').textContent, ow: document.documentElement.scrollWidth - innerWidth, oh: document.documentElement.scrollHeight - innerHeight }));
    ok('phone display: clock, watts, cadence, distance, time, step', g.vis && /^\d\d:\d\d$/.test(g.clock) && /14\d/.test(g.f.pow) && /87/.test(g.f.cad) && !!g.f.dist && !!g.f.time && / W/.test(g.wo), JSON.stringify(g)); ok('fits without scrolling', g.ow <= 0 && g.oh <= 0);
    await shot(P, '6_phone_display');
    for (const [w, h] of [[320, 568], [360, 740], [844, 390]]) { await P.setViewportSize({ width: w, height: h }); await wait(400); const o = await P.evaluate(() => ({ ow: document.documentElement.scrollWidth - innerWidth, oh: document.documentElement.scrollHeight - innerHeight, cut: [...document.querySelectorAll('.rdv b')].filter(e => e.scrollWidth > e.parentElement.clientWidth - 14 || e.getBoundingClientRect().left + e.scrollWidth > e.parentElement.getBoundingClientRect().right).length + (document.querySelector('#rBig').scrollWidth > document.querySelector('#rBig').clientWidth ? 1 : 0) })); ok(`display ${w}×${h}`, o.ow <= 0 && o.oh <= 0 && !o.cut, JSON.stringify(o)); await shot(P, `7_phone_${w}`); }
    await P.setViewportSize({ width: 390, height: 844 }); await P.click('[data-v="keys"]'); await wait(300); await shot(P, '8_phone_controls');
    ok('controls: pause, lap, next step only', (await P.evaluate(() => [...document.querySelectorAll('#rRide .rcmds .rc')].filter(e => e.getBoundingClientRect().height).map(e => e.dataset.cmd).join())) === 'pause,lap,wnext');
    const s0 = await D.evaluate(() => document.querySelector('#pStep').textContent); await P.click('#rRide [data-cmd="wnext"]'); await wait(1500); ok('next step from the phone', await D.evaluate(() => document.querySelector('#pStep').textContent) !== s0);
    await P.click('#rRide [data-cmd="pause"]'); await D.waitForSelector('#pEnd', { timeout: 5000 }); ok('pause from the phone', true);
    await D.click('#pStart'); await D.click('[data-m="grade"]'); await wait(500); ok('from the workout to free riding in the same ride', /Grade/.test(await txt(D, '#pTarget'))); await shot(D, '9_free');
    await D.click('[data-m="work"]'); await D.selectOption('#pWork', 'ss_3x12').catch(() => {}); await wait(500); ok('another workout during the ride', await D.evaluate(() => !!document.querySelector('#pWsvg svg')));
    await D.click('#pPause'); await D.click('#pEnd'); await D.click('#eSave'); await D.waitForSelector('.pdone', { timeout: 6000 }); ok('saved', true);
    await P.goto(BASE + '/pure.html?demo&run'); await wait(1200); for (const w of [320, 390]) { await P.setViewportSize({ width: w, height: 740 }); await wait(300); await shot(P, 'a_indoor_' + w); ok(`Indoor on the phone ${w}: clock, nothing cut`, await P.evaluate(() => { const c = document.querySelector('#pClock').getBoundingClientRect(); return c.width > 20 && document.documentElement.scrollWidth <= innerWidth && document.querySelector('#pSetBtn').getBoundingClientRect().right <= innerWidth; })); }
    ok('no page errors', !errs.length, errs.join(' | '));
  } catch (e) { fail++; console.log('FAIL', e.message); } finally { await b?.close(); srv.kill(); }
  console.log(`${pass} ok, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
