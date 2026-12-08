// Highland Crossing in headless Chromium: loads preview.html?route=highlands70 at a list of positions, waits until the
// world is built, saves a screenshot each and fails on page errors / console errors.
//   NODE_PATH=$(npm root -g) node tools/highlands/shots.cjs <outdir> [extra query, e.g. "fakeassets"] [at:yaw:label,...]
// ROUTE=<id>: another Highland track (highlands_leven, alnwick_loop), default highlands70.
// LIVE=1: no still, plays the preview for 20 s instead and reports the train moving (and errors while streaming).
// Default positions: the viaduct (km 0.1) and castle (km 0.5), Loch Eil with the train (15), Fort William (26.7), Ballachulish bridge (47.3), Glen Coe mist (62), wraiths (63.4).
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..', '..'), OUT = process.argv[2] || path.join(os.tmpdir(), 'hl-shots'), EXTRA = process.argv[3] || '';
const LIST = (process.argv[4] || '60:260/-640/12:viaduct,500:-1328/963/0:castle,15000:0:loch_eil,26700:0:fort_william,47330:0:ballachulish,62000:0:glen_coe,63440:35:wraiths')
  .split(',').map(s => { const [at, yaw, label] = s.split(':'); return { at: +at, yaw: +yaw || 0, yawRaw: yaw || '', label: label || at }; });
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-hl-')), port = await free(), BASE = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA }, stdio: 'ignore' });
  for (let k = 0; k < 100; k++) { try { await fetch(BASE + '/preview.html'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let fails = 0;
  for (const s of LIST) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errs = [], info = [];
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('console', m => { const t = m.text(); if (m.type() === 'error' && !/favicon|404|Failed to load resource/.test(t)) errs.push('console: ' + t); if (/RIDEFRAME (Highlands|Viadukt|Stadt|Kaskaden|Bäume|Schattengeister|Wahrzeichen|Weidetiere)/.test(t)) info.push(t); });
    const look = /\//.test(String(s.yawRaw)) ? '&lookat=' + s.yawRaw.split('/').join(',') : s.yaw ? '&yaw=' + s.yaw : ''; // yaw field: degrees, or x/z/dy to look at a point
    const url = `${BASE}/preview.html?route=${process.env.ROUTE || 'highlands70'}&at=${s.at}${process.env.LIVE ? '' : '&shot'}&noao${look}${EXTRA ? '&' + EXTRA : ''}`;
    const t0 = Date.now();
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 120000 });
      await page.waitForFunction(() => window.__world, null, { timeout: 240000 });
      await page.evaluate(() => Promise.race([window.__world.ready, new Promise(r => setTimeout(r, 200000))]));
      await page.waitForTimeout(2500);
      if (process.env.LIVE) { const s0 = await page.evaluate(() => window.__world.hl?.train?.s); await page.evaluate(() => { (document.querySelector('[data-s="1"]') || document.querySelector('[data-s]'))?.click(); document.getElementById('play').click(); }); await page.waitForTimeout(20000);
        const s1 = await page.evaluate(() => ({ s: window.__world.hl?.train?.s, d: window.__world.d, chunks: window.__world.hl?.chunks.size })); info.push(`live: train ${Math.round(s0)} -> ${Math.round(s1.s)}, rider -> ${Math.round(s1.d)}, chunks ${s1.chunks}`); }
      const st = await page.evaluate(() => { const w = window.__world; return { calls: w._calls, tris: w._tris, train: w.hl?.train ? Math.round(w.hl.train.s) : null, trainVis: w.hl?.train?.units[0].obj.visible, chunks: w.hl?.chunks.size, d: Math.round(w.d), figs: (w.hl?.props || []).filter(o => /figure|schueler|zauber|hexe|wanderer|fischer|dudel|lokf|schaffn|zwerg|ruestung|troll|rind|hirsch|einhorn|kentaur|collie|drache|greif/.test(o.userData.asset || '') && o.visible && Math.hypot(o.position.x - w.camera.position.x, o.position.z - w.camera.position.z) < 200).map(o => (o.userData.asset || '').split('/').pop().replace('.glb', '') + (o.userData.off ? '(off)' : '') + '@' + Math.round(Math.hypot(o.position.x - w.camera.position.x, o.position.z - w.camera.position.z))).join(' ') }; });
      const file = path.join(OUT, `${s.label}.png`); await page.screenshot({ path: file });
      console.log(`${errs.length ? 'FAIL' : 'OK  '} ${s.label} km ${(s.at / 1000).toFixed(1)} ${((Date.now() - t0) / 1000).toFixed(0)} s ${JSON.stringify(st)} -> ${file}`);
    } catch (e) { errs.push('test: ' + e.message); console.log(`FAIL ${s.label}: ${e.message}`); }
    for (const l of info) console.log('     ' + l.slice(0, 200));
    for (const e of errs.slice(0, 8)) console.log('     ' + e.slice(0, 400));
    if (errs.length) fails++;
    await page.close();
  }
  await browser.close(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true });
  process.exit(fails ? 1 : 0);
})();
