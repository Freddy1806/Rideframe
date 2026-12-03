// 1.12. DESIGN STEP: the owner's pictures of the new screens before they are built on the watch ("design first, then function"): the
// sheets of tools/watch-scenes.mjs DESIGN, each one PNG with the round fenix 8 47 mm screens (font scale 1, drawn at 2x for sharp text)
// in a grid, a short caption under each. The drawing path of tools/watch-sheets.cjs / watch-storeshots.cjs: js/watchscreens.js on a
// js/watchdc.js Dc in headless Chromium; with GARMIN_FONTS (RobotoCondensed-Bold.ttf, Bionic_semibold.ttf, Roboto-Regular.ttf, never
// committed) in the watch's fonts, else the preview's look-alike. Fails when the layout check finds anything in a design scene.
// Usage: NODE_PATH=$(npm root -g) node tools/watch-design.cjs <out dir>
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..'), OUT = process.argv[2] || 'design', DEVICE = 'fenix8solar47mm', SCALE = 1, Z = 2;
const GF = process.env.GARMIN_FONTS || '';
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.html': 'text/html' };
const FONTS = [['RFW RCB', 'RobotoCondensed-Bold.ttf'], ['RFW Bionic', 'Bionic_semibold.ttf'], ['RFW Roboto', 'Roboto-Regular.ttf']];
const real = GF && FONTS.every(([, f]) => fs.existsSync(path.join(GF, f)));
const PAGE = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: 'Archivo'; src: url(/fonts/archivo-latin.woff2) format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
${real ? FONTS.map(([n, f]) => `@font-face { font-family: '${n}'; src: url(/__gf/${f}); }`).join('\n') : ''}
body { margin: 0; background: #000; }</style><body><script type="module">
import { Dc } from '/js/watchdc.js'; import { screen, palette } from '/js/watchscreens.js'; import { DESIGN, NOW } from '/tools/watch-scenes.mjs'; import { check } from '/tools/watch-layout.mjs';
window.sheets = async (dev, k, z, note) => {
  await document.fonts.load('700 20px "RFW RCB"'); await document.fonts.load('600 20px "RFW Bionic"'); await document.fonts.load('400 20px "RFW Roboto"'); await document.fonts.load('700 20px Archivo'); await document.fonts.ready;
  const S = (await import('/js/watchfontdata.js')).DEV[dev].S, W = S * z, out = [];
  for (const [file, title, list, opt] of DESIGN) {
    // 1.13.3 (8_concept.png, opt.concept): one row, the RIDEFRAME colours (ink, paper, grey, orange the only accent), under each screen
    // its name and what START / BACK / UP-DOWN / a tap do there (sc[3])
    const cc = !!(opt && opt.concept), INK = '#0b0b0b', PAPER = '#f4f4ef', GREY = '#8b8b85', ORANGE = '#ff5a1f';
    const cols = opt && opt.cols ? opt.cols : (cc ? list.length : 4), rows = Math.ceil(list.length / cols), pad = cc ? 40 : 28, cap = cc ? 250 : 70, head = cc ? 96 : 64, cv = document.createElement('canvas');
    cv.width = cols * (W + pad) + pad; cv.height = head + rows * (W + cap + pad); const g = cv.getContext('2d');
    g.fillStyle = cc ? INK : '#161616'; g.fillRect(0, 0, cv.width, cv.height);
    if (cc) {
      g.fillStyle = PAPER; g.font = '700 40px Archivo, system-ui'; g.fillText(title, pad, 58); const tw = g.measureText(title).width;
      g.fillStyle = ORANGE; g.fillRect(pad, 72, 56, 5);
      g.fillStyle = GREY; g.font = '22px Archivo, system-ui'; g.fillText('START confirms or stops · BACK goes back, a lap while recording · UP / DOWN move or page · swipes page while recording, never lap or exit', pad + tw + 40, 58);
    } else {
      g.fillStyle = '#fff'; g.font = '700 30px system-ui'; g.fillText(title, pad, 40); g.fillStyle = '#888'; g.font = '18px system-ui';
      g.fillText('fenix 8 Solar 47 mm, 260 px MIP, font size 1 · ' + note + ' · RIDEFRAME watch design 1.12.', pad + g.measureText(title).width * 1.75 + 24, 40);
    }
    const bad = [];
    list.forEach((sc, i) => {
      const o = sc[2](), c = document.createElement('canvas'); c.width = c.height = W; const cg = c.getContext('2d'); cg.scale(z, z);
      const dc = new Dc({ dev, scale: k, g: cg }); cg.save(); cg.beginPath(); cg.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); cg.clip();
      screen(dc, o.F, palette(dev.startsWith('fr265')), o.now ?? NOW, o.sum ?? null, { hasTouch: true, ...(o.ui || {}) }); cg.restore();
      for (const f of check(dc)) bad.push(sc[0] + ': ' + f.kind + ': ' + f.msg);
      const x = pad + (i % cols) * (W + pad), y = head + Math.floor(i / cols) * (W + cap + pad);
      g.fillStyle = '#000'; g.beginPath(); g.arc(x + W / 2, y + W / 2, W / 2 + 6, 0, Math.PI * 2); g.fill(); g.drawImage(c, x, y);
      g.strokeStyle = cc ? '#2a2a28' : '#3a3a3a'; g.lineWidth = 6; g.beginPath(); g.arc(x + W / 2, y + W / 2, W / 2 + 3, 0, Math.PI * 2); g.stroke();
      if (cc) {
        g.fillStyle = PAPER; g.font = '700 26px Archivo, system-ui'; g.fillText(sc[1], x, y + W + 44);
        (sc[3] || []).forEach(([key, act], j) => {
          const ly = y + W + 86 + j * 34;
          g.fillStyle = key === 'START' ? ORANGE : GREY; g.font = '700 19px Archivo, system-ui'; g.fillText(key, x, ly);
          g.fillStyle = PAPER; g.font = '21px Archivo, system-ui'; g.fillText(act, x + 128, ly);
        });
        return;
      }
      g.fillStyle = '#eee'; g.font = '600 19px system-ui'; const words = sc[1].split(' '); let ln = '', ly = y + W + 30;
      for (const w of words) { if (g.measureText(ln + ' ' + w).width > W && ln) { g.fillText(ln, x, ly); ln = w; ly += 24; } else ln = ln ? ln + ' ' + w : w; }
      if (ln) g.fillText(ln, x, ly);
    });
    out.push({ file, bad, png: cv.toDataURL('image/png') });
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
    if (u === '/design.html') return r.fulfill({ body: PAGE, contentType: 'text/html' });
    if (u.startsWith('/__gf/') && real) return r.fulfill({ body: fs.readFileSync(path.join(GF, path.basename(u))), contentType: 'font/ttf' });
    const f = path.join(ROOT, path.normalize(u)); if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
  });
  await p.goto('http://rf.test/design.html'); await p.waitForFunction(() => window.ready, null, { timeout: 10000 }).catch(() => {});
  if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
  const res = await p.evaluate(([d, k, z, note]) => window.sheets(d, k, z, note), [DEVICE, SCALE, Z, real ? 'device fonts' : 'preview font']);
  let bad = 0;
  for (const s of res) { fs.writeFileSync(path.join(OUT, s.file), Buffer.from(s.png.split(',')[1], 'base64')); console.log(path.join(OUT, s.file) + (s.bad.length ? '\n  ' + s.bad.join('\n  ') : '')); bad += s.bad.length; }
  console.log(`${DEVICE}, font scale ${SCALE}, ${real ? 'device fonts' : 'preview font (GARMIN_FONTS not set)'}, ${res.length} sheets -> ${OUT}`);
  if (errs.length) console.error(errs.join('\n'));
  await b.close();
  if (bad || errs.length) process.exit(1);
})();
