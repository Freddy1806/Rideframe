// The one Strava choice at the end of a ride (owner 27.12., js/stravaup.js stravaChoice): laptop, indoor, outdoor, strength, quick entry and
// "+ Add activity". Nothing goes to Strava unless the switch is on when the rider saves, Strava's login only opens from "Connect Strava",
// the choice is remembered. Strava's API is answered here. NODE_PATH=$(npm root -g) node tools/stravafinish-ui.cjs [SHOTS=<dir>]
const { chromium } = require('playwright'), { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '';
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let bad = 0; const errs = [], ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' · ' + x : ''}`); };
(async () => {
  const PORT = await freePort(), BASE = `http://localhost:${PORT}`, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-sf-'));
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), UE_PORT: String(await freePort()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  const browser = await chromium.launch(), shot = (p, n) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png') });
  /** a browser of its own; st.connected = what Strava's status says; st.up / st.opened = uploads and windows (the login or an activity) */
  const make = async (o, connected, settings) => {
    const c = await browser.newContext({ serviceWorkers: 'block', ...o }), st = { connected, up: 0, act: 0, opened: [] };
    await c.addInitScript(() => { navigator.getGamepads = undefined; const w = window.open; window.open = (u, ...a) => { (window.__opened ||= []).push(String(u)); return /api\/strava\/connect/.test(u) ? { closed: false } : null; }; });
    await c.route('**/api/strava/**', r => { const p = new URL(r.request().url()).pathname, j = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
      if (p.endsWith('/status')) return j({ configured: true, connected: st.connected, canImport: false }); // canImport false: no background import here
      if (/claim/.test(p)) { st.connected = true; return j({ key: 'k'.repeat(48) }); }
      if (p.endsWith('/upload')) { st.up++; return j({ id: 1 }); } if (/upload\/1/.test(p)) return j({ activity_id: 42 });
      if (p.endsWith('/activity')) { st.act++; return j({ id: 43 }); } return j({}); });
    const p = await c.newPage(); p.on('pageerror', e => /_leaflet_pos/.test(e.message) || errs.push(e.message)); // the outdoor map leaving mid-animation: older than this
    p.on('dialog', d => d.accept()); p.setDefaultTimeout(15000);
    await p.goto(BASE + '/reset.html'); await p.evaluate(async s => { const { db } = await import('/js/db.js'); await db.kvSet('settings', { riderKg: 75, ftp: 200, hrMax: 185, ...s }); }, settings || {});
    return { p, st, opened: () => p.evaluate(() => window.__opened || []), saved: () => p.evaluate(async () => (await (await import('/js/db.js')).db.kvGet('settings')).stravaUp), rides: () => p.evaluate(async () => (await (await import('/js/db.js')).db.all('rides')).map(r => r.strava || '')) };
  };
  const PH = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, narrow = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const until = async f => { for (let i = 0; i < 60 && !(await f()); i++) await new Promise(r => setTimeout(r, 100)); return f(); };
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/index.html`); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
    { // indoor on the phone
      const X = await make(PH, true), { p, st } = X, go = async () => { await p.goto(BASE + '/pure.html'); await p.click('#pStart'); await p.waitForTimeout(1500); await p.click('#pPause'); await p.click('#pEnd'); await p.waitForSelector('#stvUp'); };
      await go(); ok('indoor: one switch, off without a choice before; Save is one button', !(await p.isChecked('#stvUp')) && (await p.textContent('#eSave')).trim() === 'Save' && !(await p.$('#eStrava'))); await shot(p, 'indoor_finish'); ok('indoor: fits 390 px', await narrow(p));
      await p.click('#eSave'); await p.waitForSelector('.pdone'); await p.waitForTimeout(500); ok('indoor, off: saved, no upload, nothing opened', st.up === 0 && (await X.opened()).length === 0 && (await X.rides()).length === 1);
      await go(); await p.check('#stvUp'); await p.waitForTimeout(200); ok('the choice is remembered', (await X.saved())?.on === true); ok('switching it on uploads nothing yet', st.up === 0); await p.click('#eSave'); await p.waitForSelector('.pdone');
      ok('indoor, on: uploaded, the page says so, Strava is not opened', await until(async () => /On Strava ✓/.test(await p.textContent('#pStv'))) && st.up === 1 && (await X.opened()).length === 0); await shot(p, 'indoor_done');
      ok('the ride knows its activity', (await X.rides()).filter(u => /42$/.test(u)).length === 1);
      await go(); ok('next ride: on as last time', await p.isChecked('#stvUp')); await p.uncheck('#stvUp'); await p.click('#eSave'); await p.waitForSelector('.pdone'); await p.waitForTimeout(400); ok('off again: not uploaded', st.up === 1);
      // later from the ride's entry
      await p.goto(BASE + '/aktivitaeten.html'); await p.waitForSelector('[data-act]'); await p.click('[data-act]'); await p.click('#dStrava'); ok('later from its entry: uploaded', await until(async () => st.up === 2 && !(await p.$('#dStrava')))); await p.context().close();
    }
    { // indoor, uploaded automatically before 27.12.
      const { p } = await make(PH, true, { autoStrava: true }); await p.goto(BASE + '/pure.html'); await p.click('#pStart'); await p.waitForTimeout(1500); await p.click('#pPause'); await p.click('#pEnd'); await p.waitForSelector('#stvUp'); ok('"upload automatically" before: the switch starts on', await p.isChecked('#stvUp'));
      await p.goto(BASE + '/handy.html'); await p.evaluate(() => { location.hash = '#settings'; }); await p.waitForSelector('#tConn'); ok('phone settings: no second home for it', !(await p.$('#tSt')) && !/Upload automatically/.test(await p.textContent('.psheet'))); await p.context().close();
    }
    { // outdoor, not connected
      const X = await make({ ...PH, geolocation: { latitude: 68.1, longitude: 13.5 }, permissions: ['geolocation'] }, false), { p, st } = X;
      await p.goto(BASE + '/outdoor.html'); await p.click('#oStart'); await p.waitForTimeout(2500); await p.click('#oPause'); await p.click('#oEnd'); await p.waitForSelector('#stvLink'); await shot(p, 'outdoor_finish'); ok('outdoor, not connected: "Connect Strava", no switch', !(await p.$('#stvUp')) && await narrow(p));
      await p.click('#eSave'); await p.waitForSelector('#dDel'); await p.waitForTimeout(500); ok('outdoor: Save saves, no login opens', (await X.opened()).length === 0 && st.up === 0); await p.context().close();
    }
    { // strength: connect from the sheet, then on
      const X = await make(PH, false), { p, st } = X; const set = async () => { await p.goto(BASE + '/kraft.html'); await p.click('#kNew'); await p.waitForSelector('#kPause'); await p.evaluate(() => document.querySelector('#kAdd')?.click()); await p.waitForTimeout(300);
        await p.locator('.psheet [data-k], .psheet .kexrow').first().click(); await p.waitForTimeout(300); await p.locator('.kex[data-i="0"] input[data-f="r"]').first().fill('8').catch(() => {}); await p.click('.kex[data-i="0"] [data-chk="0"]'); await p.waitForTimeout(200); await p.click('#kFin'); await p.waitForSelector('#fSave'); };
      await set(); await p.click('#stvLink'); await p.waitForSelector('#stvUp'); ok('strength: the tap opens Strava\'s login, then the switch is on', (await X.opened()).length === 1 && await p.isChecked('#stvUp') && st.act === 0); await shot(p, 'strength_finish');
      await p.click('#fSave'); ok('strength, on: sent, nothing else opened', await until(() => st.act === 1) && (await X.opened()).length === 1); await p.waitForTimeout(300);
      await set(); await p.waitForSelector('#stvUp'); await p.uncheck('#stvUp'); await p.click('#fSave'); await p.waitForSelector('#dAgain'); await p.waitForTimeout(300); ok('strength, off: only saved', st.act === 1);
      await p.goto(BASE + '/kraft.html'); await p.click('#kQuick'); await p.fill('#qT', '3 x 10 push-ups'); await p.click('#qGo'); await p.waitForSelector('#stvUp'); await shot(p, 'quick_entry'); ok('quick entry: the same switch, as last time (off)', !(await p.isChecked('#stvUp'))); await p.click('#qGo'); await p.waitForSelector('#dAgain'); await p.waitForTimeout(300); ok('quick entry, off: only saved', st.act === 1);
      await p.goto(BASE + '/aktivitaeten.html'); await p.click('#navStart'); await p.waitForSelector('#nvAdd'); await p.waitForTimeout(400); await p.click('#nvAdd'); await p.waitForSelector('.fadd #stvUp'); await p.check('#stvUp'); await p.selectOption('#aSport', 'Yoga'); await shot(p, 'add_activity'); await p.click('#aSave'); ok('+ Add activity, on: sent', await until(() => st.act === 2)); await p.context().close();
    }
    { // laptop
      const X = await make({ viewport: { width: 1440, height: 900 } }, true, { autoStrava: true, profileDone: true }), { p, st } = X;
      const ride = async () => { await p.goto(`${BASE}/?desktop&noprofile&demo&laptest&nowizard`); await p.waitForSelector('.card[data-id="demo"]'); await p.click('.card[data-id="demo"]'); await p.click('#rideBtn'); await p.waitForFunction(() => window.__ride?.running && !document.querySelector('.countdown'), null, { timeout: 60000 });
        await p.evaluate(() => { const r = window.__ride; r.elapsed = 400; r.samples = Array.from({ length: 400 }, (_, i) => [i, i * 8, 210, 30, 90, 140]); r._end(true); }); await p.waitForSelector('.finish #stvUp'); };
      await ride(); await p.waitForTimeout(1200); ok('laptop: the summary uploads nothing by itself, also with the old setting on', st.up === 0 && await p.isChecked('#stvUp') && !(await p.$('#fStrava'))); await shot(p, 'laptop_finish');
      await p.click('#fDone'); ok('laptop, on: Done closes and uploads, Strava is not opened', !(await p.$('.finish')) && await until(async () => /42$/.test((await X.rides())[0] || '')) && st.up === 1 && (await X.opened()).length === 0);
      await ride(); await p.uncheck('#stvUp'); await p.click('#fDone'); await p.waitForTimeout(800); ok('laptop, off: only saved', st.up === 1 && (await X.rides()).length === 2);
      await p.click('.tab[data-view="settings"]').catch(() => {}); await p.waitForSelector('#stravaPanel:not([hidden])', { timeout: 5000 }).catch(() => {}); ok('laptop settings: no "Upload every ride automatically"', !!(await p.$('#stvConn')) && !(await p.$('#stvAuto')));
    }
    ok('no page errors', !errs.length, errs.join(' | '));
  } catch (e) { ok('run', false, e.stack); } finally { await browser.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); }
  console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
