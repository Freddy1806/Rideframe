// Economy rendering for weak graphics (owner 23.12.: "my father's i7 8th gen laptop stutters on the lowest level, with nobody
// else riding"). The graphics level (1-4) only decides how much life the world has; what a frame costs on the GPU was the same
// on every level: 2.4-3.8 million triangles of roadside rocks and grass, a ground shader with dozens of noise and texture
// lookups per pixel, 4x anti-aliasing. That is fine for a dedicated GPU and far too much for integrated Intel graphics.
// This module decides, before the world is built, whether to build the economy version ("lite"):
//   - asked for: settings.gfx 'eco' / 'full' (route page), or ?lite=1 / ?lite=0
//   - 'auto': by the GPU's name (integrated Intel/AMD, software renderers, small phone chips), or because an earlier ride on
//     this device had to go below the lowest render step (remembered in localStorage)
// and it keeps the frame rate up while riding by scaling the render resolution (Scaler).
const KEY = 'rf_gfx_weak';
let INFO = null;

/** the GPU's name as the browser reports it (one throwaway context, cached for the page) */
export function gpuName() {
  if (INFO !== null) return INFO;
  INFO = '';
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl) { const e = gl.getExtension('WEBGL_debug_renderer_info'); INFO = String((e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ''); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  } catch {}
  return INFO;
}

/** integrated or software graphics by name. Unknown names count as strong: the frame-rate watch still catches them. */
export function weakGpu(name = gpuName()) {
  const n = name || '';
  if (/SwiftShader|llvmpipe|Software|Basic Render|softpipe/i.test(n)) return true;
  if (/Apple M\d|Apple GPU|NVIDIA|GeForce|Quadro|RTX|GTX|Radeon (RX|Pro)|\bArc\b/i.test(n)) return false;
  if (/Intel/i.test(n)) return true; // HD / UHD / Iris (Xe): all share the laptop's memory and a few watts
  if (/Radeon.*(Graphics|Vega|R[2-7]\b)|AMD.*Graphics/i.test(n)) return true; // AMD integrated
  if (/Mali|PowerVR|Adreno \(?(TM\)? )?[1-6]\d\d\b|VideoCore/i.test(n)) return true;
  return false;
}

/** { lite, why, gpu } for the world about to be built. pref: 'auto' | 'eco' | 'full' (settings.gfx). */
export function perfProfile(pref = 'auto') {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('lite') : null, gpu = gpuName();
  if (q === '1' || q === '0') return { lite: q === '1', why: 'url', gpu };
  if (pref === 'eco') return { lite: true, why: 'setting', gpu };
  if (pref === 'full') return { lite: false, why: 'setting', gpu };
  if (weakGpu(gpu)) return { lite: true, why: 'gpu', gpu };
  let seen = false; try { seen = localStorage.getItem(KEY) === '1'; } catch {}
  return { lite: seen, why: seen ? 'slow before' : 'strong', gpu };
}
/** a ride on this device needed less than the lowest render step: the next world starts in economy */
export function rememberWeak() { try { localStorage.setItem(KEY, '1'); } catch {} }

/** Render scale by frame rate. Feed it one finished measuring window at a time (fps over ~2 s of real frames).
 *  Steps down quickly while the picture is slow, back up carefully while it runs at the display's rate; a step up that
 *  turned out too much becomes the ceiling, so the picture never pumps between two sizes. */
export const SCALES = [1, 0.85, 0.72, 0.6, 0.5];
export class Scaler {
  constructor(start = 0) { this.i = start; this.ceil = 0; this.good = 0; this.bad = 0; this.upAt = -1; this.n = 0; }
  get scale() { return SCALES[this.i]; }
  /** returns true when the scale changed. target: the display's frame rate (60, or what the best window showed). */
  feed(fps, target = 60) {
    this.n++;
    const slow = fps < Math.min(50, target * 0.84), fine = fps >= target * 0.95;
    if (slow) { this.good = 0;
      if (this.upAt >= 0 && this.n - this.upAt <= 3) { this.ceil = this.i + 1; this.upAt = -1; this.i = Math.min(SCALES.length - 1, this.i + 1); this.bad = 0; return true; } // the step up was too much: back, and stay
      if (++this.bad >= (fps < target * 0.6 ? 1 : 2) && this.i < SCALES.length - 1) { this.bad = 0; this.i++; return true; }
      return false; }
    this.bad = 0; if (this.upAt >= 0 && this.n - this.upAt > 3) this.upAt = -1;
    if (fine && this.i > this.ceil && ++this.good >= 5) { this.good = 0; this.i--; this.upAt = this.n; return true; }
    if (!fine) this.good = 0;
    return false;
  }
  get bottom() { return this.i >= SCALES.length - 1; }
}
