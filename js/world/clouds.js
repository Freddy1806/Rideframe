// Clouds of the 3D world: heaped cumulus cards relit from a baked volume, and the thin deck above them.
//
// Cumulus: img/clouds_a|b.webp hold eight clouds rendered as real 3D volumes (tools/clouds-bake.py), each lit from six
// sides. A card blends the three sides the sun stands on: two texture reads per pixel, right for every sun position.
// Deck: the fractal noise comes from one small tiling texture instead of being computed per pixel (that was 80 hashes
// for every sky pixel). In a shower the deck closes to a grey ceiling and the heaps sink into it.
import * as THREE from 'three';
import { rng } from './field.js';

/** tiling fbm, 0..1 around 0.5: R and G are independent fields; 8 noise cells across the tile */
function skyNoise(S = 256) {
  const d = new Uint8Array(S * S * 4);
  for (let c = 0; c < 2; c++) {
    const r = rng(31 + c * 7), lat = [8, 16, 32, 64, 128].map(n => ({ n, v: Float32Array.from({ length: n * n }, () => r()) }));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let s = 0, a = 0.5;
      for (const { n, v } of lat) {
        const u = x / S * n, w = y / S * n, i = Math.floor(u), j = Math.floor(w); let f = u - i, g = w - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
        const i1 = (i + 1) % n, j1 = (j + 1) % n;
        s += a * ((v[j * n + i] * (1 - f) + v[j * n + i1] * f) * (1 - g) + (v[j1 * n + i] * (1 - f) + v[j1 * n + i1] * f) * g); a *= 0.5;
      }
      d[(y * S + x) * 4 + c] = s * 255;
    }
  }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true; return t;
}
/** 0..1: how far the sky has closed (same curve as in the shaders) */
export const overcast = c => { const t = Math.max(0, Math.min(1, (c - 0.72) / 0.21)); return t * t * (3 - 2 * t); };
const OVER = `float overcast(float c) { return smoothstep(.72, .93, c); } // a shower closes the sky`;

