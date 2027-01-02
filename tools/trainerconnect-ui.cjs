// Connecting the trainer, every way in (owner 02.01.2027: "da kann ich nicht draufklicken", "konnte den Trainer nicht verbinden"):
// Ride free, the indoor page, the laptop's start page and the Android app's Bluetooth bridge, with a trainer that answers, fails
// once, never answers, a closed list and Bluetooth off: node tools/trainerconnect-ui.cjs  (NODE_PATH=$(npm root -g), SHOTS=<dir>)
const { chromium } = require('playwright'); const { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '';
function fake(opt) { // mode: ok | once (first try fails) | hang | closed | off; known: the trainer of last time, whose quiet try hangs
  const L = n => `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`, f = window.__f = { mode: opt.mode || 'ok', lists: 0, tries: 0 };
  const ch = {}, char = u => ch[u] ||= Object.assign(new EventTarget(), { startNotifications: async () => {}, writeValueWithResponse: async () => {} });
  const d = f.dev = Object.assign(new EventTarget(), { id: 'tr1', name: 'KICKR CORE 1234' });
  const svc = { getPrimaryService: async u => { if (u !== L(0x1826)) throw new DOMException('no', 'NotFoundError'); return { getCharacteristic: async c => char(c) }; } };
  d.gatt = { connected: false, connect: () => { f.tries++; if (f.mode === 'hang' || (opt.known && f.tries === 1)) return new Promise(() => {});
      return new Promise((ok, no) => setTimeout(() => { if (f.mode === 'once' && f.tries === 1) return no(new DOMException('Connection attempt failed.', 'NetworkError')); d.gatt.connected = true; ok(svc); }, 400)); },
    disconnect: () => { if (!d.gatt.connected) return; d.gatt.connected = false; d.dispatchEvent(new Event('gattserverdisconnected')); } };
  const bt = { requestDevice: async () => { f.lists++; if (!navigator.userActivation.isActive) throw new DOMException('Must be handling a user gesture', 'SecurityError');
    if (f.mode === 'closed') throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError'); if (f.mode === 'off') throw new DOMException('Bluetooth adapter not available.', 'NotFoundError'); return d; } };
  if (opt.known) { bt.getDevices = async () => [d]; localStorage.setItem('rf_dev_trainer', JSON.stringify({ id: 'tr1', name: d.name })); }
  Object.defineProperty(navigator, 'bluetooth', { value: bt, configurable: true });
}
function fakeApp() { // the Android app: the page talks to the native Bluetooth plugin; its connect on an open line says yes at once
  const L = {}, n = window.__n = { up: false, lists: 0, cuts: 0, cancel: false }, S = x => `0000${x}-0000-1000-8000-00805f9b34fb`;
  const BLE = { initialize: async () => {}, addListener: async (k, f) => { L[k] = f; return { remove() {} }; }, startNotifications: async () => {}, write: async () => {}, isEnabled: async () => ({ value: true }),
    requestDevice: async () => { n.lists++; if (n.cancel) throw new Error('requestDevice cancelled.'); return { deviceId: 'AA', name: 'KICKR CORE 1234' }; },
    connect: async () => { await new Promise(r => setTimeout(r, 50)); if (n.away) throw new Error('Connection timeout'); n.up = true; }, disconnect: async () => { if (n.up) { n.up = false; n.cuts++; L['disconnected|AA']?.(); } },
    getServices: async () => ({ services: [{ uuid: S('1826'), characteristics: [{ uuid: S('2ad2') }, { uuid: S('2ad9') }] }] }) };
  n.drop = () => { n.up = false; L['disconnected|AA'](); };
  window.Capacitor = { isNativePlatform: () => true, registerPlugin: k => k === 'BluetoothLe' ? BLE : {}, Plugins: {} };
}
let pass = 0, fail = 0; const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${i !== '' ? ' · ' + i : ''}`); }, wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const PORT = await new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); }), BASE = `http://localhost:${PORT}`;
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' }); let browser;
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/index.html`); break; } catch { await wait(100); } }
    if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); browser = await chromium.launch(); const errs = [];
    const open = async (url, o = {}, w = 390, init = fake) => { const c = await browser.newContext({ viewport: { width: w, height: w > 800 ? 720 : 844 }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: w < 800 });
      await c.addInitScript(`(${init})(${JSON.stringify(o)})`); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(`${BASE}/${url}`); return p; };
    const lbl = p => p.textContent('#pStart'), is = (p, t, ms = 4000) => p.waitForFunction(t => document.querySelector('#pStart')?.textContent === t, t, { timeout: ms }).then(() => true, () => false);
    const say = p => p.evaluate(() => document.querySelector('#pflash.on')?.textContent || ''), shot = (p, n) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png') });
    await Promise.all([
      ...[390, 1280].map(async w => { const p = await open('pure.html?free', {}, w); await p.waitForSelector('#pStart');
        ok(`${w}: the main button connects`, await lbl(p) === 'Connect trainer' && await p.isEnabled('#pStart')); await shot(p, `verbinden_${w}`);
        await p.click('#pStart'); ok(`${w}: says Connecting`, await is(p, 'Connecting …', 1000)); ok(`${w}: then Start`, await is(p, 'Start')); await shot(p, `verbunden_${w}`);
        await p.click('#pStart'); ok(`${w}: and it runs`, !!(await p.$('#pPause'))); }),
      (async () => { const p = await open('pure.html?free', { mode: 'closed' }, 1280); await p.waitForSelector('#pStart'); await p.click('#pStart'); await wait(200); ok('list closed: says what to do', /Pedal a few turns/.test(await say(p)), await say(p));
        await p.evaluate(() => { __f.mode = 'off'; }); await p.click('#pStart'); await wait(200); ok('Bluetooth off: says so', /Bluetooth is off/.test(await say(p)));
        await p.evaluate(() => { __f.mode = 'ok'; }); await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('Space'); ok('Space connects too', await is(p, 'Start')); await p.keyboard.press('Space'); ok('Space starts', !!(await p.$('#pPause'))); })(),
      (async () => { const p = await open('pure.html?free', { mode: 'once' }, 1280); await p.click('#pStart'); ok('first try fails: connects by itself', await is(p, 'Start') && await p.evaluate(() => __f.lists === 1 && __f.tries === 2)); })(),
      (async () => { const p = await open('pure.html?free', { mode: 'hang' }, 1280); await p.click('#pStart'); ok('a trainer that never answers: the button comes back', await is(p, 'Connecting …') && await is(p, 'Connect trainer', 20000)); ok('with a message', /no answer/.test(await say(p)), await say(p)); await shot(p, 'keine_antwort_1280'); })(),
      (async () => { const p = await open('pure.html?free', { known: true }, 1280); await p.waitForFunction(() => __f.tries === 1); await p.click('#pStart'); ok('last time’s quiet try hangs: by hand it connects', await is(p, 'Start')); await wait(17000); ok('and stays connected', await lbl(p) === 'Start'); })(),
      (async () => { const p = await open('pure.html?ride', {}, 390); await p.click('#pTr'); ok('indoor page: pill connects', await p.waitForSelector('#pTr.on', { timeout: 4000 }).then(() => 1, () => 0)); await p.click('#pTr'); ok('pill when connected: Sensors, no empty list', !!(await p.$('#sTr')) && await p.evaluate(() => __f.lists === 1)); })(),
      (async () => { const p = await open('index.html', { mode: 'once' }, 1280); await p.waitForSelector('#trainerPill'); await wait(1500); await p.evaluate(() => document.querySelector('#trainerPill').click()); await wait(50);
        await p.click('#trainerPill', { timeout: 3000 }).catch(() => {}); ok('laptop start page connects', await p.waitForSelector('#trainerPill.on', { timeout: 5000 }).then(() => 1, () => 0)); await shot(p, 'laptop_start_1280'); })(),
      (async () => { const p = await open('pure.html?free', {}, 390, fakeApp); await p.waitForSelector('#pStart'); await p.evaluate(() => { __n.cancel = true; }); await p.click('#pStart'); await wait(300); ok('Android app: closing the list opens no second one', await p.evaluate(() => __n.lists) === 1); ok('and says what to do', /Pedal/.test(await say(p)));
        await p.evaluate(() => { __n.cancel = false; }); await p.click('#pStart'); ok('Android app connects', await is(p, 'Start')); await p.click('#pStart'); await p.evaluate(() => { __n.away = true; __n.drop(); }); await wait(1500); await p.evaluate(() => { __n.away = false; });
        await p.waitForSelector('#pTr.on', { timeout: 9000 }).catch(() => {}); ok('trainer lost in the ride: back by itself', !!(await p.$('#pTr.on'))); await wait(17000); ok('and never cut off again', !!(await p.$('#pTr.on')) && await p.evaluate(() => __n.cuts) === 0, await p.evaluate(() => __n.cuts)); })(),
    ]);
    ok('no page errors', !errs.length, errs.join(' | '));
  } catch (e) { fail++; console.log('FAIL crashed · ' + (e.stack || e)); } finally { await browser?.close(); srv.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
