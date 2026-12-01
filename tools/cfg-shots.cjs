// 1.12.2 DESIGN STEP (the configurator): the owner's pictures of the screen layouts before the watch is ported. 5_layouts_uhr.png: the
// round fenix 8 47 mm layouts 1 to 6 with ride values, the map screen (free ride: the track; with a route) and a pool swim screen;
// 6_layouts_edge.png: the Edge previews with 4, 6, 8 and 10 fields on both Edge sizes. Drawn by the real screen code (js/watchscreens.js,
// js/edgescreens.js on a js/watchdc.js Dc, plausible numbers of js/watchdemo.js) in headless Chromium at 2x, the layout check
// (tools/watch-layout.mjs check) over every screen; fails when it finds anything. GARMIN_FONTS as in tools/watch-design.cjs.
// 4_konfigurator_handy.png: with PHONE=<dir> (the screenshots of NODE_PATH=$(npm root -g) node tools/watchcfg-ui.cjs <dir>, 390 px at 2x)
// the eight phone views side by side, a short caption over each.
// Usage: NODE_PATH=$(npm root -g) [PHONE=<shots dir>] node tools/cfg-shots.cjs <out dir>
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..'), OUT = process.argv[2] || 'design', GF = process.env.GARMIN_FONTS || '';
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.html': 'text/html' };
const FONTS = [['RFW RCB', 'RobotoCondensed-Bold.ttf'], ['RFW Bionic', 'Bionic_semibold.ttf'], ['RFW Roboto', 'Roboto-Regular.ttf']];
const real = GF && FONTS.every(([, f]) => fs.existsSync(path.join(GF, f)));
const PAGE = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: 'Archivo'; src: url(/fonts/archivo-latin.woff2) format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
${real ? FONTS.map(([n, f]) => `@font-face { font-family: '${n}'; src: url(/__gf/${f}); }`).join('\n') : ''}
body { margin: 0; background: #000; }</style><body><script type="module">
import { Dc, EDGE } from '/js/watchdc.js'; import { dataPage, palette, recRing, pageDots } from '/js/watchscreens.js'; import { edgePage, edgePalette } from '/js/edgescreens.js';
import { demoFlow, NOW } from '/js/watchdemo.js'; import { check } from '/tools/watch-layout.mjs';
const Z = 2, DEV = 'fenix8solar47mm';
// [caption, sport, ids, flow options]
const ROUND = [['1 field', 'ride', ['power3s']], ['2 fields', 'ride', ['power3s', 'hr']], ['3 fields', 'ride', ['power3s', 'speed', 'hr']],
  ['4 fields', 'ride', ['power3s', 'speed', 'hr', 'dist']], ['5 fields: header line + 4', 'ride', ['time', 'power3s', 'speed', 'hr', 'dist']],
  ['6 fields (new): 1 + 2 + 2 + 1', 'ride', ['power3s', 'speed', 'hr', 'cadence', 'dist', 'time']], ['4 with a graphic: HR zone bar', 'ride', ['lapPower', 'hrBar', 'lapTime', 'cadence']],
  ['1 graphic: elevation profile', 'ride', ['elev']],
  ['Map (new): free ride, the track so far', 'ride', 'map'], ['Map with a route: next turn, km left', 'ride', 'map', { route: true }],
  ['Pool swim (new)', 'swim', ['time', 'swDist', 'pace100', 'lengths']], ['Pool swim, 6 fields', 'swim', ['time', 'swDist', 'pace100', 'lengths', 'restT', 'strokeRate']]];
const E_IDS = ['power3s', 'speed', 'hr', 'time', 'dist', 'cadence', 'avgPower', 'climb', 'np', 'kcal'];
const caption = (g, t, x, y, w) => { g.fillStyle = '#eee'; g.font = '600 19px system-ui'; const words = t.split(' '); let ln = '', ly = y;
  for (const wd of words) { if (g.measureText(ln + ' ' + wd).width > w && ln) { g.fillText(ln, x, ly); ln = wd; ly += 24; } else ln = ln ? ln + ' ' + wd : wd; } if (ln) g.fillText(ln, x, ly); };
const head = (g, title, note, pad) => { g.fillStyle = '#fff'; g.font = '700 30px system-ui'; g.fillText(title, pad, 42); const w = g.measureText(title).width; g.fillStyle = '#888'; g.font = '18px system-ui'; g.fillText(note, pad + w + 24, 42); };
window.sheets = async note => {
  await document.fonts.load('700 20px "RFW RCB"'); await document.fonts.load('600 20px "RFW Bionic"'); await document.fonts.load('700 20px Archivo'); await document.fonts.ready;
  const out = [], P = palette(false);
  { // the round watch
    const S = 260, W = S * Z, cols = 4, pad = 28, cap = 64, hd = 66, rows = Math.ceil(ROUND.length / cols), cv = document.createElement('canvas'), bad = [];
    cv.width = cols * (W + pad) + pad; cv.height = hd + rows * (W + cap + pad); const g = cv.getContext('2d'); g.fillStyle = '#161616'; g.fillRect(0, 0, cv.width, cv.height);
    head(g, 'Watch screens: the layouts', 'fenix 8 Solar 47 mm, 260 px MIP · ' + note + ' · RIDEFRAME 1.12.2 design', pad);
    ROUND.forEach(([t, sp, ids, o], i) => {
      const F = demoFlow(sp, o || {}), c = document.createElement('canvas'); c.width = c.height = W; const cg = c.getContext('2d'); cg.scale(Z, Z);
      const dc = new Dc({ dev: DEV, g: cg }); cg.fillStyle = '#000'; cg.fillRect(0, 0, S, S); cg.save(); cg.beginPath(); cg.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); cg.clip();
      dataPage(dc, F, S, P, ids, F.rec, NOW); recRing(dc, S, P, true); pageDots(dc, S, P, 4, 1); cg.restore();
      for (const f of check(dc)) bad.push(t + ': ' + f.kind + ': ' + f.msg);
      const x = pad + (i % cols) * (W + pad), y = hd + Math.floor(i / cols) * (W + cap + pad);
      g.fillStyle = '#000'; g.beginPath(); g.arc(x + W / 2, y + W / 2, W / 2 + 6, 0, Math.PI * 2); g.fill(); g.drawImage(c, x, y);
      g.strokeStyle = '#3a3a3a'; g.lineWidth = 6; g.beginPath(); g.arc(x + W / 2, y + W / 2, W / 2 + 3, 0, Math.PI * 2); g.stroke();
      caption(g, t, x, y + W + 32, W);
    });
    out.push({ file: '5_layouts_uhr.png', bad, png: cv.toDataURL('image/png') });
  }
  { // the Edges: 4, 6, 8, 10 fields, a row per size
    const L = [4, 6, 8, 10], devs = ['edge540', 'edge1040'], pad = 32, cap = 46, hd = 66, bad = [], z = Z * .8, cw = Math.max(...devs.map(d => EDGE[d].W)) * z;
    const cv = document.createElement('canvas'); cv.width = pad + L.length * (cw + pad); cv.height = hd + devs.reduce((a, d) => a + EDGE[d].H * z + cap + pad, 0);
    const g = cv.getContext('2d'); g.fillStyle = '#161616'; g.fillRect(0, 0, cv.width, cv.height);
    head(g, 'Bike computer screens: Edge', 'ride values · ' + note, pad);
    let y = hd + 8;
    for (const d of devs) {
      const E = EDGE[d];
      L.forEach((n, i) => {
        const c = document.createElement('canvas'); c.width = E.W * z; c.height = E.H * z; const cg = c.getContext('2d'); cg.scale(z, z);
        const dc = new Dc({ dev: d, g: cg }), F = demoFlow('ride'); edgePage(dc, F, edgePalette(), E_IDS.slice(0, n), F.rec, NOW);
        for (const f of check(dc)) bad.push(d + ' ' + n + ': ' + f.kind + ': ' + f.msg);
        const x = pad + i * (cw + pad) + (cw - E.W * z) / 2; g.fillStyle = '#3a3a3a'; g.beginPath(); g.roundRect(x - 8, y - 8, E.W * z + 16, E.H * z + 16, 14); g.fill(); g.drawImage(c, x, y);
        caption(g, n + ' fields · ' + E.name + ' (' + E.W + ' x ' + E.H + ')', pad + i * (cw + pad), y + E.H * z + 36, cw + pad);
      });
      y += E.H * z + cap + pad;
    }
    out.push({ file: '6_layouts_edge.png', bad, png: cv.toDataURL('image/png') });
  }
  return out;
};
window.ready = true;
</script>`;
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(), p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route('http://rf.test/**', async r => {
    const u = new URL(r.request().url()).pathname;
    if (u === '/shots.html') return r.fulfill({ body: PAGE, contentType: 'text/html' });
    if (u.startsWith('/__gf/') && real) return r.fulfill({ body: fs.readFileSync(path.join(GF, path.basename(u))), contentType: 'font/ttf' });
    const f = path.join(ROOT, path.normalize(u)); if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
  });
  await p.goto('http://rf.test/shots.html'); await p.waitForFunction(() => window.ready, null, { timeout: 10000 }).catch(() => {});
  if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
  const res = await p.evaluate(n => window.sheets(n), real ? 'device fonts' : 'preview font');
  const PH = process.env.PHONE || '';
  if (PH) { // the phone views, captioned, four a row
    const L = [['1_devices', 'Devices: watch and bike computer'], ['2_activities', 'The watch\'s activities'], ['3_ride_screen1', 'Ride, screen 1: swipe, tap a value'], ['4_values', 'The values, grouped'],
      ['5_layout6', 'Layout 6'], ['6_add', 'The last card adds a screen'], ['7_options', 'Options of the ride'], ['8_edge', 'Edge: its own screens, up to 10']];
    const imgs = L.map(([f, t]) => ['data:image/png;base64,' + fs.readFileSync(path.join(PH, `phone_${f}.png`)).toString('base64'), t]);
    res.push(await p.evaluate(async imgs => {
      const ld = u => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = u; }), I = await Promise.all(imgs.map(x => ld(x[0])));
      const w = I[0].width, h = I[0].height, pad = 40, cap = 90, hd = 100, cols = 4, rows = Math.ceil(I.length / cols), cv = document.createElement('canvas');
      cv.width = pad + cols * (w + pad); cv.height = hd + rows * (h + cap + pad); const g = cv.getContext('2d'); g.fillStyle = '#161616'; g.fillRect(0, 0, cv.width, cv.height);
      g.fillStyle = '#fff'; g.font = '700 52px system-ui'; g.fillText('Screen configurator on the phone', pad, 70);
      I.forEach((im, i) => { const x = pad + (i % cols) * (w + pad), y = hd + Math.floor(i / cols) * (h + cap + pad);
        g.fillStyle = '#eee'; g.font = '600 38px system-ui'; g.fillText((i + 1) + '  ' + imgs[i][1], x, y + 56); g.drawImage(im, x, y + cap); g.strokeStyle = '#3a3a3a'; g.lineWidth = 4; g.strokeRect(x, y + cap, w, h); });
      return { file: '4_konfigurator_handy.png', bad: [], png: cv.toDataURL('image/png') };
    }, imgs));
  }
  let bad = 0;
  for (const s of res) { fs.writeFileSync(path.join(OUT, s.file), Buffer.from(s.png.split(',')[1], 'base64')); console.log(path.join(OUT, s.file) + (s.bad.length ? '\n  ' + s.bad.join('\n  ') : '')); bad += s.bad.length; }
  if (errs.length) console.error(errs.join('\n'));
  await b.close();
  if (bad || errs.length) process.exit(1);
})();
