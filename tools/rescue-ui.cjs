// The 3D view after a lost graphics card (25.12., black screen on an Intel laptop): never black, the ride goes on, a lighter world comes
// back, after the third loss it stays 2D; also while paused. One browser, one world: node tools/rescue-ui.cjs (SHOTS=<dir>)
const { chromium } = require('playwright'), { spawn } = require('node:child_process'), net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', ROUTE = process.env.ROUTE || 'insel_suedsattel';
const LOG = []; let pass = 0, fail = 0; const ok = (n, c, i = '') => { c ? pass++ : fail++; console.log(`${c ? 'OK  ' : 'FAIL'} ${n}${i !== '' ? ' · ' + i : ''}`); }, wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const PORT = await new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); }), BASE = `http://localhost:${PORT}`, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-rs-'));
  let b; const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, RF_DATA: DATA, RIDEFRAME_DATA: DATA }, stdio: 'ignore' }); setTimeout(() => { console.log('FAIL watchdog'); console.log(LOG.slice(-14).join('\n')); b?.process?.()?.kill('SIGKILL'); srv.kill(); process.exit(1); }, (process.env.STACK ? 70000 : 170000)).unref(); // never leaves a browser behind
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/index.html'); break; } catch { await wait(100); } }
    b = await chromium.launch({ args: (process.env.GL || '--use-angle=metal').split(' ') }); const p = await (await b.newContext({ viewport: { width: 960, height: 540 }, serviceWorkers: 'block' })).newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); const log = LOG; p.on('console', m => log.push(new Date().toISOString().slice(14, 23) + ' ' + m.text().slice(0, 200))); p.on('dialog', d => d.accept()); if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
    const shot = n => SHOTS ? p.screenshot({ path: path.join(SHOTS, n + '.png') }) : null;
    await p.goto(`${BASE}/?desktop&noprofile&view=ride&id=${ROUTE}&laptest&auto&at=2000`); await p.waitForFunction(() => window.__ride?.running && window.__ride.player?.renderer, null, { timeout: 150000 }).catch(async e => { console.log(await p.evaluate(() => JSON.stringify({ u: location.href, r: !!window.__ride, run: window.__ride?.running, P: window.__ride?.player?.constructor?.name, t: document.body.innerText.slice(0, 300) })), errs.join('|'), log.slice(-8).join('\n')); throw e; }); await wait(4000); await shot('0_before');
    if (process.env.STACK) { const cd = await p.context().newCDPSession(p); await cd.send('Debugger.enable'); setTimeout(async () => { for (let k = 0; k < 4; k++) { const got = new Promise(r => cd.once('Debugger.paused', r)); cd.send('Debugger.pause'); const e = await got; console.log('STACK ' + e.callFrames.slice(0, 9).map(f => `${f.functionName}@${f.url.split('/').pop()}:${f.location.lineNumber + 1}`).join(' < ')); await cd.send('Debugger.resume'); await wait(1500); } }, 45000).unref(); }
    const st = () => p.evaluate(() => { const r = window.__ride, P = r.player; const c = document.querySelector('canvas.scene'); return { world: !!P.renderer, safe: P.safe || 0, d: Math.round(r.d), n: document.querySelectorAll('canvas.scene').length, res: r._rescues || 0, w: c?.width, fps: P.renderer ? P.renderer.info.render.calls : -1, paused: !!r.paused }; });
    const lose = () => p.evaluate(() => { const g = window.__ride.player.renderer.getContext(); g.getExtension('WEBGL_lose_context').loseContext(); });
    let a = await st(); ok('the world runs', a.world, JSON.stringify(a));
    await lose(); await wait(1200); let x = await st(); await shot('1_lost'); ok('at once the plain view, the ride goes on', !x.world && x.n === 1 && x.d > a.d, JSON.stringify(x));
    await p.waitForFunction(() => window.__ride.player.renderer && !window.__ride._rescuing, null, { timeout: 60000 }); await wait(2500); x = await st(); await shot('2_back'); ok('a lighter world is back', x.world && x.safe === 1 && x.n === 1 && x.fps > 0, JSON.stringify(x));
    await p.evaluate(() => window.__ride._pause()); await wait(400); await lose(); await wait(1000); x = await st(); ok('lost while paused: still paused', x.paused && !x.world, JSON.stringify(x));
    await p.waitForFunction(() => window.__ride.player.renderer && !window.__ride._rescuing, null, { timeout: 60000 }); x = await st(); ok('back while paused, lighter still', x.safe === 2 && x.paused, JSON.stringify(x));
    await p.evaluate(() => window.__ride._resume()); await wait(4000); const y = await st(); ok('riding on after the pause', y.d > x.d, `${x.d} -> ${y.d}`); await shot('3_back2');
    await lose(); await wait(12000); x = await st(); await shot('4_2d'); ok('third loss: stays in the plain view', !x.world && x.n === 1 && x.res === 3 && x.d > y.d, JSON.stringify(x));
    ok('no page errors', !errs.length, errs.slice(0, 4).join(' | '));
  } catch (e) { fail++; console.log('FAIL', e.message); } finally { await b?.close(); srv.kill(); }
  console.log(`${pass} ok, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
