// 1.13.3 (the owner on the fenix 8 Solar 47 mm: "much slower than Garmin's own apps"): what a frame keeps for the next (js/watchscreens.js
// FM, PF, MX, LC.ps; garmin/source/Draw.mc gFm, gPf, gMx, gPs, cacheFor) never changes what is drawn, a new watch or font size empties it, the
// recording pages ask the watch for no font metrics and few measurements a frame, and the icons sit on whole pixels with dots of 2 px or more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Dc, DEVICES } from '../js/watchdc.js';
import { DEV as FONTS } from '../js/watchfontdata.js';
import { screen, palette, FM, PF, MX, LC, cacheFor, shape, wheelRows, icon, heart, ri, rr, up } from '../js/watchscreens.js';
import { handle, SCR, listItems } from '../js/watchflow.js';
import { SCENES, NOW } from './watch-scenes.mjs';
import { RUNS } from './watch-layout.mjs';
import { CASES, frames, DEV } from './watch-perf.mjs';

const rd = f => readFileSync(new URL('../garmin/' + f, import.meta.url), 'utf8');
const forget = () => { FM.k = '-'; FM.m = {}; PF.m = new Map(); MX.m = new Map(); LC.t = LC.c = LC.f = LC.ps = null; };
/** what a Dc got: every text (its place, font, colour, marks) and every shape */
const drawn = dc => JSON.stringify([dc.texts, dc.shapes]);
function draw(o, dev, k) { const dc = new Dc({ dev, scale: k }); screen(dc, o.F, palette(dev.startsWith('fr265')), o.now ?? NOW, o.sum ?? null, { hasTouch: true, ...(o.ui || {}) }); return dc; }

