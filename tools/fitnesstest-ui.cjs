// Fitness tests and "My numbers" on the phone (24.12.): node tools/fitnesstest-ui.cjs, needs Playwright (NODE_PATH=$(npm root -g)). SHOTS=<dir>.
// A fake FTMS trainer (tools/indoortest-ui.cjs) rides the ramp test to exhaustion and the 20-min test on a fast clock: watts asked for, the
// ramp ends by itself, the result, Apply, the saved ride; then the numbers on a second device with the same account (laptop page included).
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '';
const FAKE = fs.readFileSync(path.join(__dirname, 'indoortest-ui.cjs'), 'utf8').match(/function fakeBluetooth[\s\S]*?\n}\n/)[0];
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
      await c.addInitScript(`(${FAKE})({ getDevices: false }); navigator.getGamepads = undefined;
        __fake.ride = (kmh, rpm, w, hr) => { const b = new DataView(new ArrayBuffer(9)); b.setUint16(0, 0x244, true); b.setUint16(2, kmh * 100, true); b.setUint16(4, rpm * 2, true); b.setInt16(6, w, true); b.setUint8(8, hr || 100); __fake.trainer.chars['00002ad2-0000-1000-8000-00805f9b34fb'].emit([...new Uint8Array(b.buffer)]); };`); const p = await c.newPage(); if (clock) await p.clock.install({ time: new Date('2026-12-24T10:00:00') }); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
    const settings = p => p.evaluate(async () => { const { db } = await import('/js/db.js'); return db.kvGet('settings'); });
    const set = (p, s) => p.evaluate(async s => { const { db } = await import('/js/db.js'); await db.kvSet('settings', s); await db.kvDel('pureDraft'); }, s);
    const shot = (p, n, full) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: !!full });
    const erg = p => p.evaluate(() => window.__fake.ergs().at(-1));
    // rides sec seconds: mode 'hold' = the watts asked for up to max (then the legs stop), or fixed watts; one trainer message a second
    const ride = (p, sec, o) => p.evaluate(o => { window.__ride = o; if (!window.__rider) window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 250); /* 4 pictures a second are enough on the fast clock */ if (!window.__rider) window.__rider = setInterval(() => { const r = window.__ride, f = window.__fake; if (!r) return; const t = f.ergs().at(-1) || 0;
      const w = r.w ?? (t <= r.max ? t : 0); f.ride(w ? 30 : 0, w ? 88 : 0, w, Math.min(172, 80 + Math.round(w * .35))); }, 1000); }, o).then(() => p.clock.runFor(sec * 1000));

    const rampPart = async () => {
    // ---- ramp test: a rider without a real FTP (preset 250 W), 80 kg ----
    const p = await phone(true);
    await p.goto(`${BASE}/pure.html`); await set(p, { riderKg: 80, ftp: 250, hrMax: 150 });
    await p.goto(`${BASE}/pure.html?workout=ramp`); await p.waitForSelector('.tplan');
    ok('ramp: careful guess instead of the preset 250 W', /160 W/.test(await p.textContent('.pint')) && /Start 96 W/.test(await p.textContent('.tplan')) && /\+10 W/.test(await p.textContent('.tplan')), (await p.textContent('.tplan')).trim());
    ok('ramp: no intensity, intervals or builder buttons', !(await p.$('[data-i]')) && !(await p.$('[data-wa]')) && !(await p.$('#pWAdapt')));
    await p.click('[data-tb="10"]'); await p.click('[data-tb="10"]'); await p.click('[data-tb="10"]'); await p.click('[data-tb="10"]');
    ok('ramp: expected FTP adjustable', /200 W/.test(await p.textContent('.pint')) && /Start 120 W/.test(await p.textContent('.tplan')));
    await shot(p, '1_ramp_vorher');
    await p.click('#pTr'); await p.clock.runFor(1500); await p.waitForSelector('#pTr.on');
    await ride(p, 2, { w: 1 }); await p.click('#pStart'); ok('ramp: one-time health note before the first test', /doctor/.test(await p.textContent('.tsafe'))); await shot(p, '2_hinweis');
    await p.click('#tsGo'); await p.waitForSelector('#pTestEnd');
    ok('ramp: while testing only Pause and End test', !(await p.$('#pLap')) && !(await p.$('#pNext')) && !(await p.isVisible('.pseg')));
    await ride(p, 590, { max: 262 }); const w0 = await erg(p); await ride(p, 30, { max: 262 }); const w1 = await erg(p);
    ok('ramp: warm-up runs into step 1 without a jump', Math.abs(w0 - 120) <= 3 && w1 === 120, `${w0} → ${w1} W`);
    await p.click('#pTestEnd'); ok('ramp: ended too early asks first', /Too short/.test(await p.textContent('.psheet'))); await p.click('#teGo');
    await ride(p, 60, { max: 262 }); ok('ramp: next step +12 W', await erg(p) === 132, await erg(p) + ' W');
    await ride(p, 300, { max: 262 }); await shot(p, '3_ramp_laeuft');
    await p.evaluate(() => window.__fake.trainer.gatt.connected && (window.__ride = null)); await p.clock.runFor(15000);
    ok('ramp: a silent trainer does not end the test', !(await p.$('.tres')) && !!(await p.$('#pTestEnd')));
    await ride(p, 480, { max: 262 }); await p.waitForSelector('.tres');
    const res = await p.textContent('.tres'); ok('ramp: ends by itself when the legs stop, 75 % of the best minute', /new FTP/.test(res) && Math.abs(+res.match(/new FTP\s*(\d+)/)[1] - 189) <= 2, res.replace(/\s+/g, ' '));
    ok('ramp: the cool-down has started', (await erg(p)) <= 100, await erg(p) + ' W'); await shot(p, '4_ergebnis');
    await p.click('#teBack'); await p.clock.runFor(1500); ok('ramp: "Back to the test" goes on at the same step', !!(await p.$('#pTestEnd')) && await erg(p) > 260, await erg(p) + ' W');
    await ride(p, 45, { max: 262 }); await p.waitForSelector('.tres');
    ok('ramp: highest heart rate offered as max HR', /Max heart rate 150 → 1[67]\d bpm/.test(await p.textContent('.thr')), await p.textContent('.thr')); await p.click('[data-thr]'); await p.waitForFunction(() => !document.querySelector('[data-thr]'));
    await p.click('[data-tapply]'); await p.clock.runFor(500);
    let st = await settings(p); ok('ramp: Apply stores the FTP as a test', Math.abs(st.ftp - 189) <= 2 && st.ftpSrc === 'test' && st.numAt?.ftp > 0 && st.hrMax > 165, JSON.stringify([st.ftp, st.ftpSrc]));
    if (await p.$('.psheet')) await p.click('.psheet', { position: { x: 5, y: 5 } });
    await ride(p, 20, { w: 90 }); await p.click('#pPause'); await p.click('#pEnd'); ok('finish sheet shows the applied result', /FTP is now/.test(await p.textContent('.psheet')));
    await p.click('#eSave'); await p.waitForSelector('.pdone');
    const rec = await p.evaluate(async () => { const { db } = await import('/js/db.js'); return (await db.all('rides')).at(-1); });
    ok('saved ride carries the test', rec.ftpTest === st.ftp && rec.workoutId === 'ramp', JSON.stringify([rec.ftpTest, rec.workoutId]));
    ok('the page never wrote its old numbers back', (await settings(p)).ftp === st.ftp);

    };
    const freePart = async () => { // its own phone, so the parts run side by side
    const p = await phone(true); await p.goto(`${BASE}/pure.html`); await set(p, { riderKg: 80, ftp: 189, ftpSrc: 'entered', ftpSrcAt: 1 }); await p.evaluate(() => localStorage.setItem('rf_test_ok', '1')); const st = { ftp: 189 };
    // ---- 20-min test: free block with grade and gears, never the old FTP in ERG ----
    await p.goto(`${BASE}/pure.html?workout=ftp20`); await p.waitForSelector('.tplan'); await p.click('#pTr'); await p.clock.runFor(1500); await ride(p, 2, { w: 1 }); await p.click('#pStart'); await p.waitForSelector('#pTestEnd');
    ok('20 min: no health note once it was read', !(await p.$('.tsafe')));
    await ride(p, 1860 - 30, { max: 999 }); ok('20 min: ERG in the easy part before', !(await p.$('#pGear')) && await erg(p) < 110, await erg(p) + ' W');
    await ride(p, 60, { w: 220 });
    const tail = await p.evaluate(() => window.__fake.tw.slice(-3).map(b => b[0])); ok('20 min: the trainer is free, grade and gears are there', !!(await p.$('#pGear')) && !tail.includes(5), tail.join());
    await p.click('[data-sh="1"]'); await p.click('[data-d="0.5"]'); await p.clock.runFor(600); ok('20 min: grade goes to the trainer', await p.evaluate(() => window.__fake.grades().at(-1) > 0)); await shot(p, '5_20min_frei');
    await ride(p, 1170, { w: 220 }); await p.waitForSelector('.tres'); const r2 = await p.textContent('.tres'); ok('20 min: result 95 % of the block', /new FTP\s*20[89]/.test(r2), r2.replace(/\s+/g, ' '));
    await p.click('[data-tkeep]'); ok('20 min: Keep leaves the FTP', (await settings(p)).ftp === st.ftp);
    };
    const easyPart = async () => { // 61 years, 80 kg, no FTP, no max HR known
      const p = await phone(true); await p.goto(`${BASE}/pure.html`); await set(p, { riderKg: 80, ftp: 250 }); await p.goto(`${BASE}/pure.html?workout=easy`); await p.waitForSelector('.tplan');
      ok('easy: asks for a max heart rate or the year of birth', !!(await p.$('#tMax'))); await p.click('#tMax'); await p.fill('#dBorn', '1965'); ok('easy: max HR from the age', await p.getAttribute('#dMax', 'placeholder') === '165'); await p.click('#dOk'); await p.waitForFunction(() => /Stops at 140 bpm/.test(document.querySelector('.tplan')?.textContent));
      ok('easy: starts low and shows where it stops', /Start 72 W/.test(await p.textContent('.tplan')), await p.textContent('.tplan')); await shot(p, '9_schonend_vorher');
      await p.keyboard.press('Space'); ok('easy: no start without heart rate', /Heart rate strap/.test(await p.textContent('.psheet'))); await p.click('#sDone');
      await p.click('#pTr'); await p.clock.runFor(1500); await p.waitForSelector('#pTr.on'); await p.evaluate(() => { const f = window.__fake, r = f.ride; f.ride = (k, c, w) => r(k, c, w, Math.min(165, Math.round(85 + w * .45))); }); await ride(p, 2, { w: 1 });
      await p.click('#pStart'); ok('easy: beta blocker note', /beta blockers/.test(await p.textContent('.tsafe'))); await shot(p, '10_schonend_hinweis'); await p.click('#tsGo');
      await ride(p, 300 + 180 * 3 + 60, { max: 999 }); ok('easy: still running below the limit', !!(await p.$('#pTestEnd')), await erg(p) + ' W');
      await ride(p, 180, { max: 999 }); await p.waitForSelector('.tres'); const t = (await p.textContent('.tres')).replace(/\s+/g, ' '), w = +t.match(/estimated FTP\s*(\d+)/)[1], hi = +t.match(/Highest HR(\d+)/)[1];
      ok('easy: stops by itself at 85 %, FTP from the line', Math.abs(w - 133) <= 3 && hi >= 139 && hi <= 150 && !/Max heart rate/.test(t), t); await shot(p, '11_schonend_ergebnis');
      await p.click('[data-tapply]'); await p.clock.runFor(300); const st = await settings(p); ok('easy: Apply, marked as an easy test', st.ftp === w && st.ftpSrc === 'easy', JSON.stringify([st.ftp, st.ftpSrc]));
    };
    const numbersPart = async () => { let st;

    // ---- My numbers: one sheet, valid on every device of the account ----
    const a = await phone(false), name = 'ft' + Date.now().toString(36);
    await a.goto(`${BASE}/profil.html`);
    const tok = await a.evaluate(async name => { const r = await fetch('/api/account/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, password: 'secret-pass-1', email: name + '@example.org' }) }); const j = await r.json(); return j.token || JSON.stringify(j); }, name);
    const login = p => p.evaluate(([name, token]) => localStorage.setItem('rf_account', JSON.stringify({ name, token })), [name, tok]);
    await login(a); await set(a, { riderKg: 80, ftp: 240, profileDone: true });
    await a.evaluate(async () => { const { db } = await import('/js/db.js'); const s = [...Array(700)].map((_, i) => [i + 1, i * 8, 180, 30, 90, i > 300 && i < 320 ? 181 : 150]); await db.put('rides', { id: 'r1', routeId: 'pure', date: Date.now() - 3 * 864e5, duration: 700, distance: 5600, samples: s, workoutId: 'ramp', ftpTest: 240 }); });
    await a.goto(`${BASE}/workouts.html`); await a.goto(`${BASE}/profil.html#numbers`); await a.waitForSelector('#fDataSheet .prow2');
    ok('My numbers opens from the link, max HR measured from the rides', /Measured 181/.test(await a.textContent('#dMaxS')));
    await a.fill('#dMax', '175'); ok('typed below a held value: suggestion', /held 181/.test(await a.textContent('#dSug')) && await a.isVisible('#dUse')); await shot(a, '6_my_numbers');
    await a.fill('#dMax', '999'); await a.click('#dOk'); ok('an impossible value is refused', await a.isVisible('#fDataSheet') && /120 to 230/.test(await a.textContent('#dMaxS')));
    await a.fill('#dMax', '180'); ok('zones follow while typing', /162–180/.test(await a.textContent('#dHz')) && /216–251/.test(await a.textContent('#dPz')), (await a.textContent('#dHz')).replace(/\s+/g, ' ')); await a.fill('#dFtp', '245'); await a.click('#dOk'); await a.waitForSelector('#fDataSheet', { state: 'detached' });
    ok('profile shows them', /245/.test(await a.textContent('.fkeys')) && /180/.test(await a.textContent('.fkeys'))); await wait(600); await shot(a, '7_profil');
    const b = await phone(false); await b.goto(`${BASE}/profil.html`); await login(b); await set(b, { riderKg: 70, ftp: 200, theme: 'light' }); await b.goto(`${BASE}/pure.html`);
    for (let i = 0; i < 60 && (await settings(b))?.hrMax !== 180; i++) await wait(100);
    st = await settings(b); ok('second phone: FTP and max HR arrive, its own look stays', st.ftp === 245 && st.hrMax === 180 && st.theme === 'light', JSON.stringify([st.ftp, st.hrMax, st.theme]));
    await b.click('#pSetBtn'); ok('Indoor settings: one row instead of own FTP and weight fields', !(await b.$('#sFtp')) && /245 W · max HR 180/.test(await b.textContent('#sNum'))); await b.click('#sNum'); await b.waitForSelector('#fDataSheet'); ok('My numbers opens inside the Indoor page', /pure\.html/.test(b.url())); await b.click('#dX');
    const d = await phone(false, { width: 1280, height: 800 }); await d.goto(`${BASE}/profil.html`); await login(d); await d.goto(`${BASE}/?desktop&view=settings`); await d.waitForFunction(() => document.querySelector('#accPill .t')?.textContent.startsWith('ft'), null, { timeout: 20000 });
    if (!(await d.$('#hrMax'))) await d.evaluate(async () => (await import('/js/app.js')).go('settings')); await d.waitForSelector('#hrMax', { state: 'attached', timeout: 8000 });
    ok('laptop: Rider settings show the same values', await d.inputValue('#hrMax input') === '180' && await d.inputValue('#ftp input') === '245'); 
    await d.evaluate(() => { const i = document.querySelector('#hrMax input'); i.value = '183'; i.onchange(); }); await wait(2500);
    await b.goto(`${BASE}/profil.html`); await b.waitForFunction(() => /183/.test(document.querySelector('.fkeys')?.textContent), null, { timeout: 8000 }).catch(() => {});
    ok('changed on the laptop: the phone has it', /183/.test(await b.textContent('.fkeys')) && /245/.test(await b.textContent('.fkeys')), (await b.textContent('.fkeys')).replace(/\s+/g, ' '));
    await b.goto(`${BASE}/workouts.html`); await b.waitForSelector('#wk-ride .wkr'); ok('Workouts: the three tests in sight', await b.locator('#wk-ride .wkr:has-text("test (FTP)")').count() === 3); await shot(b, '8_workouts');
    await b.setViewportSize({ width: 320, height: 640 }); await b.goto(`${BASE}/profil.html#numbers`); await b.waitForSelector('#fDataSheet'); ok('320 px: nothing sideways', await b.evaluate(() => { const x = document.querySelector('.psheetin'); return x.scrollWidth <= x.clientWidth; }));
    };
    const guard = (n, f) => f().catch(e => { fail++; console.log(`FAIL ${n}:`, e.message.slice(0, 500)); });
    await Promise.all([guard('ramp', rampPart), guard('20 min', freePart), guard('easy', easyPart), guard('numbers', numbersPart)]);
    ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
  } catch (e) { fail++; console.log('FAIL', e.message.slice(0, 600)); }
  finally { await browser?.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); }
  console.log(`${pass} ok, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
