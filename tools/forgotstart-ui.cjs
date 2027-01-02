// Forgotten start on the indoor page (pure.html): a fake trainer sends watts, nobody pressed Start: node tools/forgotstart-ui.cjs
// Needs Playwright (NODE_PATH=$(npm root -g)). SHOTS=<dir> saves screenshots.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '';

// runs in the page before the app: an FTMS trainer and a Click v1; window.__fake drives them, records what the app writes
function fakeBluetooth(opt) {
  const L = n => `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`, C = n => `0000000${n}-19ca-4651-86e5-fa29dcdd09d1`;
  const RIDE_ON = [0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e];
  const f = window.__fake = { requests: [], tw: [], cw: [], connects: 0, getDevices: 0 };
  const nerr = () => new DOMException('GATT Server is disconnected.', 'NetworkError');
  function device(id, name, services) {
    const dev = new EventTarget(); dev.id = id; dev.name = name;
    class Char extends EventTarget {
      constructor(uuid, onWrite) { super(); this.uuid = uuid; this.onWrite = onWrite; this.value = null; }
      async startNotifications() { if (!dev.gatt.connected) throw nerr(); this.notifying = true; return this; }
      async readValue() { if (this.uuid === L(0x2a19)) return new DataView(Uint8Array.of(77).buffer); throw new DOMException('no', 'NotSupportedError'); }
      async writeValueWithResponse(v) { return this.writeValueWithoutResponse(v); }
      async writeValueWithoutResponse(v) { if (!dev.gatt.connected) throw nerr(); this.onWrite?.([...new Uint8Array(v.buffer || v, v.byteOffset || 0, v.byteLength)], this); }
      emit(bytes) { if (!this.notifying || !dev.gatt.connected) return; this.value = new DataView(Uint8Array.from(bytes).buffer); this.dispatchEvent(new Event('characteristicvaluechanged')); }
    }
    const svcs = {}; for (const [su, chars] of Object.entries(services)) { svcs[su] = {}; for (const [cu, w] of Object.entries(chars)) svcs[su][cu] = new Char(cu, w); }
    dev.chars = Object.assign({}, ...Object.values(svcs));
    dev.gatt = { connected: false, device: dev,
      async connect() { f.connects++; this.connected = true; return this; },
      disconnect() { if (!this.connected) return; this.connected = false; dev.dispatchEvent(new Event('gattserverdisconnected')); },
      async getPrimaryService(u) { if (!this.connected) throw nerr(); const s = svcs[u]; if (!s) throw new DOMException('No Services matching UUID ' + u, 'NotFoundError');
        return { uuid: u, async getCharacteristic(c) { if (!s[c]) throw new DOMException('No Characteristics matching UUID ' + c, 'NotFoundError'); return s[c]; } }; } };
    return dev;
  }
  const trainer = f.trainer = device('tr1', 'KICKR CORE 2 FAKE', { [L(0x1826)]: { [L(0x2ad2)]: null, [L(0x2ad9)]: b => f.tw.push(b) } });
  const clickDev = f.click = device('zc1', 'Zwift Click', { [C(1)]: { [C(2)]: null, [C(3)]: b => { f.cw.push(b); if (b.length === 6 && b.every((x, i) => x === RIDE_ON[i])) setTimeout(() => clickDev.chars[C(4)].emit([...RIDE_ON, 1, 3]), 5); }, [C(4)]: null }, [L(0x180f)]: { [L(0x2a19)]: null } });
  // indoor bike data: speed (km/h × 100), cadence (rpm × 2), power
  f.ride = (kmh, rpm, w) => { const b = new DataView(new ArrayBuffer(8)); b.setUint16(0, 0x44, true); b.setUint16(2, kmh * 100, true); b.setUint16(4, rpm * 2, true); b.setInt16(6, w, true); trainer.chars[L(0x2ad2)].emit([...new Uint8Array(b.buffer)]); };
  f.send = hex => clickDev.chars[C(2)].emit(hex.trim().split(/\s+/).map(x => parseInt(x, 16)));
  f.grades = () => f.tw.filter(b => b[0] === 0x11).map(b => (((b[4] << 8) | b[3]) << 16 >> 16) / 100);
  f.ergs = () => f.tw.filter(b => b[0] === 0x05).map(b => b[1] | (b[2] << 8));
  const bt = { async requestDevice(o) { f.requests.push(JSON.parse(JSON.stringify(o)));
      const s = JSON.stringify(o); return s.includes(C(1)) ? clickDev : s.includes(L(0x1826)) ? trainer : Promise.reject(new DOMException('User cancelled', 'NotFoundError')); },
    async getAvailability() { return true; } };
  if (opt.getDevices) bt.getDevices = async () => { f.getDevices++; return [clickDev]; }; // Chrome with the permissions backend: devices allowed before
  Object.defineProperty(navigator, 'bluetooth', { value: bt, configurable: true });
}