test('1.13.3 caches: every screen and state drawn with the caches warm is drawn exactly as with them empty, on every watch and font size', () => {
  const bad = [];
  for (const [dev, k] of RUNS) for (const sc of SCENES) {
    forget(); const cold = drawn(draw(sc[2](), dev, k)); const warm = drawn(draw(sc[2](), dev, k)); // the second: everything from the caches
    if (cold !== warm) bad.push(`${sc[0]} on ${dev}@${k}`);
  }
  assert.deepEqual(bad, []);
});
test('1.13.3 caches: the screens in a row on changing watches (the caches empty themselves) equal each screen drawn alone', () => {
  const bad = [], order = SCENES.slice(0, 60);
  for (let i = 0; i < order.length; i++) {
    const [dev, k] = RUNS[i % RUNS.length], sc = order[i], a = drawn(draw(sc[2](), dev, k)); forget(); const b = drawn(draw(sc[2](), dev, k));
    if (a !== b) bad.push(`${sc[0]} on ${dev}@${k}`);
  }
  assert.deepEqual(bad, []);
});
test('1.13.3 caches: 30 seconds of every screen of watch-perf (the clock and the distance go on) equal the frames drawn with empty caches', () => {
  for (const [name, make] of CASES) {
    const F = make(), R = F.rec || F.tr, t0 = R ? R.t : 0;
    for (let i = 0; i < 30; i++) {
      if (R && F.scr !== SCR.PAUSE) { R.t = t0 + i * 97; if (F.rec) F.rec.d += 1234; } // 97 s a frame: the values change shape (9:59 -> 10:00 ...)
      const o = { F, now: NOW + i * 97, sum: { pts: 245, delta: 12 } }, a = drawn(draw(o, DEV, 1)); forget(); const b = drawn(draw(o, DEV, 1));
      assert.equal(a, b, `${name}, frame ${i}`);
    }
  }
});
test('1.13.3 caches: a new watch or font size empties them; the metrics are the new font\'s', () => {
  const d1 = new Dc({ dev: 'fenix8solar47mm', scale: 1 }), d2 = new Dc({ dev: 'fenix8solar47mm', scale: 1.45 });
  cacheFor(d1); const u1 = up(d1, 'XTINY'); PF.m.set('x', ['x', null]); MX.m.set('y', 1);
  assert.equal(up(d2, 'XTINY'), d2.getFontHeight('XTINY') / 2 - .16 * d2.getFontAscent('XTINY'), 'the larger font size: its own metrics');
  assert.notEqual(u1, up(d2, 'XTINY')); assert.equal(PF.m.size, 0, 'the fitted texts are gone'); assert.equal(MX.m.size, 0, 'the choices are gone');
  assert.equal(shape('1:23:45'), '0:00:00'); assert.equal(shape('--'), '--'); assert.equal(shape('102.5 kg'), '000.0 kg');
  for (const f of Object.values(FONTS)) for (const id of ['NUMBER_MILD', 'NUMBER_MEDIUM', 'NUMBER_HOT', 'NUMBER_THAI_HOT', 'XTINY', 'SMALL']) { // shape keys: the digits are one width
    const dc = new Dc({ dev: Object.keys(FONTS).find(k => FONTS[k] === f) }); const w = dc.getTextWidthInPixels('0', id);
    for (const c of '123456789') assert.equal(dc.getTextWidthInPixels(c, id), w, `${dc.dev} ${id} ${c}`);
  }
});
test('1.13.3 the exercise list\'s sub line is kept with the list model and made again after a set', () => {
  forget();
  const F = CASES.find(c => c[0] === 'pick')[1](), sub = () => { const dc = new Dc({ dev: DEV }); screen(dc, F, palette(false), NOW, null, { hasTouch: true }); return dc.texts.map(t => t.t); };
  F.sel = 0; assert.equal(listItems(F)[0], 'Recent'); handle(F, 'start', NOW); assert.equal(F.pgrp >= 0, true, '1.14.3: into Recent');
  F.sel = 0; const a = sub(); assert.ok(a.some(t => t.startsWith('Last ')), a.join(' / '));
  handle(F, 'start', NOW); for (let k = 0; k < 3 && !F.sets.length; k++) handle(F, 'start', NOW); assert.equal(F.sets.length, 1);
  handle(F, 'back', NOW + 5); if (F.scr !== SCR.PICK) handle(F, 'back', NOW + 5); assert.equal(F.scr, SCR.PICK);
  F.sel = listItems(F).findIndex(n => n === F.setup.ex[F.sets[0] ? F.setup.ex.findIndex(e => e.id === F.sets[0].ex) : 0].n);
  const b = sub(); assert.ok(b.some(t => /^1 done/.test(t)), b.join(' / '));
});
test('1.13.3 wheelRows: only the rows near pos are walked, the same rows as the walk over the whole list', () => {
  const ref = (S, pos, n, pitch, gb) => { const a = Math.asin(pitch / .42), out = []; for (let i = 0; i < n; i++) { const d = i - pos; if (d <= -2.5 || d >= 2.5) continue; const x = a * d > 1.5 ? 1.5 : (a * d < -1.5 ? -1.5 : a * d); out.push([i, d, S * .5 + S * .42 * Math.sin(x) + (d > 0 ? gb * (d < 1 ? d : 1) : 0)]); } return out; };
  for (const n of [0, 1, 2, 5, 24, 60]) for (let pos = -0.6; pos < n + .6; pos += .17) assert.deepEqual(wheelRows(260, pos, n, .17, 12), ref(260, pos, n, .17, 12), `n ${n} pos ${pos}`);
});
test('1.13.3 the recording pages and the lists: no font metric calls once warm, few measurements a frame (watch-perf)', () => {
  const f = Object.fromEntries(CASES.map(([n, m]) => [n, frames(m, 6)]));
  for (const [n, r] of Object.entries(f)) assert.equal(r.nM, 0, `${n}: ${r.nM} font metric calls`);
  const max = { 'data-page': 10, 'data-4': 6, 'data-grid': 14, 'trec-target': 8, 'trec-free': 6, pick: 3, menu: 2, tpick2: 2, pause: 2 };
  for (const [n, m] of Object.entries(max)) assert.ok(f[n].nW <= m, `${n}: ${f[n].nW} measurements a frame (at most ${m})`);
});
test('1.13.3 icons on whole pixels, every dot and ring at least 2 px, at every size the screens use, on every watch', () => {
  for (const dev of DEVICES) {
    const S = new Dc({ dev }).getWidth();
    for (const k of ['run', 'ride', 'trainer', 'kraft', 'more']) for (const s of [.045, .06, .075, .085, .12]) {
      const dc = new Dc({ dev }); icon(dc, k, S * .25 + .37, S * .5 + .61, S * s, 0xFFFFFF);
      for (const h of dc.shapes) {
        if (h.k === 'disc' || h.k === 'ring') { assert.ok(h.r >= 2, `${dev} ${k} ${s}: radius ${h.r}`); for (const v of [h.x, h.y, h.r]) assert.ok(Number.isInteger(v), `${dev} ${k} ${s}: ${v}`); }
        if (h.k === 'line') for (const v of [h.x0, h.y0, h.x1, h.y1]) assert.ok(Number.isInteger(v), `${dev} ${k} ${s}: line ${v}`);
      }
      if (k === 'run') assert.ok(dc.shapes.some(h => h.k === 'disc'), 'the runner has a head');
    }
    for (const s of [.03, .034, .036, .045, .06, .1]) { const dc = new Dc({ dev }); heart(dc, S * .3 + .4, S * .4 + .7, S * s, 0); for (const h of dc.shapes) if (h.k === 'disc') assert.ok(h.r >= 2 && Number.isInteger(h.x) && Number.isInteger(h.y), `${dev} heart ${s}`); }
  }
  assert.deepEqual([ri(1.49), ri(1.5), rr(.4), rr(1.5), rr(2.6)], [1, 2, 2, 2, 3]);
});
test('1.13.3 Monkey C: the same caches, the icons on whole pixels, the resume pill gone', () => {
  const d = rd('source/Draw.mc'), fd = rd('source/FlowDelegate.mc'), fl = rd('source/Flow.mc'), body = n => d.slice(d.indexOf('function ' + n + '('), d.indexOf('\n    }\n', d.indexOf('function ' + n + '(')));
  for (const s of ['dc.clear(); cacheFor(dc);', 'function cacheFor(dc as Dc) as Void', 'function fmk(dc as Dc, f) as Array<Float>', 'function pf(dc as Dc, t as String, f, w, u as Boolean) as String',
    'function valDraw(', 'function shape(t as String) as String', 'function mxPut(k as String, v) as Void', 'function twC(', 'function pickC(', 'function numPick(',
    'const PF_MAX = 48;', 'const MX_MAX = 48;', 'var gPs as Array or Null = null;', 'if (t.length() == 1) { return "gjpqy,;()Q".find(t) != null; }',
    'function ri(v) as Number { return (v + 0.5).toNumber(); }', 'function rr(v) as Number { var r = (v + 0.5).toNumber(); return r < 2 ? 2 : r; }', 'dc.fillCircle(ri(x + s * 0.12), ri(y - s * 0.36), rr(s * 0.1));'])
    assert.ok(d.includes(s), 'Draw.mc ' + s);
  for (const n of ['icon', 'heart', 'dumbbell', 'tri', 'pmIcon', 'turnArrow']) { const b = body(n); assert.ok(!/dc\.drawLine\(x/.test(b) && !/fillCircle\(x/.test(b) && !/drawCircle\(x/.test(b), n + ': whole pixels'); }
  const code = s => s.replace(/\/\/[^\n]*/g, '');
  assert.ok(!/gFit|START resume|PK_RESUME/.test(code(d)), 'Draw.mc: no resume pill, no gFit');
  assert.ok(!/paused/.test(code(body('trTarget'))), 'trTarget: never drawn paused (S_PAUSE is the pause list)');
  assert.ok(!fd.includes('PK_RESUME') && !fl.replace(/\/\/[^\n]*/g, '').includes('PK_RESUME'), 'no resume pill tap');
  const js = readFileSync(new URL('../js/watchscreens.js', import.meta.url), 'utf8'), sim = readFileSync(new URL('../js/watchsim.js', import.meta.url), 'utf8');
  assert.ok(!js.includes('START resume') && !sim.includes("'resume'"), 'js: no resume pill');
});
test('1.13.3 garmin/tests/ZzPerfTest.mc has a PERF line for every screen of tools/watch-perf.mjs', () => {
  const z = rd('tests/ZzPerfTest.mc');
  for (const [n] of CASES) assert.ok(z.includes('"' + n + '")'), 'ZzPerfTest.mc: ' + n);
});

/* ---- 1.14.0: the preview's list one row on (nothing follows a finger any more): the model is never rebuilt, no font metric, few measurements ---- */
import { SCROLL_CASES, scrollFrames } from './watch-perf.mjs';
test('1.14.0 a list in the preview moved row by row: no list model rebuilt, no font metric, at most a frame\'s measurements', () => {
  for (const [n, m] of SCROLL_CASES) {
    const c = scrollFrames(m, 12), r = scrollFrames(m, 12); // the first pass fills the fit cache with the rows newly in view (tpick2: 24 once)
    assert.equal(c.rebuilt + r.rebuilt, 0, n + ': the list model kept'); assert.ok(c.nW <= 32, `${n}: ${c.nW} measurements, cold`);
    assert.equal(c.nM + r.nM, 0, n + ': no font metric call'); assert.ok(r.nW <= 16, `${n}: ${r.nW} text measurements a frame`);
  }
});
import { navTitle, navSub, pickTitle } from '../js/watchscreens.js';
test('1.14.3 the exercise list\'s groups: titles per step, a group row\'s count, Recent\'s names newest first (variants, longest first)', () => {
  const F = CASES.find(c => c[0] === 'pick')[1](), dc = new Dc({ dev: DEV }); F.sel = 0;
  assert.deepEqual(pickTitle(F), ['EXERCISES', 'EXERCISES']); assert.deepEqual(navTitle(F), pickTitle(F));
  const items = listItems(F), gi = items.indexOf('Shoulders'); assert.ok(gi > 0, items.join());
  assert.match(navSub(F, gi, dc, 260), /^\d+ exercises?$/); const rs = navSub(F, 0, dc, 260); assert.ok(rs.split('|').length >= 1 && rs.split('|').every((v, i, a) => i === 0 || v.length < a[i - 1].length), rs);
  F.sel = gi; handle(F, 'start', NOW); assert.deepEqual(pickTitle(F), ['SHOULDERS', 'SHOULDERS']); assert.ok(listItems(F).includes('Lateral raise'), listItems(F).join());
  handle(F, 'back', NOW); F.sel = 0; handle(F, 'start', NOW); assert.deepEqual(navTitle(F), ['RECENT', 'RECENT']);
});
