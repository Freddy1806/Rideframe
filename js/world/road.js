// The road surface. Everything that makes a real country road look used is worked out in the shader from one small noise
// texture instead of being painted into a big one: patches of newer tarmac, sealed cracks, polished wheel tracks, a crumbling
// edge with gravel and grass, worn paint, and rain (dark asphalt, puddles in the wheel tracks that mirror the sky).
// Cost: 3 texture lookups a pixel, 4 close to the rider, instead of the 16 of the old material (3 instead of 4 in economy). The speed
// blur needs no extra taps: the sample footprint is stretched along the road and anisotropic filtering does the averaging.
//
// Road uv as built by _roadChunk (lofoten.js): x 0..1 across (2 * ROAD_W = 6.6 m), y = metres along the road / 40, restarted
// every ROAD_WRAP metres so that the numbers stay small. Every period used below divides ROAD_WRAP: no seam at the restart.
import * as THREE from 'three';
import { ROAD_LINES_GLSL } from './roadlines.js';

export const ROAD_WRAP = 3000;

/** tiling noise, 256²: R broad tone, G medium mottling, B distance to the nearest crack, A grit */
export function roadNoise(size = 256, seed = 71) {
  let h = seed; const rnd = () => { h = (h * 16807) % 2147483647; return (h - 1) / 2147483646; };
  const lattice = n => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = rnd(); return (x, y) => { // value noise, period n
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), at = (a, b) => g[((b % n + n) % n) * n + (a % n + n) % n];
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v; }; };
  const oct = [4, 8, 16, 32, 64, 128].map(n => ({ n, f: lattice(n) })), fbm = (x, y, a, b) => { let s = 0, w = 0, k = 1; for (let i = a; i <= b; i++) { const o = oct[i]; s += o.f(x * o.n, y * o.n) * k; w += k; k *= 0.55; } return s / w; };
  const C = 5, P = Array.from({ length: C * C }, (_, i) => [(i % C + rnd()) / C, (Math.floor(i / C) + rnd()) / C]); // crack plates: a wrapped Voronoi pattern, its borders bent by noise
  const px = new Uint8Array(size * size * 4), wx = lattice(16), wy = lattice(16), wf = lattice(64);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = (y * size + x) * 4;
    const a = u + (wx(u * 16, v * 16) - 0.5) * 0.07 + (wf(u * 64, v * 64) - 0.5) * 0.012, b = v + (wy(u * 16, v * 16) - 0.5) * 0.07;
    let d1 = 9, d2 = 9;
    for (const [qx, qy] of P) { let dx = Math.abs(a - qx) % 1, dy = Math.abs(b - qy) % 1; dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const d = Math.hypot(dx, dy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    px[i] = 255 * fbm(u, v, 0, 3); px[i + 1] = 255 * fbm(u, v, 2, 5); px[i + 2] = Math.min(255, 255 * (d2 - d1) * 12); px[i + 3] = 255 * (0.25 * fbm(u, v, 4, 5) + 0.75 * rnd());
  }
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const HEAD = lite => /* glsl */`
uniform sampler2D tAsph, tAsphN, tRoad; uniform float uBlur, uHell, uWet, uSnow, uRoadTime;
varying vec3 vAsphMean;
${lite ? '#define ROAD_LITE' : ''}
${ROAD_LINES_GLSL}
float rdHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
float rdBell(float x) { x = max(0., 1. - x * x); return x * x; } // a soft bump of half width 1, without exp()
float rdRough, rdBump, rdPuddle; vec3 rdN; // handed from the colour to the roughness and normal steps`;

const COLOUR = /* glsl */`
  vec2 rp = vec2((vMapUv.x - .5) * 6.6, vMapUv.y * 40.); // metres: across (0 = centre line), along
  float rDist = length(vViewPosition), ax = abs(rp.x);
  float smear = uBlur * clamp(6. / max(rDist, .5), 0., 1.) * 1.9; // metres of road that pass during one frame's exposure
  vec2 dX = dFdx(rp), dY = dFdy(rp); vec2 gX = dX, gY = dY;
  if (abs(gX.y) > abs(gY.y)) gX.y += sign(gX.y) * smear; else gY.y += (gY.y < 0. ? -1. : 1.) * smear;
  float px = max(length(dX), length(dY)); // size of a pixel on the road

  vec4 nA = texture2D(tRoad, rp / vec2(24., 60.));
#ifdef ROAD_LITE
  float bias = min(smear * 5., 2.5) - .6; vec4 nB = texture2D(tRoad, rp / 7.5, bias); vec3 as = texture2D(tAsph, rp / 2.5, bias).rgb / vAsphMean; // economy: the speed blur is a blurrier mip level
#else
  vec4 nB = textureGrad(tRoad, rp / 7.5, gX / 7.5, gY / 7.5); vec3 as = textureGrad(tAsph, rp / 2.5, gX / 2.5, gY / 2.5).rgb / vAsphMean;
#endif
  float grain = clamp(dot(as, vec3(.333)), .35, 1.9);
  float tone = .86 + .34 * nA.r + .16 * (nB.g - .5);

  // wheel tracks (1.0 m and 2.35 m from the centre line, both lanes): polished and a touch lighter; dark oil strip in between
  float t1 = rdBell((ax - .92) * 1.75), t2 = rdBell((ax - 2.3) * 1.75), tw = t1 + t2; float track = tw * (.6 + .6 * nA.g);
  tone *= 1. + .10 * track - .13 * rdBell((ax - 1.6) * 1.9) * (.4 + nA.g);

  // repairs: in some 30 m stretches one lane got a newer, darker rectangle with a sealed joint
  float cell = floor(rp.y / 30.), h1 = rdHash(cell), h2 = rdHash(cell + 71.3), side = h2 < .5 ? -1. : 1.;
  vec2 pc = vec2(side * (1.15 + .7 * rdHash(cell + 3.1)), (cell + .5) * 30. + (h2 - .5) * 10.), ph = vec2(.45 + .8 * rdHash(cell + 9.7), 1. + 7. * h1 * h1);
  vec2 pq = abs(rp - pc) - ph + (nB.g - .5) * .06; float pd = max(pq.x, pq.y); // < 0 inside
  float has = step(h1, .34), aa = max(px, .012);
  float patchK = has * (1. - smoothstep(-aa, aa, pd)), joint = has * (1. - smoothstep(.012, .022 + aa, abs(pd))) * clamp(.035 / aa, 0., 1.);
  tone = mix(tone, .62 + .12 * nB.g, patchK * .75); grain = mix(grain, 1. + (grain - 1.) * .7, patchK);

  // cracks: plates from the noise's third channel, only where the road is tired, mostly sealed with bitumen; also the seam
  // between the two lanes, which opens first on every real road
  float tired = smoothstep(.50, .66, nA.r * .6 + nA.g * .4) * (1. - patchK), cw = .035 + .05 * nA.g;
  float crack = (1. - smoothstep(cw * .4, cw + .02 + aa * 1.6, nB.b)) * tired;
  float seam = (1. - smoothstep(.012, .02 + aa, abs(rp.x - .16 + (nB.g - .5) * .10))) * smoothstep(.42, .55, nA.g) * clamp(.03 / aa, 0., 1.);
  float tar = max(max(crack * clamp(.05 / aa, 0., 1.), seam), joint);

  vec3 col = vec3(.150, .143, .131) * tone * mix(vec3(1.), as * (grain / max(dot(as, vec3(.333)), 1e-3)), .85);
  col = mix(col, vec3(.028, .028, .030), tar * .82);

  // paint: worn off by grit and wheels, bitten by cracks
  float line = roadPaint(vMapUv, smear);
  float worn = smoothstep(.20, .44, nB.g * .72 + (nB.a - .5) * .28 + (grain - 1.) * .16 + .08 - .16 * nA.r); line *= mix(1., worn, .82) * (1. - tar * .8) * (1. - patchK * .7);
  col = mix(col, vec3(.60, .60, .56) * (.82 + .18 * grain), line);

  // the edge crumbles: gravel and dust from the verge, grass creeping in
  float eN = nB.g * .30 + nA.g * .16; float edge = smoothstep(2.90 + eN * .75, 2.95 + eN * .75 + aa, ax);
  float stones = .55 + .9 * nB.a; vec3 verge = mix(vec3(.300, .262, .205) * stones, vec3(.230, .240, .080) * (.55 + .9 * nB.a), smoothstep(.44, .60, nB.g + (ax - 3.14) * 1.5));
  if (uSnow > .01) { vec3 sn = vec3(.74, .78, .84) * (.86 + .22 * nB.a); verge = mix(verge, sn, uSnow * smoothstep(.36, .5, nB.g + (ax - 3.) * .9)); // up in the snow: white verge, blown snow over the edge
    col = mix(col, sn, uSnow * smoothstep(2.2, 3.15, ax + (nA.g - .5) * 1.2 + (nB.g - .5) * .5) * .75); }
  float dust = smoothstep(2.35, 3.05, ax) * (.12 + .45 * nA.g) * nB.g; // light dust the traffic never sweeps
  col = mix(col, vec3(.185, .168, .138), dust * .5); col = mix(col, verge, edge); line *= 1. - edge;

  // rain: water darkens the asphalt and stands in the wheel tracks and hollows
  float hollow = tw * .34 + nA.g * .62 + nB.g * .22 - .05 * grain;
  rdPuddle = uWet * smoothstep(.74, .86, hollow + .14 * uWet) * (1. - edge);
  float damp = uWet * (1. - .35 * edge); col *= mix(1., .58, damp); col = mix(col, col * .6, rdPuddle);

  rdRough = .93 - .13 * track - .20 * tar - .10 * line + .04 * (grain - 1.); rdRough = mix(rdRough, .97, edge);
  rdRough = mix(rdRough, .60 + .16 * nB.g, damp * .9); rdRough = mix(rdRough, .09, rdPuddle);
  rdBump = (1. - .45 * track) * (1. - .75 * tar) * mix(1., .45, damp) * (1. - rdPuddle);
  col *= mix(vec3(1.), vec3(.62, .42, .36), uHell); // the wizard's hell: sooty, warm-dark
  diffuseColor.rgb *= col;`;

const NORMAL = /* glsl */`
  { vec3 qx = dFdx(-vViewPosition), qy = dFdy(-vViewPosition); // road axes in view space, from how the uv runs over the screen
    float det = dX.x * dY.y - dX.y * dY.x, sg = det < 0. ? -1. : 1.;
    vec3 across = normalize((qx * dY.y - qy * dX.y) * sg + 1e-9), along = normalize((qy * dX.x - qx * dY.x) * sg + 1e-9);
    float rut = .33 * ((ax - .92) * t1 + (ax - 2.3) * t2);
    float slope = (.022 * smoothstep(0., .5, ax) - rut) * sign(rp.x); // crown of the road and the shallow wheel ruts
    vec2 g = vec2(slope * (1. - rdPuddle) * (1. - .6 * uWet), 0.); // standing water is level
#ifndef ROAD_LITE
    if (rDist < 28.) { vec3 an = textureGrad(tAsphN, rp / 2.5, gX / 2.5, gY / 2.5).xyz * 2. - 1.; g += an.xy * .55 * rdBump * smoothstep(28., 16., rDist); } // the grain of the surface only reads up close
#endif
    if (rdPuddle > .01) { float tm = uRoadTime; vec2 rq = rp * 1.7; // wind ripples and drops on the puddles
      g += rdPuddle * .020 * vec2(sin(rq.y * 5.1 + tm * 3.1 + sin(rq.x * 3.7)), sin(rq.x * 6.3 - tm * 2.3 + sin(rq.y * 4.1))); }
    normal = normalize(normal + across * g.x + along * g.y); }`;

/** @param o.col/o.nrm photo asphalt textures, o.blur/o.hell/o.wet/o.snow/o.time uniforms { value }, o.lite economy version */
export function roadMaterial({ col, nrm, blur, hell, wet, snow, time, lite = false }) {
  const noise = roadNoise(); noise.anisotropy = lite ? 1 : 2; col.anisotropy = lite ? 1 : 4; nrm.anisotropy = lite ? 1 : 2;
  const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.needsUpdate = true; // three only hands out vMapUv when there is a map; it is never sampled
  const m = new THREE.MeshStandardMaterial({ map: blank, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  m.userData.tex = { noise, col };
  m.customProgramCacheKey = () => 'rf-road-' + (lite ? 'lite' : 'full');
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tAsph: { value: col }, tAsphN: { value: nrm }, tRoad: { value: noise }, uBlur: blur, uHell: hell, uWet: wet, uSnow: snow, uRoadTime: time });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D tAsph; varying vec3 vAsphMean;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vAsphMean = max(textureLod(tAsph, vec2(.5), 12.).rgb, vec3(.01)); // the photo\'s average colour: only its structure is used');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + HEAD(lite))
      .replace('#include <map_fragment>', COLOUR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rdRough, .04, 1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + NORMAL);
  };
  return m;
}