const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${info !== '' ? ' · ' + info : ''}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const PORT = await freePort(), BASE = `http://localhost:${PORT}`;
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/index.html`); break; } catch { await wait(100); } }
    if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
    browser = await chromium.launch(); const errs = [];
    const open = async (url, vp = { width: 390, height: 844 }) => {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: true }); await ctx.addInitScript(`(${fakeBluetooth})({ getDevices: false })`);
      await ctx.addInitScript(() => { window.__w = 0; setInterval(() => window.__fake.trainer.gatt.connected && window.__fake.ride(window.__w ? 30 : 0, window.__w ? 88 : 0, window.__w), 250); });
      const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(`${BASE}/${url}`); await p.waitForSelector('#pTr', { state: 'attached' });
      await p.click(url.includes('free') ? '#fTr' : '#pTr'); await p.waitForFunction(() => document.querySelector('#pTr')?.classList.contains('on')); return p; };
    const watts = (p, w) => p.evaluate(w => { window.__w = w; }, w), up = p => p.$('.pforgot').then(Boolean), running = p => p.$('#pPause').then(Boolean);

    let p = await open('pure.html?ride');
    await wait(6500); ok('trainer connected, legs still: no window', !(await up(p)));
    await watts(p, 150); await wait(2500); ok('2.5 s of pedalling: not yet', !(await up(p)));
    await p.waitForSelector('.pforgot', { timeout: 6000 }); ok('pedalling without Start: the window comes', true);
    ok('it shows the watts', (await p.textContent('#fgW')) === '150', await p.textContent('#fgW')); ok('nothing is recorded yet', !(await running(p)));
    await wait(600); if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'forgot-390.png') });
    await p.click('#fgNo'); await wait(7000); ok('Not now: gone and quiet while the legs go on', !(await up(p)) && !(await running(p)));
    await watts(p, 0); await wait(11000); await watts(p, 180); await p.waitForSelector('.pforgot', { timeout: 9000 }); ok('after a rest it asks again', true);
    await p.click('#fgGo'); await wait(300); ok('Start: the ride runs, window gone', (await running(p)) && !(await up(p)));
    await wait(7000); ok('no window in the ride', !(await up(p)));
    await p.click('#pPause'); await wait(6500); ok('no window in a pause', !(await up(p)));

    p = await open('pure.html?ride', { width: 1280, height: 720 }); await watts(p, 150);
    await p.click('#pSetBtn'); await wait(6500); ok('another window open: waits', !(await up(p))); await p.click('#sOk');
    await p.waitForSelector('.pforgot', { timeout: 3000 }); await wait(600); if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'forgot-1280.png') });
    await p.keyboard.press('Space'); await wait(400); ok('laptop: Space starts once (no pause right after)', (await running(p)) && !(await up(p)));

    p = await open('pure.html?workout=easy'); await watts(p, 120); await p.waitForSelector('.pforgot', { timeout: 9000 }); await p.click('#fgGo'); await wait(400);
    ok('a fitness test still does not start without a heart rate', !(await running(p)));
    p = await open('pure.html?free'); await watts(p, 120); await p.waitForSelector('.pforgot', { timeout: 9000 }); await p.click('#fgGo'); await wait(400); ok('Ride free: the same', await running(p));
    ok('no page errors', errs.length === 0, errs.join(' | '));
  } catch (e) { fail++; console.log('FAIL test crashed · ' + (e.stack || e)); }
  finally { await browser?.close(); srv.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
