// The trainers' names in the pages (owner 27.12.): Pause → Devices (Rename, Save, Known trainers), the laptop's Settings, the phone's settings,
// indoor on the phone; two browsers of one account see the same names. Starts its own serve.mjs on a free port with a temp data folder.
// Usage: NODE_PATH=$(npm root -g) node tools/trainernames-ui.cjs [shotsDir]
const { chromium } = require('playwright');
const { spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const SHOTS = process.argv[2] || ''; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) fails++; };
const BT = 'KICKR CORE 2 5A1F', DAD = 'KICKR CORE 2 9C3E';

(async () => {
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-tn-ui-')), port = await free(), BASE = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/account/ping'); break; } catch { await wait(100); } }
  const b = await chromium.launch(), errs = [];
  try {
    const reg = await (await fetch(BASE + '/api/account/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Namer', email: 'namer@example.org', password: 'secret-pw-1', password2: 'secret-pw-1' }) })).json();
    const api = async (m, body) => (await fetch(BASE + '/api/watch/trainers', { method: m, headers: { 'Content-Type': 'application/json', 'X-RF-Token': reg.token }, body: body && JSON.stringify(body) })).json();
    await api('PUT', { s: { [DAD]: Date.now() - 5e6 } }); // as the watch reported it
    const signIn = c => c.addInitScript(a => localStorage.setItem('rf_account', a), JSON.stringify(reg));
    const d = await b.newContext({ viewport: { width: 1280, height: 720 } }); await signIn(d);
    const R = await d.newPage(); R.on('pageerror', e => errs.push('laptop: ' + e.message));
    await R.goto(BASE + '/?desktop&noprofile&demo&laptest'); await R.waitForTimeout(800);
    await R.click('.tab[data-view="library"]'); await R.click('.card[data-id="demo"]'); await R.click('#rideBtn'); await R.waitForSelector('#hPause', { timeout: 30000 }); await R.waitForTimeout(500);
    const conn = n => R.evaluate(async n => { const t = window.__ride.state.trainer; t.device = { name: n, gatt: { connected: true, disconnect() { this.connected = false; } } }; t.mode = 'ftms'; t.lastData = performance.now(); (await import('/js/trainernames.js')).noteTrainer(n); }, n);
    await conn(BT); await R.click('#hPause'); await R.click('#pDev'); await R.waitForSelector('#dvTrOff'); await R.waitForTimeout(700);
    ok(await R.locator('.tnlist .tnrow').count() === 1 && (await R.textContent('.tnlist')).includes(DAD), 'Devices: Known trainers has the one the watch reported');
    await R.click(`#dvTrC [data-tnr="${BT}"]`); await R.waitForSelector('#dvTrC .tnform input'); await R.waitForTimeout(120);
    ok(await R.evaluate(() => document.activeElement.matches('.tnform input')), 'Rename: the text field has the focus');
    await R.keyboard.type('Mine and nobody else'); await R.waitForTimeout(1400); // the 1 s refresh must not take it away
    ok(await R.inputValue('.tnform input') === 'Mine and nobody ', 'typing: letters, spaces, at most 16: ' + await R.inputValue('.tnform input'));
    if (SHOTS) await R.screenshot({ path: `${SHOTS}/devices_rename.png` });
    await R.fill('.tnform input', 'Mine'); await R.click('.tnform button[type=submit]'); await R.waitForTimeout(200);
    ok(/^\s*Mine/.test(await R.textContent('#dvTrC')) && (await R.textContent('#dvTrC')).includes(BT), 'saved: the name, the Bluetooth name under it');
    await R.click(`.tnlist [data-tnr="${DAD}"]`); await R.waitForSelector('.tnlist .tnform input'); await R.fill('.tnlist .tnform input', "Papa's"); await R.press('.tnlist .tnform input', 'Enter'); await R.waitForTimeout(900);
    ok((await R.textContent('.tnlist')).includes("Papa's"), 'a known trainer renamed with Enter');
    ok(await R.evaluate(() => window.__ride._menu === 'devices'), 'still in Devices');
    if (SHOTS) await R.screenshot({ path: `${SHOTS}/devices_names.png` });
    await R.click(`.tnlist [data-tnr="${DAD}"]`); await R.waitForSelector('.tnform input'); await R.press('.tnform input', 'Escape'); await R.waitForTimeout(150);
    ok(await R.locator('.tnform').count() === 0 && await R.evaluate(() => window.__ride._menu === 'devices'), 'Esc ends the rename, not Devices');
    await conn(DAD); await R.waitForTimeout(1300); ok(/^\s*Papa's/.test(await R.textContent('#dvTrC')) && (await R.textContent('.tnlist')).includes('Mine'), 'the other trainer connected: its name on top, mine in the list');
    const D = await api('GET'); ok(D.n?.[BT]?.k === 'Mine' && D.n?.[DAD]?.k === "Papa's", 'the account has both names');

    // the phone: the settings' Devices, and Settings on the laptop outside the ride
    const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await signIn(m);
    const P = await m.newPage(); P.on('pageerror', e => errs.push('phone: ' + e.message)); await P.goto(BASE + '/handy.html'); await P.waitForTimeout(900);
    await P.click('#hSet, [aria-label="Settings"]').catch(() => {}); await P.waitForSelector('#tNames .tnrow', { timeout: 5000 });
    ok(/Mine/.test(await P.textContent('#tNames')) && /Papa's/.test(await P.textContent('#tNames')), 'phone settings: both names came with the account');
    await P.click(`#tNames [data-tnr="${DAD}"]`); await P.waitForSelector('#tNames .tnform input'); await P.waitForTimeout(100);
    if (SHOTS) await P.screenshot({ path: `${SHOTS}/phone_rename.png` });
    await P.fill('#tNames .tnform input', 'Jan'); await P.click('#tNames .tnform button'); await P.waitForTimeout(900);
    ok((await api('GET')).n[DAD].k === 'Jan', 'renamed on the phone: in the account');
    const w = await P.evaluate(() => document.documentElement.scrollWidth); ok(w <= 390, `nothing wider than the phone (${w})`);
    const S = await d.newPage(); S.on('pageerror', e => errs.push('settings: ' + e.message)); await S.goto(BASE + '/?desktop&noprofile'); await S.waitForTimeout(700); await S.click('.tab[data-view="settings"]'); await S.waitForSelector('#trNames .tnrow'); await S.waitForTimeout(700);
    ok(/Jan/.test(await S.textContent('#trNames')) && /Mine/.test(await S.textContent('#trNames')), 'laptop settings: the phone\'s name is there');
    if (SHOTS) { await S.locator('#trNames').scrollIntoViewIfNeeded(); await S.screenshot({ path: `${SHOTS}/laptop_settings.png` }); }
    ok(!errs.length, 'no page errors ' + errs.join(' | '));
  } catch (e) { ok(false, e.stack); }
  await b.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true });
  console.log(fails ? `\n${fails} failed` : '\nTrainer names UI: all good'); process.exit(fails ? 1 : 0);
})();
