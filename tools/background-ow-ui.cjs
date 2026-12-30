// A route ride goes on while its tab is hidden (Freddy 30.12.: another tab, watching TV): real time, distance, samples, the
// workout's ERG targets; a pause stays a pause; the goal in a hidden tab starts another lap; the picture goes on on return.
// A headless browser never hides a tab by itself: the test says document.hidden = true and holds back every animation frame,
// which is what a browser does to a hidden tab. Usage: node tools/background-ui.cjs [shotsDir] [routeId]
const { chromium } = require('playwright');
const { spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const SHOTS = process.argv[2] || '', ROUTE = process.argv[3] || 'demo'; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m, info = '') => { console.log(`${c ? '✓' : '✗'} ${m}${info ? ' · ' + info : ''}`); if (!c) fails++; };
const HIDE = () => { let hid = false; const raf = window.requestAnimationFrame.bind(window), held = [];
  window.requestAnimationFrame = f => raf(t => hid ? held.push(f) : f(t));
  Object.defineProperty(document, 'hidden', { get: () => hid }); Object.defineProperty(document, 'visibilityState', { get: () => hid ? 'hidden' : 'visible' });
  window.__hide = h => { hid = h; document.dispatchEvent(new Event('visibilitychange')); if (!h) for (const f of held.splice(0)) raf(f); }; };
const FAKE = () => { const U = n => `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`, dev = new EventTarget(), chars = new Map(); window.__writes = [];
  const ch = u => { if (!chars.has(u)) { const c = new EventTarget(); c.startNotifications = async () => c; c.writeValueWithResponse = async b => { window.__writes.push([...b]); }; chars.set(u, c); } return chars.get(u); };
  const server = { getPrimaryService: async u => { if (u !== U(0x1826)) throw new Error('no service'); return { getCharacteristic: async c => ch(c) }; } };
  Object.assign(dev, { id: 'fake', name: 'KICKR fake' }); dev.gatt = { connected: false, connect: async () => { dev.gatt.connected = true; return server; }, disconnect() { dev.gatt.connected = false; } };
  setInterval(() => { const b = new Uint8Array([0x44, 0, 0xb8, 0x0b, 180, 0, 210, 0]), c = chars.get(U(0x2ad2)); if (c) { c.value = new DataView(b.buffer); c.dispatchEvent(new Event('characteristicvaluechanged')); } }, 100);
  return window.__ride.state.trainer.use(dev); };
(async () => {
  const port = await free(), BASE = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'rf-bg-')), RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/account/ping'); break; } catch { await wait(100); } }
  const b = await chromium.launch(), errs = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(HIDE);
    const URL_Q = BASE + '/?desktop&noprofile&demo&laptest&nowizard'; await p.goto(URL_Q);
    await p.evaluate(async () => { const { db } = await import('/js/db.js'); await db.kvSet('settings', { ...((await db.kvGet('settings')) || {}), ftp: 250, erg: true, profileDone: true, accountAsked: true }); });
    await p.goto(URL_Q + '&view=ride&open=H-L'); await p.waitForFunction(() => window.__ride?.running && window.__ride.ow && !document.querySelector('.countdown'), null, { timeout: 100000 });
    await p.evaluate(() => { window.__hide(true); const r = window.__ride; r.manualPower = 200; r.d = r.track.length - 10; }); const t0 = Date.now();
    await p.waitForFunction(() => __ride.ow.leg.a !== 'H' && !__ride.ow.busy && __ride.d > 5, null, { timeout: 100000, polling: 300 }).catch(() => {});
    const q = await p.evaluate(() => ({ a: __ride.ow.leg.a, b: __ride.ow.leg.b, busy: __ride.ow.busy, d: __ride.d, el: __ride.elapsed, load: __ride.player.loading, tiles: __ride.player.pending })); ok(q.a !== 'H' && !q.busy, 'open world: the next road is ridden while hidden, after ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s', JSON.stringify(q));
    await p.evaluate(() => window.__hide(false)); await wait(4000); ok(await p.evaluate(d => __ride.d > d && !__ride.paused, q.d), 'and goes on with the picture on return'); if (SHOTS) await p.screenshot({ path: SHOTS + '/ow.jpg', type: 'jpeg' });
    ok(!errs.length, 'no page error', errs.join(' | '));
  } finally { await b.close(); srv.kill(); }
  console.log(fails ? `${fails} failed` : 'all green'); process.exit(fails ? 1 : 0);
})();
