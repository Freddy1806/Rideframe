// Frame-cost profile of the 3D world, for weak integrated graphics (owner 23.12.: "it stutters on my father's i7 8th gen
// laptop on the lowest level"). Starts its own serve.mjs, opens a ride headless, stops the page's own draw loop and then
// renders single frames by hand at fixed points of the route, each finished with gl.finish(), so a frame's time is the real
// cost of that frame. Headless Chromium draws in software (SwiftShader): the absolute numbers are far from a laptop's, but
// every pixel and every vertex is paid for, so the *shares* (what a switch saves) show where the time goes.
// Usage: NODE_PATH=$(npm root -g) node tools/world-perf.cjs [--route kurz] [--mode leer] [--w 1280 --h 720] [--at 300,1500,4000]
//        [--frames 6] [--variants base,noshadow,...] [--shots dir] [--query "&x=1"]
const { chromium } = require('playwright');
const { spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ROUTE = arg('route', 'kurz'), MODE = arg('mode', 'leer'), W = +arg('w', 1280), H = +arg('h', 720), FR = +arg('frames', 6);
const AT = arg('at', '300,1500,4000').split(',').map(Number), SHOTS = arg('shots', ''), QUERY = arg('query', '');
const VARS = arg('variants', 'base').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const wait = ms => new Promise(r => setTimeout(r, ms));

// switches applied inside the page before the measured frames (each returns an undo)
const SWITCH = {
  base: () => () => {},
  noshadow: () => { const w = window.__world, l = w.light, was = l.castShadow; l.castShadow = false; return () => { l.castShadow = was; }; },
  nowater: () => { const w = window.__world.water, v = w.visible; w.visible = false; return () => { w.visible = v; }; },
  nosky: () => { const w = window.__world, L = [w.sky, w.clouds, w.cumulus, w.mist, w.sunGlow, w.streaks], v = L.map(o => o.visible); L.forEach(o => o.visible = false); return () => L.forEach((o, i) => o.visible = v[i]); },
  noclouds: () => { const w = window.__world, L = [w.clouds, w.cumulus, w.mist], v = L.map(o => o.visible); L.forEach(o => o.visible = false); return () => L.forEach((o, i) => o.visible = v[i]); },
  noterrain: () => { const w = window.__world, L = []; w.scene.traverse(o => { if (o.isMesh && (o.material === w.terrainMat || o.material === w.skirtMat || o.material === w.farMat)) L.push(o); }); const v = L.map(o => o.visible); L.forEach(o => o.visible = false); return () => L.forEach((o, i) => o.visible = v[i]); },
  nofar: () => { const w = window.__world, L = []; w.scene.traverse(o => { if (o.isMesh && o.material === w.farMat) L.push(o); }); const v = L.map(o => o.visible); L.forEach(o => o.visible = false); return () => L.forEach((o, i) => o.visible = v[i]); },
  nograss: () => { const w = window.__world, L = []; w.scene.traverse(o => { if (o.isMesh && (o.material === w.clumpMat || w.tuftMats.includes(o.material) || o.material === w.shrubMat)) L.push(o); }); const v = L.map(o => o.visible); L.forEach(o => o.visible = false); return () => L.forEach((o, i) => o.visible = v[i]); },
  noprops: () => { const w = window.__world, L = (w.props || []).slice(), v = L.map(o => o.visible), cull = w._cullT; L.forEach(o => o.visible = false); w._cullT = 1e12; return () => { L.forEach((o, i) => o.visible = v[i]); w._cullT = cull; }; },
  noroad: () => { const w = window.__world, L = []; w.scene.traverse(o => { if (o.isMesh && o.material === w.roadMat) L.push(o); }); const v = L.map(o => o.visible); L.forEach(o => o.visible = false); return () => L.forEach((o, i) => o.visible = v[i]); },
  noshrub: () => { const w = window.__world, L = []; w.scene.traverse(o => { if (o.isMesh && o.material === w.shrubMat) L.push(o); }); const v = L.map(o => o.visible); L.forEach(o => o.visible = false); return () => L.forEach((o, i) => o.visible = v[i]); },
  norock: () => { const w = window.__world, L = []; w.scene.traverse(o => { if (o.isMesh && o.material === w.rockMat) L.push(o); }); const v = L.map(o => o.visible); L.forEach(o => o.visible = false); return () => L.forEach((o, i) => o.visible = v[i]); },
  half: () => { const w = window.__world, r = w.renderer, p = r.getPixelRatio(); r.setPixelRatio(p * 0.5); w._w = 0; return () => { r.setPixelRatio(p); w._w = 0; }; },
  noenv: () => { const w = window.__world, s = w.scene, e = s.environmentIntensity; s.environmentIntensity = 0; return () => { s.environmentIntensity = e; }; },
};

(async () => {
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-perf-')), port = await free(), BASE = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, ['serve.mjs'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), UE_PORT: String(await free()), RIDEFRAME_DATA: DATA, RIDEFRAME_INVITE: '' }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/account/ping'); break; } catch { await wait(100); } }
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const out = { route: ROUTE, mode: MODE, size: [W, H], points: [] };
  try {
    const ctx = await b.newContext({ viewport: { width: W, height: H } });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    const logs = []; p.on('console', m => { const t = m.text(); if (/^RIDEFRAME/.test(t)) logs.push(t); });
    await p.goto(`${BASE}/?desktop&noprofile&laptest&mode=${MODE}${QUERY}`); await p.waitForTimeout(700);
    const t0 = Date.now();
    await p.click('.tab[data-view="library"]'); await p.click(`.card[data-id="${ROUTE}"]`); await p.waitForSelector('#rideBtn'); await p.click('#rideBtn');
    await p.waitForFunction(() => window.__ride?.running && window.__world, null, { timeout: 600000 });
    await p.evaluate(() => { window.__world.sleep = true; window.__world.autoQ = false; });
    await p.waitForFunction(() => !document.querySelector('.countdown'), null, { timeout: 600000 }).catch(() => {});
    out.loadS = +((Date.now() - t0) / 1000).toFixed(1);
    out.gl = await p.evaluate(() => { const w = window.__world, gl = w.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info');
      return { renderer: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?', pixelRatio: w.renderer.getPixelRatio(), buffer: [w.c.width, w.c.height], quality: w.quality, samples: gl.getParameter(gl.SAMPLES), antialias: gl.getContextAttributes().antialias, lite: w.lite ?? null }; });
    for (const d of AT) {
      // go there: scene clock to the point, then frames until the ground around it is built
      const built = await p.evaluate(async ({ d }) => {
        const w = window.__world, t = d / (w.track.length || 1) * w.duration; // the track clock runs evenly over the distance
        w.currentTime = t; w.paused = true; let n = 0, last = -1, same = 0; const pr0 = w.renderer.getPixelRatio(); w.renderer.setPixelRatio(0.08); w._w = 0; // building frames tiny: only the tile queue matters here
        const t0 = performance.now();
        while (n < 400 && same < 6) { w.render(performance.now() / 1000, 1 / 30); n++; await new Promise(r => setTimeout(r, 0)); const q = (w.queue?.length || 0); if (q === 0 && w.tiles.size === last) same++; else same = 0; last = w.tiles.size; }
        w.renderer.setPixelRatio(pr0); w._w = 0; return { n, tiles: w.tiles.size, ms: Math.round(performance.now() - t0), d: Math.round(w.d) };
      }, { d });
      const pt = { at: d, built, variants: {} };
      for (const v of VARS) {
        const names = v.split('+');
        const r = await p.evaluate(async ({ names, src, FR }) => {
          const w = window.__world, r = w.renderer, gl = r.getContext(), SW = Object.fromEntries(Object.entries(src).map(([k, s]) => [k, (0, eval)('(' + s + ')')]));
          const undo = names.map(n => SW[n]()); const px = new Uint8Array(4);
          const fin = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
          for (let i = 0; i < 3; i++) { w.render(performance.now() / 1000, 1 / 30); fin(); } // settle (shader compiles, shadow cadence)
          const cpu = [], all = []; let calls = 0, tris = 0;
          for (let i = 0; i < FR; i++) { const a = performance.now(); w.render(a / 1000, 1 / 30); const m = performance.now(); fin(); const e = performance.now(); cpu.push(m - a); all.push(e - a); calls = Math.max(calls, r.info.render.calls); tris = Math.max(tris, r.info.render.triangles); await new Promise(q => setTimeout(q, 0)); }
          all.sort((x, y) => x - y); cpu.sort((x, y) => x - y);
          const res = { ms: +all[all.length >> 1].toFixed(1), max: +all[all.length - 1].toFixed(1), js: +cpu[cpu.length >> 1].toFixed(1), calls, tris, geo: r.info.memory.geometries, tex: r.info.memory.textures, prog: r.info.programs.length, buf: [w.c.width, w.c.height] };
          undo.reverse().forEach(u => u()); return res;
        }, { names, src: Object.fromEntries(Object.entries(SWITCH).map(([k, f]) => [k, f.toString()])), FR });
        pt.variants[v] = r; console.error(d, v, r.ms, r.calls, r.tris);
        if (SHOTS) { await p.evaluate(({ names, src }) => { const w = window.__world, undo = names.map(n => (0, eval)('(' + src[n] + ')')()); w.render(performance.now() / 1000, 1 / 30); window.__png = w.c.toDataURL('image/jpeg', 0.9); undo.reverse().forEach(u => u()); }, { names, src: Object.fromEntries(Object.entries(SWITCH).map(([k, f]) => [k, f.toString()])) }); const u = await p.evaluate(() => window.__png); fs.writeFileSync(`${SHOTS}/${ROUTE}_${MODE}_${d}${v === 'base' ? '' : '_' + v}.jpg`, Buffer.from(u.split(',')[1], 'base64')); }
      }
      out.points.push(pt); if (arg('out', '')) fs.writeFileSync(arg('out', ''), JSON.stringify(out));
    }
    out.heapMB = await p.evaluate(() => Math.round((performance.memory?.usedJSHeapSize || 0) / 1e6));
    out.errors = errs; out.logs = logs.slice(-6);
  } finally { await b.close(); srv.kill(); }
  console.log(JSON.stringify(out, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
