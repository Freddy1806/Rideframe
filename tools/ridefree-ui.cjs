// "Ride free" (pure.html?free): start page card, two devices, Start, numbers count, strap silent, trainer drop, pause, save,
// next time without the chooser. Fake trainer + strap, no hardware: node tools/ridefree-ui.cjs (Playwright; SHOTS=<dir>)
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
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
  const strap = f.strap = device('hr1', 'TICKR FAKE', { [L(0x180d)]: { [L(0x2a37)]: null } });
  f.hr = n => strap.chars[L(0x2a37)].emit([0, n]);
  const bt = { async requestDevice(o) { f.requests.push(JSON.parse(JSON.stringify(o)));
      const s = JSON.stringify(o); return s.includes(C(1)) ? clickDev : s.includes(L(0x1826)) ? trainer : /180d|heart_rate/.test(s) ? strap : Promise.reject(new DOMException('User cancelled', 'NotFoundError')); },
    async getAvailability() { return true; } };
  if (opt.getDevices) bt.getDevices = async () => { f.getDevices++; return [trainer, strap]; }; // Chrome with the permissions backend: devices allowed before
  Object.defineProperty(navigator, 'bluetooth', { value: bt, configurable: true });
}

const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${info !== '' ? ' · ' + info : ''}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const PORT = await freePort(), BASE = `http://localhost:${PORT}`, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-free-'));
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, RF_DATA: DATA, RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/index.html`); break; } catch { await wait(100); } }
    if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
    const shot = (p, n) => SHOTS ? p.screenshot({ path: path.join(SHOTS, n + '.png') }) : null;
    browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' });
    await ctx.addInitScript(`(${fakeBluetooth})({ getDevices: true })`);
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(`${BASE}/index.html?desktop`); await p.waitForSelector('#freeRide', { timeout: 20000 }); await wait(2500); await shot(p, 'start');
    ok('start page: Ride free visible without scrolling', await p.evaluate(() => { const r = document.querySelector('#freeRide').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
    await p.evaluate(() => { location.hash = '#training'; });
    await p.click('#freeRide').catch(async () => { await p.goto(`${BASE}/pure.html?free`); });
    await p.waitForSelector('#fTr'); await shot(p, 'connect');
    ok('workout can be chosen, none by default', /None/.test(await p.textContent('.psens:has(#fWork)')));
    ok('time of day in the header', /^\d\d:\d\d$/.test(await p.textContent('#pClock')));
    ok('no mode choice, no ERG', await p.evaluate(() => getComputedStyle(document.querySelector('.pseg')).display === 'none'));
    ok('the main button connects the trainer', await p.textContent('#pStart') === 'Connect trainer' && await p.isEnabled('#pStart'));
    await p.click('#fTr'); await p.waitForFunction(() => !document.querySelector('#fTr'));
    ok('Start is free with the trainer alone', await p.isEnabled('#pStart'));
    await p.click('#fHr'); await p.waitForFunction(() => !document.querySelector('#fHr')); await shot(p, 'ready');
    await p.evaluate(() => { window.__hr = 121; window.__iv = setInterval(() => { try { window.__fake.ride(28, 85, 80); if (window.__hr) window.__fake.hr(window.__hr); } catch {} }, 250); });
    await p.click('#pStart'); await wait(6000);
    const val = k => p.evaluate(k => document.querySelector(`[data-k="${k}"]`)?.textContent, k);
    const num = async k => parseFloat((await val(k) || '').replace(',', '.'));
    ok('power, cadence, heart rate', /8\d/.test(await p.textContent('#pPow')) && await num('cad') === 85 && await num('hr') === 121, `${await p.textContent('#pPow')} W ${await val('cad')} rpm ${await val('hr')} bpm`);
    const s1 = await num('speed'), d1 = await num('dist'); await wait(5000); const d2 = await num('dist');
    ok('speed and distance count', s1 > 5 && d2 > d1, `${s1} km/h, ${d1} -> ${d2} km`); await shot(p, 'riding');
    ok('flat road sent, no ERG watts', await p.evaluate(() => window.__fake.ergs().length === 0 && Math.abs(window.__fake.grades().at(-1)) < .05), JSON.stringify(await p.evaluate(() => [window.__fake.ergs(), window.__fake.grades().slice(-2)])));
    ok('grade can be changed while riding', !!(await p.$('[data-d="0.5"]')));
    await p.evaluate(() => { window.__hr = 0; }); await wait(11500);
    ok('a silent strap shows no frozen number', !(await num('hr') > 0), await val('hr')); await p.evaluate(() => { window.__hr = 125; });
    await p.evaluate(() => window.__fake.trainer.gatt.disconnect()); await wait(4000);
    ok('trainer drop: back by itself', await p.evaluate(() => document.querySelector('#pTr').classList.contains('on')));
    const d3 = await num('dist'); await wait(4000); ok('…and the distance goes on', await num('dist') > d3, `${d3} -> ${await val('dist')}`);
    await p.reload(); await wait(2500); await shot(p, 'reload');
    const txt = await p.evaluate(() => document.body.innerText); ok('reload mid-ride: the ride is still there', /resume|continue/i.test(txt), txt.slice(0, 160).replace(/\n/g, ' | '));
    await p.close();
    // next time: trainer and strap come back without the chooser; ride and save
    const q = await ctx.newPage(); q.on('pageerror', e => errs.push(e.message)); q.on('dialog', d => d.accept());
    await q.goto(`${BASE}/index.html?desktop`); await q.evaluate(async () => { const { db } = await import('/js/db.js'); await db.kvDel('pureDraft'); });
    await q.goto(`${BASE}/pure.html?free`); await q.waitForFunction(() => document.querySelector('#pStart') && !document.querySelector('#fTr') && !document.querySelector('#fHr'), null, { timeout: 8000 }).catch(() => {});
    ok('next time: both back without the chooser', await q.evaluate(() => !document.querySelector('#fTr') && !document.querySelector('#fHr') && window.__fake.requests.length === 0));
    await q.evaluate(() => { setInterval(() => { try { window.__fake.ride(28, 85, 80); window.__fake.hr(118); } catch {} }, 250); });
    await q.click('#pStart'); await wait(5000); await q.click('#pPause'); const t1 = await q.textContent('[data-k="dist"]'); await wait(1500);
    ok('pause stops the distance', await q.textContent('[data-k="dist"]') === t1); await q.click('#pStart'); await wait(4000); await q.click('#pPause'); await q.click('#pEnd'); await wait(1200); await shot(q, 'end');
    const btns = await q.evaluate(() => [...document.querySelectorAll('button,a.btn')].filter(b => b.offsetParent).map(b => b.id + ':' + b.textContent.trim())); console.log('end sheet:', btns.join(' / '));
    if (await q.$('#eSave')) await q.click('#eSave'); await wait(1500);
    const rec = await q.evaluate(async () => { const { db } = await import('/js/db.js'); const l = await db.all('rides'); const r = l.at(-1); return r && { w: r.workout, d: r.distance, n: r.samples?.length, name: r.routeName }; });
    ok('saved as Ride free with distance', rec?.w === 'Ride free' && rec.d > 5, JSON.stringify(rec));
    await q.goto(`${BASE}/index.html?desktop&noprofile&view=history`); await q.waitForSelector('.rpcard'); await q.evaluate(() => document.querySelectorAll('.modal').forEach(m => m.remove()));
    ok('Rides & Records: the last ride on top', await q.evaluate(() => { const c = document.querySelector('.rpcard'), t = [...document.querySelectorAll('h2.section')].find(h => /Fitness/.test(h.textContent)); return c.getBoundingClientRect().top < t.getBoundingClientRect().top && /Indoor ride/.test(c.textContent); }));
    await q.click('.rpcard'); await q.waitForSelector('.rpage1'); ok('a tap opens the ride with its charts', await q.evaluate(() => document.querySelectorAll('.rpage1 .rpsvg').length >= 3 && document.querySelectorAll('.rpage1 .record').length === 8));
    await q.locator('.rpsvg').first().scrollIntoViewIfNeeded(); const bx = await q.locator('.rpsvg').first().boundingBox(); await q.mouse.move(bx.x + bx.width / 2, bx.y + 20); ok('pointer reads the values', /80 W/.test(await q.textContent('.rpl b')), await q.textContent('.rpl b'));
    await q.click('#rpBack'); await q.waitForSelector('.rrow'); await q.click('.rrow td'); await q.waitForSelector('.rpage1'); ok('rows of All rides open too', true);
    await q.setViewportSize({ width: 390, height: 844 }); await q.goto(`${BASE}/pure.html?free`); await q.waitForSelector('#pStart'); await wait(800); await shot(q, 'phone');
    ok('phone: nothing sideways', await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await q.goto(`${BASE}/index.html?desktop#training`); await wait(2500);
    const wr = await q.evaluate(async () => { const m = await import('/js/routes.js'); return !!m; }); ok('routes module fine', wr);
    ok('no page errors', errs.length === 0, errs.join(' | '));
  } catch (e) { fail++; console.log('FAIL test crashed · ' + (e.stack || e)); }
  finally { await browser?.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
