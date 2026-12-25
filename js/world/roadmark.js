// The next workout step, painted on the road ahead: a glowing line across the lane where it will start at your speed, with
// its watts in front of it. js/ride.js sets it for the last seconds of a step; it glides when you speed up or slow down.
import * as THREE from 'three';
import { ROAD_W } from './field.js';

export class RoadMark {
  constructor(field, scene) {
    this.f = field; this.goal = null; this.d = 0; this.text = '';
    const cv = this.cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const mat = o => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, side: THREE.DoubleSide, ...o });
    this.line = new THREE.Mesh(new THREE.BufferGeometry(), mat({ color: 0xffffff, opacity: 0.95 }));
    this.glow = new THREE.Mesh(new THREE.BufferGeometry(), mat({ vertexColors: true, blending: THREE.AdditiveBlending }));
    this.wall = new THREE.Mesh(new THREE.BufferGeometry(), this.glow.material); // a low curtain of light, so the line reads from far away and over a crest
    this.label = new THREE.Mesh(new THREE.BufferGeometry(), mat({ map: this.tex }));
    this.g = new THREE.Group(); this.g.add(this.glow, this.wall, this.line, this.label); this.g.visible = false; this.g.traverse(o => { o.frustumCulled = false; o.renderOrder = 3; });
    scene.add(this.g);
  }
  /** a strip of road from d0 to d1 (metres), x0..x1 across, following bends and gradient; fade = brightness along it */
  _strip(mesh, d0, d1, x0, x1, fade) {
    const n = 6, pos = [], uv = [], col = [], idx = [];
    for (let i = 0; i <= n; i++) { const k = i / n, p = this.f.at(d0 + (d1 - d0) * k), l = Math.hypot(p.tx, p.tz) || 1;
      for (const [x, u] of [[x0, 0], [x1, 1]]) { pos.push(p.x - p.tz / l * x, p.e + 0.035, p.z + p.tx / l * x); uv.push(u, k); if (fade) { const c = fade(k); col.push(c, c, c); } }
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const g = mesh.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (fade) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  }
  /** m = { d, text, color } or null (a mark already close stays until it is ridden over) */
  set(m) {
    if (!m) { this.goal = null; return; }
    if (!this.g.visible || Math.abs(this.d - m.d) > 120) this.d = m.d;
    this.goal = m.d; this.g.visible = true;
    if (this.text !== m.text + m.color) { this.text = m.text + m.color; const c = this.cv.getContext('2d'); c.clearRect(0, 0, 512, 256); c.font = '900 150px Archivo, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#f7f7f2'; c.fillText(m.text, 256, 134, 500); this.tex.needsUpdate = true;
      this.line.material.color.set(m.color); this.glow.material.color.set(m.color); }
  }
  tick(d, dt) {
    if (!this.g.visible) return;
    if (this.goal != null) this.d += (this.goal - this.d) * Math.min(1, dt * 3);
    if (this.d < d - 2 || (this.goal == null && this.d > d + 25)) { this.g.visible = false; return; }
    if (Math.abs(this.d - (this._at ?? -9)) < 0.02) return; this._at = this.d;
    const w = ROAD_W - 0.35;
    this._strip(this.line, this.d, this.d + 0.35, -w, w); this._strip(this.glow, this.d - 5, this.d, -w, w, k => 0.55 * k * k);
this._strip(this.label, this.d - 15, this.d - 5.5, 0.1, w - 0.1); // in the rider's own lane, stretched along the road like real road lettering
    const p = this.f.at(this.d), l = Math.hypot(p.tx, p.tz) || 1, pos = [], H = 1.5, col = [];
    for (const [x, y, k] of [[-w, 0, 0.6], [w, 0, 0.6], [w, 0.35, 0.22], [-w, 0.35, 0.22], [w, H, 0], [-w, H, 0]]) { pos.push(p.x - p.tz / l * x, p.e + 0.04 + y, p.z + p.tx / l * x); col.push(k, k, k); }
    const g = this.wall.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5]);
  }
}
