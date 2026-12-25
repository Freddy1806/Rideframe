// What a device made of a 3D ride (owner 23.12.: his father's laptop with integrated Intel graphics stuttered, and nobody could
// see why from here). The world (js/world/lofoten.js _report) posts a small summary about once a minute and at the end of a
// ride: GPU name, economy or full rendering, render step, resolution scale, median / low frame rate, hitches.
//   POST /api/perf { gpu, lite, why, mode, route, step, scale, shadows, grass, buf, css, dpr, fps: { med, p10, min, n }, hitches, calls, tris, cores, mem, who }
// One line of JSON per report in <data>/perf.log (kept under ~2 MB: the older half is dropped). No sign-in: a guest's laptop
// is exactly the one we want to hear from; rate-limited per address, every field cut to a short plain value.
import { appendFile, stat, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { shared } from './accounts-api.mjs';

const { DATA, send, body, limited, clientIp } = shared;
const FILE = join(DATA, 'perf.log'), MAX = 2e6;
const str = (v, n = 120) => String(v ?? '').replace(/[^\x20-\x7e]/g, '').slice(0, n), num = v => Number.isFinite(+v) ? Math.round(+v * 100) / 100 : null;
const pair = v => Array.isArray(v) ? v.slice(0, 2).map(num) : null;

/** the stored line for a report (exported for the test) */
export function cleanPerf(b = {}) {
  const f = b.fps || {};
  return { gpu: str(b.gpu), lite: !!b.lite, why: str(b.why, 20), mode: str(b.mode, 12), route: str(b.route, 40), step: num(b.step), scale: num(b.scale), shadows: !!b.shadows, grass: b.grass !== false,
    buf: pair(b.buf), css: pair(b.css), dpr: num(b.dpr), fps: { med: num(f.med), p10: num(f.p10), min: num(f.min), n: num(f.n) }, hitches: num(b.hitches), calls: num(b.calls), tris: num(b.tris), lost: num(b.lost), safe: num(b.safe), tex: num(b.tex), cores: num(b.cores), mem: num(b.mem), who: str(b.who, 40) };
}

export async function perfApi(req, res, path) {
  if (path !== '/api/perf') return false;
  if (req.method !== 'POST') return send(res, 405, { error: 'not allowed' });
  try {
    if (limited('perf:' + clientIp(req), 12, 60e3)) return send(res, 429, { error: 'Too many requests.' });
    const line = JSON.stringify({ at: new Date().toISOString(), ...cleanPerf(await body(req, 4000)) }) + '\n';
    const size = await stat(FILE).then(s => s.size, () => 0);
    if (size > MAX) { const all = await readFile(FILE, 'utf8'), cut = all.indexOf('\n', all.length >> 1); await writeFile(FILE, all.slice(cut + 1), { mode: 0o600 }); }
    await appendFile(FILE, line, { mode: 0o600 });
    return send(res, 200, { ok: true });
  } catch (e) { return send(res, e instanceof SyntaxError || /too large/.test(e?.message || '') ? 400 : 500, { error: 'Bad request.' }); }
}