/** ~90 camera-facing heaps, 1.9-3 km up, wrapped around the camera. How many show follows uCover. */
export function cumulusLayer(sun, HELL) {
  const N = 90, rr = rng(4711), g = new THREE.InstancedBufferGeometry();
  g.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  const a = new Float32Array(N * 4), b = new Float32Array(N * 4), list = [];
  for (let i = 0; i < N; i++) list.push([[(rr() - 0.5) * 16000, 1900 + rr() * 1100, (rr() - 0.5) * 16000, 2400 + rr() * 3000], // x, base height, z, width
    [Math.floor(rr() * 8), rr(), rr() < 0.5 ? 1 : -1, 0.8 + rr() * 0.3]]); // shape, threshold, mirror, height ratio
  list.forEach(([p, q], i) => { a.set(p, i * 4); b.set(q, i * 4); });
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(b, 4));
  g.instanceCount = N;
  const tex = f => { const t = new THREE.TextureLoader().load(new URL('../../img/' + f, import.meta.url).href, () => { m.uniforms.uOn.value++; }); t.premultiplyAlpha = false; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { tA: { value: null }, tB: { value: null }, uOn: { value: 0 }, uHell: HELL, uTime: { value: 0 }, uSun: { value: sun.clone() }, uCover: { value: 0.4 }, uLow: { value: 0 }, uVeil: { value: 0 }, uDusk: { value: 0 } },
    vertexShader: `attribute vec4 iA, iB; uniform float uTime, uCover, uOn; uniform vec3 uSun; varying vec2 vUv; varying float vFade, vToSun, vFar, vH; varying vec3 vL;
${OVER}
void main() {
  vec2 c = iA.xz + vec2(uTime * 4., uTime * 1.5); // drift with the wind
  c = mod(c - cameraPosition.xz + 8000., 16000.) - 8000.; // wrapped around the camera
  vec3 C = vec3(cameraPosition.x + c.x, iA.y, cameraPosition.z + c.y);
  vec3 V = normalize(cameraPosition - C); vec3 R = normalize(cross(vec3(0., 1., 0.), V)); vec3 U = cross(V, R);
  U = normalize(mix(vec3(0., 1., 0.), U, .35)); // stays upright, leans only a little towards a camera below
  float w = iA.w, h = w * .5 * iB.w;
  vec3 P = C + R * position.x * w * iB.z + U * (position.y * h - h * .13);
  float d = length(c);
  float on = smoothstep(iB.y, iB.y + .12, uCover * 1.25 + .05) * (1. - overcast(uCover)) * step(1.5, uOn);
  vFade = on * (1. - smoothstep(6000., 7900., d)) * smoothstep(.01, .06, normalize(P - cameraPosition).y);
  float col = mod(iB.x, 2.), row = floor(iB.x * .5);
  vUv = vec2((col + mix(.004, .996, position.x + .5)) * .5, 1. - (row + 1. - mix(.004, .996, position.y)) * .25);
  vL = vec3(dot(uSun, R) * iB.z, dot(uSun, U), dot(uSun, V)); // the sun as this card sees it
  vFar = smoothstep(2500., 7800., d); vToSun = max(dot(-V, uSun), 0.); vH = position.y;
  gl_Position = vFade > .002 ? projectionMatrix * viewMatrix * vec4(P, 1.) : vec4(2., 2., 2., 1.); // hidden heaps cost no pixels
}`,
    fragmentShader: `uniform sampler2D tA, tB; uniform float uHell, uLow, uVeil, uCover, uDusk; varying vec2 vUv; varying float vFade, vToSun, vFar, vH; varying vec3 vL;
void main() {
  vec4 A = texture2D(tA, vUv); float a = A.a * vFade; if (a < .01) discard;
  vec3 B = texture2D(tB, vUv).rgb, s = normalize(vL), w = s * s;
  float l = w.x * (s.x > 0. ? A.r : B.r) + w.y * (s.y > 0. ? A.g : B.g) + w.z * (s.z > 0. ? A.b : B.b); // six-way light
  vec3 lit = mix(vec3(1.5, 1.2, .94), vec3(1.6, .92, .6), uLow) * (1. - .5 * uVeil);
  lit = mix(lit, vec3(1.35, .42, .3), uDusk);
  // the open sky lights the tops blue-grey, the ground and the haze light the base a little
  vec3 amb = mix(vec3(.34, .39, .5), vec3(.4, .41, .45), uCover) * (.35 + .65 * A.g) + vec3(.1, .085, .08) * B.g;
  amb *= mix(vec3(1.), vec3(.55, .42, .62), uDusk);
  vec3 col = amb + lit * l * l * (3. - 2. * l) * .95;
  col += lit * pow(vToSun, 8.) * B.b * (1. - A.a * .75) * 1.3; // silver lining against the sun
  col = mix(col, mix(vec3(.92, .8, .74), vec3(.9, .4, .38), uDusk), vFar * .42); // far heaps sink into the horizon haze
  col = mix(col, col * vec3(.5, .2, .12) + vec3(.1, .025, .01), uHell); // hell: smoke-red, sooty heaps
  gl_FragColor = vec4(col, a * .94);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  m.uniforms.tA.value = tex('clouds_a.webp'); m.uniforms.tB.value = tex('clouds_b.webp');
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = -1; o.layers.set(1); return o;
}

/** thin deck 1.5 km up, drifting with the wind; edges facing a low sun glow, a shower closes it */
export function cloudLayer(sun, HELL) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.BackSide,
    uniforms: { tN: { value: skyNoise() }, uHell: HELL, uTime: { value: 0 }, uSun: { value: sun.clone() }, uCover: { value: 0.4 }, uLow: { value: 0 }, uDusk: { value: 0 } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform sampler2D tN; uniform float uTime, uCover, uLow, uHell, uDusk; uniform vec3 uSun;
${OVER}
float fbm(vec2 p) { return texture2D(tN, p * .125).r * .7 + texture2D(tN, mat2(.8, .6, -.6, .8) * p * .29).g * .3; }
void main() {
  vec3 dir = normalize(vW - cameraPosition); // seen through a dome: no far-plane edge at the horizon
  float over = overcast(uCover);
  if (dir.y < .002) discard;
  vec2 p = (cameraPosition.xz + dir.xz / max(dir.y, .015) * 1500.) / 1700. + vec2(uTime * .004, uTime * .0015);
  float f = mix(fbm(p), fbm(vec2(p.x * .55 + p.y * .1, p.y * 1.8)), (uDusk * .55 + uLow * .2) * smoothstep(.05, .3, dir.y)); // towards sunset the deck draws out into long streaks
  float c = smoothstep(.56 - .2 * uCover - .06 * uDusk, .8 - .12 * uCover, f);
  vec2 sd = normalize(uSun.xz + 1e-4);
  float lit = clamp(.5 + (f - fbm(p - sd * .06)) * 4., 0., 1.);
  float toSun = pow(max(dot(dir, uSun), 0.), 4.);
  vec3 dark = mix(vec3(.30, .30, .40), vec3(.36, .34, .40), uCover);
  vec3 sunlit = mix(mix(vec3(1.25, .78, .58), vec3(1.35, .58, .34), uLow), vec3(1.45, .36, .3), uDusk);
  dark = mix(dark, vec3(.24, .2, .34), uDusk);
  vec3 col = mix(dark, sunlit, lit * (.55 + .45 * toSun)) * (.8 + .3 * smoothstep(.5, .9, fbm(p * 1.7)));
  col += vec3(1.3, .5, .2) * toSun * (1. - c) * .9;
  float fade = smoothstep(.015, .2, dir.y);
  if (over > 0.) { // the ceiling of a shower: heavy grey billows, a paler strip over the horizon, a bright patch where the sun hides
    vec3 grey = mix(vec3(.6, .63, .68), vec3(.2, .22, .26), smoothstep(.0, .42, dir.y)) * (.62 + .8 * smoothstep(.25, .75, f)) + vec3(.32, .27, .2) * toSun * toSun;
    col = mix(col, grey * (1. - .6 * uDusk), over); c = mix(c, 1., over); fade = mix(fade, smoothstep(.002, .07, dir.y), over);
  }
  col = mix(col, col * vec3(.5, .2, .12) + vec3(.1, .025, .01), uHell); // hell: smoke-red
  gl_FragColor = vec4(col, c * mix(.85, .97, over) * fade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  const g = new THREE.SphereGeometry(7000, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2); // upper half dome around the camera
  const o = new THREE.Mesh(g, m); o.renderOrder = -1; o.frustumCulled = false; return o;
}

/** the shower's ceiling for the image-based light: wet asphalt and puddles mirror grey clouds, not the evening sun behind them */
export function envCeiling() {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.BackSide, uniforms: { uOver: { value: 0 }, uDusk: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec3 vP; uniform float uOver, uDusk; void main() { float y = normalize(vP).y; gl_FragColor = vec4(mix(vec3(.56, .6, .66), vec3(.27, .3, .34), smoothstep(0., .5, y)) * (1. - .65 * uDusk), uOver * .97); }' });
  const o = new THREE.Mesh(new THREE.SphereGeometry(5000, 24, 12), m); o.renderOrder = 5; return o;
}
