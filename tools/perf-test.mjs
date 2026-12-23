// Economy rendering for weak graphics (js/world/perf.js) and the host's perf log (tools/perf-api.mjs).
// Usage: node --test tools/perf-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { weakGpu, Scaler, SCALES } from '../js/world/perf.js';

test('GPU names: integrated and software graphics are weak, dedicated and Apple silicon are not', () => {
  for (const n of ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11 vs_5_0 ps_5_0)', 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x9A49) Direct3D11)',
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics Direct3D11)', 'Mali-G52', 'Adreno (TM) 506', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Microsoft Basic Render Driver'])
    assert.equal(weakGpu(n), true, n);
  for (const n of ['ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)', 'Apple GPU', 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (AMD, AMD Radeon RX 6600 XT Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Intel, Intel(R) Arc(TM) A750 Graphics Direct3D11)', 'ANGLE (AMD, AMD Radeon Pro 5500M OpenGL Engine, OpenGL 4.1)', '', 'Something nobody has heard of'])
    assert.equal(weakGpu(n), false, n);
});

test('render scale: steps down while slow, at once when very slow, and stops at the bottom', () => {
  const s = new Scaler(); assert.equal(s.scale, 1);
  assert.equal(s.feed(47), false); assert.equal(s.feed(47), true); assert.equal(s.scale, SCALES[1]); // two slow windows
  assert.equal(s.feed(20), true); assert.equal(s.scale, SCALES[2]); // far too slow: at once
  for (let i = 0; i < 20; i++) s.feed(15);
  assert.equal(s.scale, SCALES[SCALES.length - 1]); assert.equal(s.bottom, true);
});

test('render scale: a smooth picture stays as it is; 52-56 fps neither shrinks nor grows it', () => {
  const s = new Scaler(); for (let i = 0; i < 50; i++) assert.equal(s.feed(60), false); assert.equal(s.scale, 1);
  const m = new Scaler(1); for (let i = 0; i < 50; i++) assert.equal(m.feed(54), false); assert.equal(m.scale, SCALES[1]);
});

test('render scale: comes back up carefully, and a step up that was too much becomes the ceiling (no pumping)', () => {
  const s = new Scaler(); s.feed(30); s.feed(30); assert.equal(s.scale, SCALES[2]);
  for (let i = 0; i < 4; i++) assert.equal(s.feed(60), false);
  assert.equal(s.feed(60), true); assert.equal(s.scale, SCALES[1]); // five fine windows: one step up
  assert.equal(s.feed(44), true); assert.equal(s.scale, SCALES[2]); // too much: straight back
  for (let i = 0; i < 40; i++) assert.equal(s.feed(60), false); // and it stays there
  assert.equal(s.scale, SCALES[2]);
});

test('perf log: a report becomes one clean line; junk is cut, wrong methods are refused', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rf-perf-test-')); process.env.RIDEFRAME_DATA = dir;
  const { perfApi, cleanPerf } = await import('./perf-api.mjs');
  const c = cleanPerf({ gpu: 'Intel(R) UHD Graphics 620\n<script>' + 'x'.repeat(500), lite: 1, fps: { med: 57.456, p10: 'x' }, buf: [1280, 720, 9], who: 'Papa' });
  assert.equal(c.gpu.length, 120); assert.ok(!c.gpu.includes('\n')); assert.equal(c.lite, true); assert.equal(c.fps.med, 57.46); assert.equal(c.fps.p10, null); assert.deepEqual(c.buf, [1280, 720]);
  const srv = createServer(async (req, res) => { if (!(await perfApi(req, res, new URL(req.url, 'http://x').pathname))) { res.writeHead(404); res.end(); } }).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r)); const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.equal((await fetch(base + '/api/perf')).status, 405);
    assert.equal((await fetch(base + '/api/other', { method: 'POST' })).status, 404);
    assert.equal((await fetch(base + '/api/perf', { method: 'POST', body: '{broken' })).status, 400);
    const r = await fetch(base + '/api/perf', { method: 'POST', body: JSON.stringify({ gpu: 'Intel UHD 620', lite: true, scale: 0.85, fps: { med: 58, p10: 51, min: 40, n: 30 }, who: 'Papa' }) });
    assert.equal(r.status, 200);
    const lines = readFileSync(join(dir, 'perf.log'), 'utf8').trim().split('\n'); assert.equal(lines.length, 1);
    const j = JSON.parse(lines[0]); assert.equal(j.gpu, 'Intel UHD 620'); assert.equal(j.scale, 0.85); assert.equal(j.fps.med, 58); assert.equal(j.who, 'Papa'); assert.match(j.at, /^\d{4}-\d\d-\d\dT/);
    let last = 200; for (let i = 0; i < 14; i++) last = (await fetch(base + '/api/perf', { method: 'POST', body: '{}' })).status;
    assert.equal(last, 429); // rate limit per address
  } finally { srv.close(); }
});
