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
    await p.goto(URL_Q); await wait(700); await p.click('.tab[data-view="library"]'); await p.click(`.card[data-id="${ROUTE}"]`); await p.waitForSelector('#workSel'); await p.selectOption('#workSel', 'vo2_5x3'); await p.click('#rideBtn');
    await p.waitForFunction(() => window.__ride?.running && !document.querySelector('.countdown') && window.__ride.samples.length > 0, null, { timeout: 240000 });
    await p.evaluate(FAKE); await wait(3000);
    const st = () => p.evaluate(() => { const r = window.__ride; return { now: performance.now(), t: r.elapsed, d: r.d, km: r._ridden(), n: r.samples.length, lap: r.lap, paused: r.paused, v: r.v, erg: r.state.trainer.erg, w: window.__writes.filter(x => x[0] === 5).length, wt: r.player.currentTime, fr: r._frameAt, tiles: r.player.pending }; });
    const shot = async n => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.jpg'), type: 'jpeg' });
    await shot('1_vorher');
    await p.evaluate(() => { window.__hide(true); }); await wait(500);
    const a = await st(); await wait(12000); const z = await st(), real = (z.now - a.now) / 1000;
    ok(z.fr === a.fr, 'no frame is drawn while hidden');
    ok(Math.abs(z.t - a.t - real) < 0.6, 'the ride clock runs in real time', `${(z.t - a.t).toFixed(1)} s of ${real.toFixed(1)} s`);
    ok(z.d - a.d > real * 2, 'the distance goes on', `${(z.d - a.d).toFixed(0)} m`); ok(z.n - a.n >= 11, 'one sample a second', `${z.n - a.n}`);
    { const e0 = z.erg, i = await p.evaluate(() => { const r = window.__ride, s = r.workout.steps, i = s.findIndex(x => /VO2max 1/.test(x.label || '')); r.elapsed = (r._wT0 || 0) + s.slice(0, i).reduce((x, y) => x + y.dur, 0) - 2; return i; }); await wait(4500); const q = await st(); ok(i > 0 && q.erg !== e0 && q.w > z.w, 'the next workout step reaches the trainer while hidden', `${e0} → ${q.erg} W`); }
    await p.evaluate(() => window.__ride._pause()); await wait(300); const c = await st(); await wait(2000); ok((await st()).t === c.t, 'a paused ride stays paused'); await p.evaluate(() => window.__ride._resume());
    const e = await st(); await p.evaluate(() => { window.__hide(false); }); await wait(2500); const g = await st();
    ok(g.fr > e.fr && g.d > e.d && Math.abs(g.t - e.t - (g.now - e.now) / 1000) < 1.5, 'back in the tab: picture and ride go on, no jump', `${(g.t - e.t).toFixed(1)} s, ${g.tiles ?? 0} tiles open`); await shot('2_zurueck');
    await p.evaluate(() => { window.__hide(true); const r = window.__ride; r.lapOff -= r.track.length - 15 - r.d; r.d = r.track.length - 15; }); await wait(5000); const l = await st();
    ok(!l.paused && l.lap === 2 && l.d < 500, 'the goal in a hidden tab: another lap, no pause', `lap ${l.lap}, ${l.d.toFixed(0)} m`);
    await p.evaluate(() => { window.__hide(false); const r = window.__ride; r.lapOff -= r.track.length - 15 - r.d; r.d = r.track.length - 15; }); await wait(5000); const m = await st();
    ok(m.paused && await p.$('#gEnd') != null, 'the goal in front of you asks as before');
    ok(!errs.length, 'no page error', errs.join(' | '));
  } finally { await b.close(); srv.kill(); }
  console.log(fails ? `${fails} failed` : 'all green'); process.exit(fails ? 1 : 0);
})();
