// A workout together, clicked through in two laptops (Freddy FTP 300, Jan FTP 200): lobby (Jan picks, Freddy starts), both on the same step at the
// own watts, then in the ride "Start for everyone" with the other's question (Ride it / Not now). PeerJS is the relay of tools/live-ui.cjs: real
// WebRTC between two homes and a real trainer are not tested here. NODE_PATH=$(npm root -g) node tools/groupwork-ui.cjs [shots dir]
const { chromium } = require('playwright'), { spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const SHOTS = process.argv[2] || ''; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const src = fs.readFileSync(path.join(__dirname, 'live-ui.cjs'), 'utf8'), FAKE_PEER = /const FAKE_PEER = `([\s\S]*?)`;\n/.exec(src)[1];
const { peerOut } = new Function(/const relay = new Map[\s\S]*?\n}\n/.exec(src)[0] + 'return { peerOut };')();
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
let bad = 0; const errs = [], ok = (c, m, x = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${m}${x !== '' ? ' · ' + x : ''}`); if (!c) bad++; };
(async () => {
  const port = await free(), BASE = `http://127.0.0.1:${port}`, srv = spawn(process.execPath, ['serve.mjs'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'rf-gw-')), RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/account/ping'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  const b = await chromium.launch(), shot = (p, n) => SHOTS && p.screenshot({ path: path.join(SHOTS, n + '.png') });
  const rider = async (name, ftp, q = '') => { const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); await c.exposeBinding('__peerOut', peerOut); await c.addInitScript(FAKE_PEER);
    const p = await c.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => d.accept()); await p.goto(`${BASE}/?desktop&noprofile&demo&laptest&nowizard`); await p.waitForSelector('#groupBtnLib');
    await p.evaluate(async ([name, ftp]) => { const { state } = await import('./js/app.js'); Object.assign(state.settings, { riderName: name, ftp, erg: true }); }, [name, ftp]); return p; };
  const kick = p => p.evaluate(() => { const r = window.__ride, t = r.state.trainer; r.eg = null; window.__erg = []; t.device = { gatt: { connected: true } }; t.mode = 'ftms'; t.cp = { writeValueWithResponse: async () => {} }; const sp = t.setPower.bind(t); t.setPower = w => { window.__erg.push(w); return sp(w); };
    t.data = { power: 150, cadence: 90, speed: 9, hr: 140 }; setInterval(() => { t.lastData = performance.now(); const w = window.__erg.at(-1); if (w) t.data = { ...t.data, power: w }; }, 50); });
  const riding = p => p.waitForFunction(() => window.__ride?.running && !document.querySelector('.countdown'), null, { timeout: 60000 });
  const step = p => p.evaluate(() => { const r = window.__ride; return { name: r.workout?.name || '', i: r.wNow?.i ?? null, t: r.workout ? Math.round((r.elapsed - r._wT0) * 10) / 10 : null, target: r.wNow?.target ?? null, erg: window.__erg?.at(-1) ?? null }; });
  try {
    const [F, J] = await Promise.all([rider('Freddy', 300), rider('Jan', 200)]);
    // ---- lobby ----
    await F.click('#groupBtnLib'); await F.click('#gHost'); await F.waitForSelector('.group-code'); const code = (await F.textContent('.group-code')).trim();
    await F.selectOption('#gRoute', 'demo'); await J.click('#groupBtnLib'); await J.fill('#gCode', code); await J.click('#gJoin'); await J.waitForSelector('#gWork');
    ok(!(await J.$$eval('#gWork option', o => o.map(x => x.value))).some(v => v === 'ramp' || v === 'ftp20'), 'lobby: no fitness tests to choose');
    await J.focus('#gWork'); await J.waitForTimeout(2500); ok(await J.evaluate(() => document.activeElement?.id === 'gWork'), 'lobby: an open list is not drawn over by the group\'s messages');
    await J.selectOption('#gWork', 'vo2_5x5'); await F.waitForSelector('.gwk'); const tf = await F.textContent('.gwk p'), tj = await J.textContent('.gwk p');
    const wf = +/at (\d+) W/.exec(tf)[1], wj = +/at (\d+) W/.exec(tj)[1]; ok(wf / 300 === wj / 200, 'lobby: Jan picks 5 × 5, both see it in their own watts', `${tf} | ${tj}`);
    ok(await F.inputValue('#gWork') === 'vo2_5x5', 'lobby: Freddy\'s list shows Jan\'s choice'); await shot(F, 'lobby_freddy'); await shot(J, 'lobby_jan');
    await F.click('#gStart'); await Promise.all([riding(F), riding(J)]); await Promise.all([kick(F), kick(J)]);
    await Promise.all([F, J].map(p => p.waitForSelector('#hGw', { timeout: 15000 }))); ok(!(await J.$('#gwYes')), 'start: chosen in the lobby = no question, only the countdown'); await shot(J, 'start_jan');
    await Promise.all([F, J].map(p => p.waitForFunction(() => window.__ride.workout, null, { timeout: 20000 }))); await F.waitForTimeout(2500);
    const [a, c] = await Promise.all([step(F), step(J)]); ok(a.name === c.name && /5 × 5/.test(a.name) && a.i === c.i && Math.abs(a.t - c.t) < 1, 'both ride the same step at the same time', JSON.stringify([a, c]));
    ok(Math.abs(a.target / 300 - c.target / 200) < .02 && a.erg > c.erg, 'ERG holds each at the own percentage', `${a.erg} W / ${c.erg} W`);
    await Promise.all([F, J].map(p => p.evaluate(() => { const r = window.__ride; r._wT0 = r.elapsed - 15.6 * 60; r._workout(0); }))); await F.waitForTimeout(3000); // into the first interval
    const chip = await F.textContent('#hGroup .glist'); ok(/Jan/.test(chip) && /1[01]\d %|9\d %/.test(chip), 'group chip: Jan\'s percent of his FTP', chip); await shot(F, 'interval_freddy'); await shot(J, 'interval_jan');
    // ---- in the ride: Jan starts another one, Freddy is asked ----
    const propose = async (p, id) => { await p.evaluate(() => window.__ride._pause()); await p.click('#pWork, #pSetup, [id^=pW]:not(#pWStop)'); await p.click(`[data-w="${id}"]`); await p.waitForSelector('#raAll'); };
    await propose(J, 'vo2_4x4'); await shot(J, 'fuer_alle'); await J.click('#raAll'); await F.waitForSelector('#gwYes'); const q = (await F.textContent('#hGw')).replace(/\s+/g, ' ');
    ok(/Jan · ride it together\?/.test(q) && /4 × 4 min at \d+ W/.test(q), 'in the ride: Freddy is asked, with his watts', q); await shot(F, 'frage_freddy'); ok(!(await J.$('#gwYes')), 'in the ride: Jan is not asked himself');
    await F.click('#gwYes'); await J.waitForFunction(() => /Freddy is in/.test(document.querySelector('#gwT')?.textContent)); ok(true, 'Jan sees "Freddy is in"');
    await Promise.all([F, J].map(p => p.waitForFunction(() => /4 × 4/.test(window.__ride.workout?.name || ''), null, { timeout: 30000 }))); await F.waitForTimeout(1500);
    const [d, e] = await Promise.all([step(F), step(J)]); ok(d.i === 0 && e.i === 0 && Math.abs(d.t - e.t) < 1, 'both start step 1 together', JSON.stringify([d, e])); ok(!(await F.$('#hGw')) && !(await J.$('#hGw')), 'the card is gone');
    // ---- not now: Freddy stays in his workout ----
    await propose(J, 'tempo2x15'); await J.click('#raAll'); await F.waitForSelector('#gwNo'); await F.click('#gwNo'); await J.click('#gwNo'); await F.waitForTimeout(600);
    ok(/4 × 4/.test((await step(F)).name) && !(await F.$('#hGw')) && !(await J.$('#hGw')), '"Not now" / "Without me": nothing changes');
    await propose(J, 'tempo2x15'); await J.click('#raGo'); await J.waitForTimeout(500); ok(/4 × 4/.test((await step(F)).name) && !/4 × 4/.test((await step(J)).name) && !(await F.$('#hGw')), '"Only me" asks nobody');
    ok(!errs.length, 'no page errors', errs.join(' | '));
  } catch (e) { ok(false, 'run', e.message.slice(0, 600)); } finally { await b.close(); srv.kill(); }
  console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
})();
