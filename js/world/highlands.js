// Highland Crossing (assets/dem/highlands70.*, tools/highlands/augment.py): Glenfinnan, Loch Eil, Fort William, Loch Linnhe,
// the Ballachulish bridge, Glen Coe and the edge of Rannoch Moor. Everything that makes this world differ from the Lofoten:
//   - ground: heather, bracken and moor-grass browns on the terrain (Field.tint), a softer snow and rock line
//   - the West Highland railway on its real line (OSM): a levelled bed in the terrain, track, telegraph poles, the
//     curved Glenfinnan viaduct, the station, and a steam train that crosses the viaduct and overtakes you along Loch Eil
//   - set pieces at their real places: the castle on Loch Shiel, the monument, the Ballachulish bridge, stone bridges,
//     cascades and mist banks in Glen Coe, a cauldron market, rune stones and standing stones at Glencoe, an owlery
//   - villages as Highland cottages, Fort William as a town of stone terraces, bothies, drystone walls and wire fences
//   - ground cover (heather, bracken, moor grass, cotton grass, reeds, gorse), boulders and scree as instanced chunks
//     built around the rider; the low winter sun, glen mist, shadow wraiths in the mist, owls and ravens
// Every model is optional: what the manifest does not have (or the graphics level leaves out) is simply not placed.
// Public-domain folklore only (standing stones, bothies, wraiths of the glen): no film or book look-alikes.
import * as THREE from 'three';
import { ROAD_W, DS, smooth, lerp, rng } from './field.js';

export const isHighlands = t => (t?.dem?.world || (/^highlands/.test(t?.dem?.file || '') ? 'highlands' : '')) === 'highlands'; // json "world": the Loch Leven and Northumberland loops use the same world of models
const QS = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
/** What differs between the Highland tracks (json "hl", tools/highlands/augment.py route cfg), with route A (Highland Crossing,
 *  highlands70: no "hl" in its json) as the default. Road distances in metres.
 *  look      'highland' (moor browns, heather, bracken) or 'lowland' (green pasture fields, hedgerows, deciduous trees: Northumberland)
 *  glen      ramps of the dark glen light and heavy mist: [a, b] rises from a to b and stays, [a, b, c, e] falls again from c to e
 *  moor      ramps of the open moor (cotton grass, peat hags)
 *  cascades  [from, to, max count]; mist { from: banks every 260-560 m from here to the end, at: [single banks] }
 *  wraiths   [d | { d, shore: true (between the road and the loch) }]; ravens [d]; owls [{ sp } | { d, off }] (circling a set piece or a spot)
 *  owlery    { sp, at: [[dd, off], ...] }: the owl tower near a set piece; ruins [d]: bothies and cottage ruins; keeps [[model, d, [offs]]]
 *  market    set piece of the cauldron market, witch's cottage, rune ring and stone circle; stones [d]: rows of standing stones (default after the market)
 *  landmarks [{ sp, models: [names], scale, clear (m from the road edge), yaw (added), far_lod_m, extra: [[model, dx, dz, yaw, scale]] }]
 *  terraces  village names that get stone terraces among the cottages; finishInn: the inn at the finish; stoneMax: longest span (m) for the stone bridges
 *  townRun   length (m) of the street of stone terraces in a town (default 520)
 *  people    { piper: d of the bagpiper, station: crew on the platform, troll: n-th stone bridge (1 = first), dragon: d it circles above,
 *            griffin: set piece it circles, unicorn / centaur: d in a glade, deer: [d] red deer on the open hill }; villages always get villagers
 *  grey, fog light and haze at the clear end of the scale; magic: lanterns and a wizard at the landmarks (lowland, sparingly) */
const ROUTE_A = { look: 'highland', glen: [[53500, 56500]], moor: [[63000, 66000]], cascades: [55600, 64800, 5], mist: { from: 54200, at: [800, 1500, 5200, 9800, 14500] },
  wraiths: [60900, 63500, 67100], ravens: [57800, 61500, 65200], owls: [], owlery: { sp: 'kinlocheil', at: [[120, 38], [160, 52], [-90, 44], [260, 40]] },
  people: { piper: 140, station: true, troll: 1, dragon: 59800, griffin: 'castle', unicorn: 41200, centaur: 43900, deer: [57000, 62500, 65500] },
  ruins: [9600, 16800, 34200, 58600, 62100, 66300, 68900], keeps: [['highland_burg', 30600, [-48, -60, -38, 55]], ['burgruine', 43900, [-55, -70, 60, 80]], ['torhaus_ruine', 57300, [70, 95, -80]]],
  market: 'glencoe_village', stones: null, landmarks: [], terraces: [], finishInn: true, stoneMax: 42, grey: 0.55, fog: 1.15, magic: false };
const ramp = (list, d) => { let v = 0; for (const r of list || []) v = Math.max(v, r.length > 2 ? Math.min(smooth(r[0], r[1], d), 1 - smooth(r[2], r[3], d)) : smooth(r[0], r[1], d)); return v; };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const PASTURE = new THREE.Color(0.84, 0.96, 0.74), LEY = new THREE.Color(0.74, 1.0, 0.62), PLOUGH = new THREE.Color(1.55, 0.72, 0.62), STUBBLE = new THREE.Color(1.75, 1.02, 0.55), ROUGH = new THREE.Color(1.3, 0.9, 0.85); // lowland fields over the green grass map: pasture, a fresh ley, winter ploughland, stubble, rough grazing
const MOOR = new THREE.Color(2.0, 0.74, 1.9), HEATHER = new THREE.Color(1.9, 0.66, 2.5), BRACKEN = new THREE.Color(2.6, 0.72, 0.95), WINTER = new THREE.Color(1.15, 0.92, 1.05); // the grass map is green with almost no blue: browns need a strong red and blue lift // multiply the (green) grass map: tawny winter moor
export const HL_FOG = new THREE.Color(0x98a4b2);

export class Highlands {
  constructor(w, A) {
    this.w = w; this.A0 = A; const f = this.f = w.field, dem = w.track.dem || {};
    this.L = w.track.length; this.sp = dem.setpieces || {}; const C = this.cfg = { ...ROUTE_A, ...(dem.hl || {}) }; this.low = C.look === 'lowland';
    if (this.low) { // Northumberland: green pasture in a patchwork of fields (one tint per field of ~120 x 170 m, turned 0.5 rad), no snow, rock only on crags
      f.snowLine = 3000; f.rockLine = 900; f.grassDry = 0.32;
      const cs = Math.cos(0.5), sn = Math.sin(0.5), FIELDS = [PASTURE, PASTURE, LEY, PASTURE, STUBBLE, PLOUGH, PASTURE, LEY, ROUGH];
      f.tint = (c, x, z, h, ny, n, n2) => {
        const u = x * cs + z * sn, v = -x * sn + z * cs, i = Math.floor(u / 170 + n2 * 0.08), j = Math.floor(v / 120 + n2 * 0.08), k = ((i * 73856093) ^ (j * 19349663)) >>> 0;
        const t = smooth(0.96, 0.85, ny) > 0.5 ? ROUGH : FIELDS[k % FIELDS.length], a = 0.85 - 0.15 * n, b = 0.92 + 0.12 * ((k >> 8) % 7) / 6; // fields on the gentle ground, rough grass on the banks
        c.setRGB(c.r * (1 + (t.r - 1) * a) * b, c.g * (1 + (t.g - 1) * a) * b, c.b * (1 + (t.b - 1) * a) * b);
      };
    } else
    f.snowLine = 880, f.rockLine = 470, f.grassDry = 0.55, // only the tops of the Glen Coe peaks carry snow; bare rock from ~470 m
    f.tint = (c, x, z, h, ny, n, n2, n3) => { // winter Highland ground: straw moor grass, purple-brown heather, rust bracken
      c.multiply(WINTER);
      const moor = smooth(40, 260, h + n * 90);
      c.lerp(MOOR, 0.35 + 0.5 * moor + 0.15 * smooth(-0.3, 0.6, n3));
      c.lerp(HEATHER, smooth(0.05, 0.5, n2 * 0.45 + n3 * 0.55 + 0.1) * (0.3 + 0.45 * moor));
      c.lerp(BRACKEN, smooth(0.985, 0.9, ny) * smooth(320, 60, h) * smooth(-0.2, 0.4, n) * 0.7);
    };
    this._rail(dem.rail || []);
    this.props = []; this.mixers = []; this.flyers = []; this.drift = []; this.wraiths = []; this.cascades = []; this.chunks = new Map(); this.railChunks = [];
    this.parts = new Map(); this.usable = new Map(); this.walkers = []; this.calls = []; this.amb = { t: -9 };
  }

  // ---------------- the railway line ----------------
  _rail(pts) {
    const n = pts.length; this.rn = n; if (n < 2) return;
    const X = this.rx = new Float32Array(n), Z = this.rz = new Float32Array(n), Y = this.ry = new Float32Array(n), F = this.rf = new Uint8Array(n), S = this.rs = new Float32Array(n);
    for (let i = 0; i < n; i++) { [X[i], Z[i], Y[i], F[i]] = pts[i]; if (i) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); }
    this.rLen = S[n - 1];
    const cell = this.rCell = 40, H = this.rHash = new Map(); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n - 1; i++) { const k = (Math.floor((X[i] + X[i + 1]) / 2 / cell) + 32768) * 65536 + Math.floor((Z[i] + Z[i + 1]) / 2 / cell) + 32768; (H.get(k) || H.set(k, []).get(k)).push(i);
      x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); z0 = Math.min(z0, Z[i]); z1 = Math.max(z1, Z[i]); }
    this.rBox = [x0 - 60, x1 + 60, z0 - 60, z1 + 60];
    // the railway bed in the terrain: levelled to the planum on the line, embankment or cutting blending out over ~9 m;
    // never on bridges / the viaduct (flags 1, 2) and never across the road
    const f = this.f, base = f.height, me = this;
    f.height = function (x, z) {
      const h = base.call(this, x, z), q = me.railAt(x, z, 13); if (!q || q.flag === 1 || q.flag === 2) return h;
      const pl = q.top - 0.53; let w = smooth(13, 3.4, q.dist); if (w <= 0 || Math.abs(pl - h) > 25) return h; // 1 on the bed, 0 13 m out: embankment or cutting
      const rd = this.road(x, z); if (rd) w *= smooth(ROAD_W + 1.2, ROAD_W + 4.5, rd.d);
      return lerp(h, pl, w);
    };
    // road distance -> the rail point beside it (train timing); -1 where the line is far from the road
    const m = Math.ceil(this.L / 50) + 1; this.dRail = new Float32Array(m).fill(-1); this.dRailDist = new Float32Array(m).fill(1e9);
    for (let k = 0; k < m; k++) { const p = f.at(k * 50); let best = -1, bd = 1e12;
      for (let i = 0; i < n; i += 2) { const d2 = (X[i] - p.x) ** 2 + (Z[i] - p.z) ** 2; if (d2 < bd) { bd = d2; best = i; } }
      this.dRail[k] = S[best]; this.dRailDist[k] = Math.sqrt(bd); }
    // the viaduct: the run of flag-2 points nearest the set piece
    let a = -1, b = -1; for (let i = 0; i < n; i++) if (F[i] === 2) { if (a < 0) a = i; b = i; } this.viaduct = a >= 0 ? { a, b, s0: S[a], s1: S[b] } : null;
  }
  /** nearest point of the line within rad: { dist, top, flag, i, s } or null */
  railAt(x, z, rad) {
    if (!this.rHash) return null; const B = this.rBox; if (x < B[0] || x > B[1] || z < B[2] || z > B[3]) return null;
    const c = this.rCell, cx = Math.floor(x / c), cz = Math.floor(z / c), rc = Math.ceil(rad / c), X = this.rx, Z = this.rz;
    let bd = rad * rad, bi = -1, bt = 0;
    for (let a = -rc; a <= rc; a++) for (let b = -rc; b <= rc; b++) { const l = this.rHash.get((cx + a + 32768) * 65536 + cz + b + 32768); if (!l) continue;
      for (const i of l) { const dx = X[i + 1] - X[i], dz = Z[i + 1] - Z[i], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - X[i]) * dx + (z - Z[i]) * dz) / L2));
        const ex = X[i] + dx * t - x, ez = Z[i] + dz * t - z, d2 = ex * ex + ez * ez; if (d2 < bd) { bd = d2; bi = i; bt = t; } } }
    if (bi < 0) return null;
    const flag = this.rf[bi] === this.rf[bi + 1] ? this.rf[bi] : Math.max(this.rf[bi], this.rf[bi + 1]) === 3 ? 3 : Math.max(this.rf[bi], this.rf[bi + 1]);
    return { dist: Math.sqrt(bd), top: lerp(this.ry[bi], this.ry[bi + 1], bt), flag, i: bi, s: lerp(this.rs[bi], this.rs[bi + 1], bt) };
  }
  /** position on the line at arc length s (rail top height), with the unit tangent */
  railPos(s, out = {}) {
    const S = this.rs, n = this.rn; s = Math.max(0, Math.min(this.rLen, s));
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const t = (s - S[lo]) / ((S[hi] - S[lo]) || 1), dx = this.rx[hi] - this.rx[lo], dz = this.rz[hi] - this.rz[lo], l = Math.hypot(dx, dz) || 1;
    out.x = lerp(this.rx[lo], this.rx[hi], t); out.z = lerp(this.rz[lo], this.rz[hi], t); out.y = lerp(this.ry[lo], this.ry[hi], t); out.tx = dx / l; out.tz = dz / l; out.flag = this.rf[lo]; out.i = lo;
    return out;
  }
  sAtRoad(d) { const k = Math.max(0, Math.min(this.dRail.length - 1, Math.round(d / 50))); return this.dRailDist[k] < 600 ? this.dRail[k] : -1; }

  // ---------------- light and weather ----------------
  glen(d) { return ramp(this.cfg.glen, d); }
  moorAt(d) { return ramp(this.cfg.moor, d); }
  /** the winter sun at 56.9° N: low in the south (azimuth counted west of north like the Lofoten sun), lower over the ride */
  sun(u, out, sunset) {
    const k = u * u * (3 - 2 * u), el = THREE.MathUtils.degToRad(sunset ? (u <= 0.6 ? 9 - 13 * u : 1.2 - 15 * (u - 0.6)) : 10 - 3.5 * k), az = THREE.MathUtils.degToRad(sunset ? 170 - 40 * u : 192 - 36 * u);
    return out.set(-Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
  }
  sky(d, cover, veil) { const g = this.glen(d), oc = this.w.track.__overcast ? 1 : 0;
    return { cover: Math.max(cover, (this.low ? 0.35 : 0.5) + 0.35 * g, 0.9 * oc), veil: Math.max(veil, (this.low ? 0.12 : 0.25) + 0.5 * g, 0.72 * oc) }; }
  grey(d) { return Math.min(0.92, this.cfg.grey + 0.33 * this.glen(d) + (this.w.track.__overcast ? 0.35 : 0)); }
  fogK(d) { return this.cfg.fog + 1.5 * this.glen(d) + (this.w.track.__overcast ? 0.6 : 0); }
  mistK(d) { return Math.min(1, (this.low ? 0.08 : 0.25) + 0.75 * this.glen(d) + (this.w.track.__overcast ? 0.25 : 0)); }

  // ---------------- models ----------------
  ok(e) { // loaded and shown at this graphics level
    if (!e || e.stub || !e.scene) return false; let v = this.usable.get(e);
    if (v === undefined) { const t = this.A.make(e, null, () => 0.5); v = !t.obj.userData.off; this.usable.set(e, v); }
    return v;
  }
  find(name) { const m = x => x.file.split('/').pop().replace(/\.glb$/, '') === name, e = this.A.list.find(x => m(x) && x.world === 'highlands') || this.A.list.find(m); return this.ok(e) ? e : null; } // our own first: the host has story models of the same name (drache, zauberer ...)
  _parts(e) { // meshes of a model with their transform below the root: one InstancedMesh each
    let p = this.parts.get(e); if (p) return p; p = []; e.scene.updateMatrixWorld(true);
    e.scene.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !Array.isArray(o.material)) p.push({ geo: o.geometry, mat: o.material, m: o.matrixWorld.clone() }); });
    this.parts.set(e, p); return p;
  }
  /** one group of instanced copies: items [{ e, x, y, z, yaw, s (scale | [sx,sy,sz]), pitch }] */
  _instanced(items, shadow) {
    const g = new THREE.Group(), by = new Map();
    for (const it of items) (by.get(it.e) || by.set(it.e, []).get(it.e)).push(it);
    for (const [e, list] of by) for (const pt of this._parts(e)) {
      const im = new THREE.InstancedMesh(pt.geo, pt.mat, list.length);
      list.forEach((it, k) => { _e.set(it.pitch || 0, it.yaw || 0, it.roll || 0); _q.setFromEuler(_e); if (Array.isArray(it.s)) _s.set(...it.s); else _s.setScalar(it.s || 1);
        _m.compose(_p.set(it.x, it.y, it.z), _q, _s).multiply(pt.m); im.setMatrixAt(k, _m); });
      im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); im.layers.set(1); im.name = 'hl:' + (e.name || ''); g.add(im);
    }
    return g;
  }
  _add(o, x, z, range, near = 0) { o.userData.hl = { x, z, range, near }; this.w.scene.add(o); this.props.push(o); return o; }

  // ---------------- placing everything (from WorldScene._placeAssets; ctx null = no models at all) ----------------
  place(ctx) {
    const t0 = performance.now(), w = this.w, f = this.f;
    this._track();
    if (!ctx) return;
    this.ctx = ctx; this.A = ctx.A; this.r = rng(5607);
    const tries = (fn, list) => { for (const a of list) { const o = fn(...a); if (o) return o; } return null; };
    this.tries = tries;
    this._viaduct(); this._station(); this._castle(); this._monument(); this._bridges(); this._crossing();
    this._landmarks(); this._villages(); this._glencoe(); this._ruins(); this._cascades(); this._mist(); this._wraiths(); this._birds(); this._train(); this._livestock(); this._people(); this._beasts();
    this._groundPlan();
    console.info(`RIDEFRAME Highlands: ${this.props.length} eigene Objekte, Bahn ${(this.rLen / 1000 || 0).toFixed(1)} km, ${(performance.now() - t0).toFixed(0)} ms`);
  }
  /** Lofoten bridges the models replace: Ballachulish and the short burn crossings (WorldScene._bridges leaves them out) */
  ownBridge(a, b, name) {
    const has = n => { const e = this.A0.list.find(x => x.file.endsWith('/' + n + '.glb') || x.file === n + '.glb'); return e && !e.stub && e.scene; };
    if (name === 'Ballachulish Bridge') return !!(has('ballachulish_bruecke_mitte') && has('ballachulish_bruecke_rampe'));
    return b - a <= this.cfg.stoneMax && !!(has('steinbruecke_klein_a') || has('steinbruecke_klein_b'));
  }

  _viaduct() {
    const V = this.viaduct; if (!V) return;
    const feld = this.find('viadukt_feld'), kurve = this.find('viadukt_kurve'), hochK = this.find('viadukt_kurve_hoch'), hochF = this.find('viadukt_pfeiler_hoch'), ende = this.find('viadukt_ende');
    if (!feld && !kurve) return;
    const L = V.s1 - V.s0, nb = Math.max(1, Math.round(L / 15)), step = L / nb, p = {}, q = {}, items = [];
    for (let k = 0; k < nb; k++) {
      const s = V.s0 + step * (k + 0.5); this.railPos(s, p); this.railPos(s + 7, q); const pa = this.railPos(s - 7, {});
      const turn = pa.tx * q.tz - pa.tz * q.tx, R = 14 / Math.max(1e-4, Math.abs(Math.asin(Math.max(-1, Math.min(1, turn))))); // turn < 0: left bend
      const y = p.y - 30.56, g = this.f.height(p.x, p.z), deep = g < y - 13 && (hochK || hochF);
      let e = R < 700 && kurve ? (deep && hochK ? hochK : kurve) : (deep && hochF ? hochF : feld || kurve), yaw = Math.atan2(p.tx, p.tz);
      if (e === kurve || e === hochK) { if (turn > 0) yaw += Math.PI; } // the wedge bends to local +X = left of travel; right bends: turned round
      items.push({ e, x: p.x, y, z: p.z, yaw });
    }
    if (ende) for (const [s, dir] of [[V.s0 - step / 2, 1], [V.s1 + step / 2, -1]]) { this.railPos(s, p); items.push({ e: ende, x: p.x, y: p.y - 30.56, z: p.z, yaw: Math.atan2(p.tx * dir, p.tz * dir) }); } // +Z side joins the last arch
    for (const it of items) { const { obj } = this.A.make(it.e, null, this.r); obj.position.set(it.x, it.y, it.z); obj.rotation.y = it.yaw; obj.userData.big = true; this.w.scene.add(obj); this.w.props.push(obj); }
    this.viaductAt = { x: (this.rx[V.a] + this.rx[V.b]) / 2, z: (this.rz[V.a] + this.rz[V.b]) / 2 };
    console.info(`RIDEFRAME Viadukt ${items.length} Teile, ${Math.round(L)} m`);
  }
  _station() {
    const st = this.sp.station, e = this.find('bahnhof_glenfinnan_stil'); if (!st || !e) return;
    const q = this.railAt(st.x, st.z, 400); if (!q) return; const p = this.railPos(q.s);
    // track along local Z at x = -6.45: the building on whichever side of the line is further from the road
    const cand = [1, -1].map(sd => { const nx = p.tz * sd, nz = -p.tx * sd, x = p.x + nx * 6.45, z = p.z + nz * 6.45, rd = this.f.road(x, z); return { sd, x, z, rd: rd ? rd.d : 1e9 }; }).sort((a, b) => b.rd - a.rd)[0];
    if (cand.rd < ROAD_W + 12) return;
    const { obj } = this.A.make(e, null, this.r); obj.position.set(cand.x, p.y - 0.45, cand.z); obj.rotation.y = Math.atan2(p.tx, p.tz) + (cand.sd > 0 ? 0 : Math.PI);
    this.w.scene.add(obj); this.w.props.push(obj); this.ctx.taken.push([cand.x, cand.z, 24]);
  }
  _castle() {
    let c = this.sp.castle; const e = this.find('zauberburg'); if (!c || !e) return;
    { // 1.5 km across Loch Shiel it was a speck from the road (Mac mini 08.12.): brought in to a level knoll on the shore, at most ~750 m out
      const f = this.f, s0 = f.at(0), dx = s0.x - c.x, dz = s0.z - c.z, L0 = Math.hypot(dx, dz);
      const b0 = Math.atan2(-dx, -dz), m = this.sp.monument; let best = null;
      if (L0 > 800) for (let R = 420; R <= 800 && !best; R += 60) for (let k = 0; k <= 24; k++) { const b = b0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.087, x = s0.x + Math.sin(b) * R, z = s0.z + Math.cos(b) * R, h = f.height(x, z); if (h < 4) continue;
        if (m && Math.hypot(m.x - x, m.z - z) < 180) continue; if ((f.road(x, z)?.d ?? 999) < 110) continue;
        let lo = h, hi = h; for (let q = 0; q < 8; q++) { const a = q / 8 * 6.283, hh = f.height(x + Math.cos(a) * 30, z + Math.sin(a) * 30); lo = Math.min(lo, hh); hi = Math.max(hi, hh); }
        if (hi - lo < 14 && lo > 1.5) { best = { ...c, x, z, y: lo }; break; } }
      if (best) { c = best; console.info(`RIDEFRAME Burg ${Math.round(Math.hypot(s0.x - c.x, s0.z - c.z))} m vom Start`); } }
    this.sp.castle = c; const { obj } = this.A.make(e, null, this.r); obj.position.set(c.x, c.y ?? 0, c.z); obj.rotation.y = c.yaw || 0;
    const far = e.farScene ? e.farScene.clone(true) : null; if (far) { far.position.copy(obj.position); far.rotation.copy(obj.rotation); far.userData.castleFar = true; this.w.scene.add(far); }
    this.w.scene.add(obj); this.castle = { near: obj, far, x: c.x, z: c.z, lod: c.far_lod_m || 600 }; this.ctx.taken.push([c.x, c.z, 70]);
  }
  _monument() {
    const m = this.sp.monument, e = this.find('denkmal_glenfinnan_stil'); if (!m || !e) return;
    const { obj } = this.A.make(e, null, this.r); const y = Math.max(this.f.height(m.x, m.z), 1.2); obj.position.set(m.x, y - 0.1, m.z);
    const p = this.f.at(0); obj.rotation.y = Math.atan2(p.x - m.x, p.z - m.z); // faces the road
    this.w.scene.add(obj); this.w.props.push(obj); this.ctx.taken.push([m.x, m.z, 9]);
  }
  _bridges() {
    const f = this.f, names = this.w.track.dem?.bridgeNames || [], list = (this.w.track.dem?.bridges || []).map(([a, b]) => [a, b, (names.find(n => n[0] === a && n[1] === b) || [])[2]]);
    const mitte = this.find('ballachulish_bruecke_mitte'), rampe = this.find('ballachulish_bruecke_rampe'), stones = ['steinbruecke_klein_a', 'steinbruecke_klein_b'].map(n => this.find(n)).filter(Boolean);
    const put = (e, d, flip = false, dy = -0.06) => { const p = f.at(d), q = f.at(d + 4), r = f.at(d - 4), pitch = Math.atan2(q.e - r.e, 8);
      const { obj } = this.A.make(e, null, this.r); obj.position.set(p.x, p.e + dy, p.z); obj.rotation.set(flip ? pitch : -pitch, Math.atan2(p.tx, p.tz) + (flip ? Math.PI : 0), 0, 'YXZ');
      obj.userData.big = true; this.w.scene.add(obj); this.w.props.push(obj); return obj; };
    for (const [a, b, name] of list) {
      if (name === 'Ballachulish Bridge' && mitte && rampe) { const c = (a + b) / 2; put(mitte, c); put(rampe, c + 75); put(rampe, c - 75, true); continue; }
      if (b - a <= this.cfg.stoneMax && stones.length) { const e = stones[Math.round(a / 10) % stones.length], len = e.size[2] * 0.96, n = Math.max(1, Math.ceil((b - a + 6) / len));
        for (let k = 0; k < n; k++) put(e, (a + b) / 2 + (k - (n - 1) / 2) * len, false, -0.08); }
    }
  }
  _crossing() { // the level crossing where the line meets the road (flag 3)
    const e = this.find('bahnuebergang'); if (!e) return;
    for (let i = 0; i < this.rn; i++) if (this.rf[i] === 3 && (i === 0 || this.rf[i - 1] !== 3)) {
      let j = i; while (j + 1 < this.rn && this.rf[j + 1] === 3) j++; const k = (i + j) >> 1, p = this.railPos(this.rs[k]);
      const { obj } = this.A.make(e, null, this.r); obj.position.set(p.x, p.y - 0.5, p.z); obj.rotation.y = Math.atan2(p.tx, p.tz); this.w.scene.add(obj); this.w.props.push(obj);
      this.ctx.taken.push([p.x, p.z, 12]); i = j;
    }
  }

  // ---------------- villages, the town, Glencoe, ruins ----------------
  _villages() {
    const { place } = this.ctx, r = this.r, segs = this.w.track.segments || [], F = n => this.find(n);
    const cottages = (this.low ? ['cottage_grau', 'cottage_grau', 'bauernhof', 'cottage_grau', 'schuppen', 'cottage_weiss'] : ['cottage_weiss', 'cottage_grau', 'cottage_weiss', 'bauernhof', 'schuppen']).map(F).filter(Boolean), inns = ['gasthaus_highland_a', 'gasthaus_highland_b'].map(F).filter(Boolean);
    const terraces = ['reihenhaus_stein_a', 'reihenhaus_stein_b', 'reihenhaus_stein_c'].map(F).filter(Boolean), kirk = F('kirche'), lamp = F('strassenlaterne'), hotel = F('hotel_viktorianisch');
    const furn = ['bushaltestelle', 'holzbank', 'briefkasten'].map(F).filter(Boolean);
    const house = (e, d, off, o = {}) => this.tries((dd, oo) => place(e, dd, oo, { face: 'road', ground: 'centre', ...o }), [[d, off], [d + 14, off], [d - 14, off], [d, off + 9], [d + 22, off + 6], [d - 22, off + 6]]);
    for (const s of segs) { if (!s.village) continue;
      const L = s.to - s.from, a = s.from + L * 0.1, b = s.from + L * 0.9, mid = (a + b) / 2, kind = s.place || 'village';
      if (kind === 'town' && terraces.length) { // Fort William: stone terraces wall to wall along the street, a Victorian hotel, the kirk, street lamps
        const run = Math.min(this.cfg.townRun || 520, b - a - 120); let n = 0; // hl.townRun: Alnwick's streets run longer than Fort William's 520 m
        for (const sd of [1, -1]) for (let d = mid - run / 2; d < mid + run / 2; d += 18.4) { const e = terraces[Math.floor(r() * terraces.length)];
          if (place(e, d, sd * (ROAD_W + 2.6 + e.size[2] / 2), { face: 'road', ground: 'centre', gap: 0.2, radK: 0.62 })) n++; }
        if (hotel) house(hotel, mid + run / 2 + 40, ROAD_W + 6 + hotel.size[2] / 2, { gap: 1 });
        if (kirk) house(kirk, mid - run / 2 - 45, ROAD_W + 8 + kirk.size[2] / 2);
        for (const inn of inns) house(inn, mid + (inn === inns[0] ? -1 : 1) * (run / 2 + 110), -(ROAD_W + 6 + inn.size[2] / 2));
        if (lamp) for (let d = a; d < b; d += 28) place(lamp, d, (Math.round(d / 28) % 2 ? 1 : -1) * (ROAD_W + 1.2), { face: 'road', gap: 0.1, radK: 0.2, overlap: true });
        console.info(`RIDEFRAME Stadt ${s.name}: ${n} Reihenhäuser`); continue;
      }
      const want = kind === 'hamlet' ? 5 : 11, terr = terraces.length && this.cfg.terraces.includes(s.name); let n = 0; // terraces: Kinlochleven's rows of workers' houses
      for (let k = 0; k < want * 4 && n < want && cottages.length; k++) { const d = a + r() * (b - a), sd = r() < 0.72 ? 1 : -1, e = terr && r() < 0.45 ? terraces[Math.floor(r() * terraces.length)] : cottages[Math.floor(r() * cottages.length)];
        if (place(e, d, sd * (ROAD_W + 6 + e.size[2] / 2 + r() * 26), { face: 'road', ground: 'centre', rot: (r() - 0.5) * 0.25 })) n++; }
      if (kind !== 'hamlet') { if (kirk) house(kirk, mid + 60, ROAD_W + 10 + kirk.size[2] / 2); if (inns.length) house(inns[Math.floor(r() * inns.length)], mid - 40, -(ROAD_W + 6 + 6));
        if (lamp) for (let d = a + 20; d < b; d += 40) place(lamp, d, (Math.round(d / 40) % 2 ? 1 : -1) * (ROAD_W + 1.2), { face: 'road', gap: 0.1, radK: 0.2, overlap: true }); }
      for (const e of furn) place(e, a + r() * (b - a), (r() < 0.5 ? 1 : -1) * (ROAD_W + 1.8), { face: 'road', gap: 0.3, radK: 0.3 });
    }
    // Kingshouse: the old inn at the edge of Rannoch Moor, at the finish
    const kh = inns[1] || inns[0]; if (kh && this.cfg.finishInn) house(kh, this.L - 160, ROAD_W + 10 + kh.size[2] / 2);
  }
  _glencoe() {
    const { place, spot } = this.ctx, r = this.r, F = n => this.find(n), C = this.cfg;
    const ow = F('eulenturm'), kn = C.owlery && this.sp[C.owlery.sp]; if (ow && kn) this.owlery = this.tries((d, o) => place(ow, d, o, { face: 'road', ground: 'centre', gap: 3 }), C.owlery.at.map(([dd, o]) => [kn.d + dd, o])); // the owlery: a tall stone tower above the village
    const ss = ['stehender_stein_a', 'stehender_stein_b', 'stehender_stein_c'].map(F).filter(Boolean), rows = (d, off) => { for (let j = 0; j < 3 + Math.floor(r() * 3); j++) place(ss[Math.floor(r() * ss.length)], d + j * 4.5, off + (r() - 0.5) * 2, { face: 'along', rot: (r() - 0.5) * 0.4, gap: 1, radK: 0.5 }); };
    if (ss.length && C.stones) for (const d of C.stones) rows(d + r() * 200, (r() < 0.5 ? -1 : 1) * (30 + r() * 60)); // lines of standing stones on the open ground
    const g = C.market && this.sp[C.market]; if (!g) return;
    const d0 = g.d, stall = F('marktstand_zauber'), kessel = F('kessel'), lat = F('laterne_magisch');
    // a cauldron market: stalls along the land side, cauldrons between them, glowing lanterns on both sides
    if (stall) for (let k = 0; k < 6; k++) { const d = d0 - 33 + k * 11; place(stall, d, ROAD_W + 4.2, { face: 'road', gap: 0.5, radK: 0.5 });
      if (kessel && k % 2) place(kessel, d + 5.5, ROAD_W + 2.6, { face: r() * 6.28, gap: 0.3, radK: 0.4 }); }
    if (lat) for (let d = d0 - 60; d < d0 + 70; d += 16) for (const sd of [1, -1]) place(lat, d + (sd > 0 ? 0 : 8), sd * (ROAD_W + 1.4), { face: 'road', gap: 0.1, radK: 0.2, overlap: true });
    const shop = F('zauberladen'); if (shop) this.tries((d, o) => place(shop, d, o, { face: 'road', ground: 'centre' }), [[d0 + 62, 13], [d0 + 80, 15], [d0 - 70, 13]]);
    const wg = F('wegweiser_zauber'); if (wg) place(wg, d0 - 110, ROAD_W + 2, { face: 'road', gap: 0.3, radK: 0.3 });
    // the witch's cottage further up with glowing mushrooms and a fairy ring
    const hx = F('hexenhaus'), hut = hx && this.tries((d, o) => place(hx, d, o, { face: 'road', ground: 'centre' }), [[d0 + 160, 34], [d0 + 190, 40], [d0 + 230, 30]]);
    if (hut) { for (const [n, dd, oo] of [['leuchtpilze', 8, -6], ['pilzring', -12, 10], ['leuchtpilze', -6, 9]]) { const e = F(n); if (e) { const back = this._dOff(hut.position); place(e, back.d + dd, back.off + oo, { face: r() * 6.28, gap: 0.5, radK: 0.5 }); } } }
    // rune stones in a ring, a stone circle and lines of standing stones on the moor beyond the village
    const rune = F('runenstein'); if (rune) { const c = spot(d0 - 170, this._land(d0 - 170) * 42), R = 8;
      for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, x = c.x + Math.cos(a) * R, z = c.z + Math.sin(a) * R, h = this.f.height(x, z); if (h < 1.5) continue;
        const { obj } = this.A.make(rune, null, r); obj.position.set(x, h - 0.15, z); obj.rotation.y = Math.atan2(c.x - x, c.z - z); this.w.scene.add(obj); this.w.props.push(obj); this.glow ||= []; this.glow.push(obj); }
      this.ctx.taken.push([c.x, c.z, R + 3]); }
    const circ = F('steinkreis'); if (circ) this.tries((d, o) => place(circ, d, o, { face: 0, flat: true, gap: 4 }), [[d0 + 330, 48], [d0 + 380, 60], [d0 + 300, -55]]);
    if (ss.length && !C.stones) for (let k = 0; k < 4; k++) { const d = d0 + 600 + k * 900 + r() * 300; if (d < this.L - 200) rows(d, (r() < 0.5 ? -1 : 1) * (30 + r() * 60)); } // route A: rows on the moor beyond the village
  }
  _ruins() {
    const { place } = this.ctx, r = this.r, F = n => this.find(n);
    const bothy = F('bothy'), ruin = F('cottage_ruine');
    for (const d of this.cfg.ruins) { const e = (d % 2 ? ruin : bothy) || bothy || ruin; if (!e) break;
      this.tries((dd, o) => place(e, dd, o, { face: r() * 6.28, ground: 'centre', gap: 4 }), [[d, 75], [d + 60, 95], [d - 80, 120], [d, -80], [d + 120, 140]]); }
    for (const [n, d, offs] of this.cfg.keeps) { const e = F(n); if (!e) continue;
      this.tries((dd, o) => place(e, dd, o, { face: 'road', ground: 'centre', gap: 6 }), offs.flatMap(o => [[d, o], [d + 90, o], [d - 90, o]])); }
  }
  /** +1 / -1: the side of the road (in place() terms: + = land) with the higher ground at d */
  _land(d) { const a = this.ctx.spot(d, 40), b = this.ctx.spot(d, -40), m = this.ctx.segAt(d).seaSide === 1 ? -1 : 1; return (this.f.height(a.x, a.z) >= this.f.height(b.x, b.z) ? 1 : -1) * m; }
  _dOff(p) { const rd = this.f.road(p.x, p.z), m = this.ctx.segAt(rd.i * DS).seaSide === 1 ? -1 : 1; return { d: rd.i * DS, off: rd.side * m }; }

  // ---------------- Glen Coe: cascades, mist banks, wraiths, ravens ----------------
  _cascades() {
    const e = this.find('wasserfall_kaskade'); if (!e) return; const f = this.f, { spot } = this.ctx;
    let n = 0; const [c0, c1, cmax] = this.cfg.cascades || [0, 0, 0];
    for (let d = c0; d < c1 && n < cmax; d += 700) for (const sd of [1, -1]) {
      let got = null; for (let off = 45; off < 230 && !got; off += 12) { const q = spot(d, sd * off), qb = spot(d, sd * (off + 14)), h = f.height(q.x, q.z), hb = f.height(qb.x, qb.z);
        if (h > f.at(d).e - 6 && hb - h > 9 && f.inLake(q.x, q.z, 4) === null) got = { q, h, off }; }
      if (!got || this.ctx.taken.some(c => Math.hypot(c[0] - got.q.x, c[1] - got.q.z) < c[2] + 12)) continue;
      const p = f.at(d), { obj } = this.A.make(e, null, this.r); obj.position.set(got.q.x, got.h - 0.6, got.q.z);
      obj.rotation.y = Math.atan2(p.x - got.q.x, p.z - got.q.z); obj.scale.setScalar(1.2 + this.r() * 0.5); this.w.scene.add(obj); this.w.props.push(obj); this.ctx.taken.push([got.q.x, got.q.z, 14]);
      obj.traverse(o => { if (o.isMesh && /wasser_fall|gischt/.test(o.name + (o.parent?.name || '')) && o.material?.map) { const m = o.material.map; m.wrapT = THREE.RepeatWrapping; m.needsUpdate = true; (this.scroll ||= new Set()).add(m); } });
      this.cascades.push(obj); n++; break;
    }
    console.info('RIDEFRAME Kaskaden', n);
  }
  _mist() {
    const banks = ['nebelbank_a', 'nebelbank_b'].map(n => this.find(n)).filter(Boolean); if (!banks.length) return; const f = this.f, r = this.r, { spot } = this.ctx;
    const at = [], M = this.cfg.mist || {}; if (M.from != null) for (let d = M.from; d < this.L - 100; d += 260 + r() * 300) at.push(d);
    for (const d of M.at || []) at.push(d); // morning mist on the lochs too
    for (const d of at) for (let k = 0; k < 2; k++) { const e = banks[Math.floor(r() * banks.length)], off = (r() < 0.5 ? -1 : 1) * (ROAD_W + 14 + r() * 110), q = spot(d + (r() - 0.5) * 80, off);
      const h = Math.max(f.height(q.x, q.z), 0.2); const { obj } = this.A.make(e, null, r); obj.position.set(q.x, h + 0.3 + r() * 3, q.z); obj.rotation.y = r() * 6.28; obj.scale.setScalar(1 + r() * 1.8);
      obj.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.renderOrder = 2; } }); this._noMirror(obj);
      obj.userData.drift = { x: q.x, z: q.z, y: obj.position.y, ph: r() * 6.28, a: 6 + r() * 10 }; this._add(obj, q.x, q.z, 900); this.drift.push(obj); }
  }
  _wraiths() {
    const e = this.find('schattengeist'); if (!e) return; const f = this.f, r = this.r, { spot } = this.ctx;
    for (const w0 of this.cfg.wraiths) { const d0 = w0.d ?? w0, shore = !!w0.shore, sea = this.ctx.segAt(d0).seaSide === 1 ? -1 : 1; // place(): + = land side, so the loch is at -sea
      let sd = r() < 0.5 ? -1 : 1, off = sd * (30 + r() * 25); const n = 3 + Math.floor(r() * 3);
      if (shore) { sd = -sea; off = sd * 24; for (let o = 14; o < 70; o += 4) { const q = spot(d0, -sea * o); if (f.height(q.x, q.z) < 0.6) { off = -sea * Math.max(14, o - 6); break; } } } // on the shore: just before the water
      console.info(`RIDEFRAME Schattengeister d=${d0} ${sd > 0 ? 'rechts' : 'links'} ${Math.round(off)} m`);
      for (let k = 0; k < n; k++) { const q = spot(d0 + (r() - 0.5) * 24, off + (r() - 0.5) * (shore ? 6 : 14)), h = shore ? Math.max(0.3, f.height(q.x, q.z)) : f.height(q.x, q.z); if (h < 0.3 || (!shore && h < 1)) continue;
        const { obj, mixer } = this.A.make(e, 'Schweben', r); obj.scale.setScalar(1.15 + r() * 0.3); obj.position.set(q.x, h + 1.2, q.z); this._noMirror(obj);
        obj.userData.hover = { y: h + 1.1 + r() * 0.8, ph: r() * 6.28 }; this._add(obj, q.x, q.z, 300); this.wraiths.push(obj); if (mixer) { mixer.obj = obj; this.mixers.push(mixer); } }
      const nb = this.find('nebelbank_a'); if (nb) { const q = spot(d0, off), h = f.height(q.x, q.z), { obj } = this.A.make(nb, null, r); obj.position.set(q.x, h + 0.4, q.z); obj.scale.setScalar(1.6); this._noMirror(obj);
        obj.userData.drift = { x: q.x, z: q.z, y: h + 0.4, ph: r() * 6, a: 4 }; this._add(obj, q.x, q.z, 900); this.drift.push(obj); }
    }
  }
  _birds() { // owls round the owlery, ravens over Glen Coe; real models when the figure set brings them, else simple flapping stand-ins
    const r = this.r, f = this.f, model = n => this.A.list.find(x => new RegExp(n).test(x.file) && x.world === 'highlands' && this.ok(x)) || this.A.list.find(x => new RegExp(n).test(x.file) && this.ok(x));
    const make = (kind) => { const e = model(kind === 'owl' ? 'eule_flug|eule(?!nturm|_sitz|schnee)' : 'rabe|krähe|kraehe');
      if (e) { const { obj, mixer } = this.A.make(e, e.clips?.find(c => /flieg|gleit|flug/i.test(c.name))?.name, r); if (mixer) { mixer.obj = obj; this.mixers.push(mixer); } return obj; }
      return standInBird(kind); };
    const flock = (x, z, y0, kind, n, R) => { for (let k = 0; k < n; k++) { const o = make(kind); o.userData.circle = { x: x + (r() - 0.5) * 20, z: z + (r() - 0.5) * 20, y: y0 + r() * 10, R: R * (0.6 + r() * 0.6), w: (kind === 'owl' ? 0.35 : 0.22) * (0.8 + r() * 0.4) * (r() < 0.5 ? -1 : 1), ph: r() * 6.28 };
      this._noMirror(o); this._add(o, x, z, 700); this.flyers.push(o); } };
    if (this.owlery) { const p = this.owlery.position; flock(p.x, p.z, p.y + 16, 'owl', 4, 22); }
    for (const o of this.cfg.owls) { const p = o.sp ? this.sp[o.sp] : this.ctx.spot(o.d, o.off || 60); if (!p) continue; const y = Math.max(f.height(p.x, p.z), 0) + (o.y || 22); flock(p.x, p.z, y, 'owl', o.n || 3, o.R || 26); }
    const { spot } = this.ctx; for (const d of this.cfg.ravens) { const q = spot(d, (r() < 0.5 ? -1 : 1) * 70); flock(q.x, q.z, Math.max(f.height(q.x, q.z), 0) + 45, 'raven', 5, 45); }
  }
  _noMirror(o) { o.traverse(c => c.layers.set(1)); }

  // ---------------- the steam train ----------------
  _train() {
    if (!this.rLen) return; const F = n => this.find(n), loco = F('dampflok_v2_schwarz') && this.r() < 0.3 ? F('dampflok_v2_schwarz') : F('dampflok_v2');
    const cars = [F('waggon_v2'), F('waggon_v2'), F('waggon_aussicht')]; if (!loco || cars.some(c => !c)) return;
    const unit = (e, L, z0, wheelR) => { const { obj, mixer } = this.A.make(e, 'Fahren', () => 0); this._noMirror(obj); obj.traverse(c => { c.frustumCulled = false; c.castShadow = true; });
      const wheels = []; obj.traverse(c => { if (/^wheel/.test(c.name)) wheels.push(c); }); this.w.scene.add(obj);
      return { obj, mixer, L, z0, wheelR, wheels, rev: e.clips?.find(c => c.name === 'Fahren')?.duration || 0 }; };
    // loco: front at local z +7.61, tender back to -15.19 (origin at the driving wheels); coaches centred, 21.2 m
    this.train = { units: [unit(loco, 22.8, -3.79, 0.96), ...cars.map(c => unit(c, 21.2, 0, 0.47))], s: -1, v: 0, next: 0, smoke: smokeLayer(), puffT: 0, chuffT: 0, whistled: false };
    this.w.scene.add(this.train.smoke);
    this.train.emitter = this.train.units[0].obj.getObjectByName('smoke_emitter');
    const V = this.viaduct; this.train.s = V ? (V.s0 + V.s1) / 2 - 520 : 100; this.train.v = 11; // the first run: over the viaduct while you set off from Glenfinnan
  }
  _trainUpdate(time, dt, cam, d) {
    const T = this.train; if (!T) return; const inst = this.w.instant, sR = this.sAtRoad(d), V = this.viaduct;
    if (inst && !T.placed) { T.placed = true; // a still (preview shot): put it where it shows
      T.s = d < 2600 && V ? (V.s0 + V.s1) / 2 + 30 : sR >= 0 ? sR + 30 : -1; T.v = 12; }
    if (!inst) {
      T.v = Math.max(9, Math.min(26, 1.3 * (this.w.speed || 0)));
      if (T.s >= 0) T.s += T.v * Math.min(dt, 0.1);
      const gone = T.s < 0 || T.s > this.rLen - 25 || (sR >= 0 && T.s - sR > 1600);
      if (gone && sR > 700 && d > 2600 && d < 25500 && time > T.next) { T.s = sR - 650; T.next = time + 140; T.whistled = false; } // the next one comes up from behind along Loch Eil
      else if (T.s > this.rLen - 25) T.s = -1;
    }
    const show = T.s >= 0 && T.s < this.rLen - 25;
    let off = 0, p = {}, a = {}, b = {};
    for (const u of T.units) { u.obj.visible = show; if (!show) continue;
      const c = T.s - off - u.L / 2; off += u.L + 0.6;
      this.railPos(c + u.L * 0.33, a); this.railPos(c - u.L * 0.33, b); this.railPos(c, p);
      const yaw = Math.atan2(a.x - b.x, a.z - b.z), pitch = Math.atan2(a.y - b.y, Math.hypot(a.x - b.x, a.z - b.z));
      u.obj.position.set((a.x + b.x) / 2 - Math.sin(yaw) * u.z0, (a.y + b.y) / 2, (a.z + b.z) / 2 - Math.cos(yaw) * u.z0); u.obj.rotation.set(-pitch, yaw, 0, 'YXZ');
      const near = Math.hypot(p.x - cam.x, p.z - cam.z) < 260;
      if (u.mixer && u.rev && near) { const per = 2 * Math.PI * u.wheelR * (u === T.units[0] ? 2 : 1); u.mixer.timeScale = T.v * u.rev / per; u.mixer.update(Math.min(dt, 0.1)); } // the clip turns the wheels 2 (loco) / 1 (coach) times
      else if (!u.rev && near) for (const wh of u.wheels) wh.rotation.x += T.v / u.wheelR * Math.min(dt, 0.1);
    }
    // smoke from the chimney (puffs with every exhaust beat), sound: beats, rumble, a whistle as it comes up to you
    const sm = T.smoke; sm.userData.tick(dt, cam, this.w.camera, this.w.renderer);
    if (!show) return;
    const lo = T.units[0].obj; let ex;
    if (T.emitter) { lo.updateMatrixWorld(true); ex = T.emitter.getWorldPosition(_v); } else ex = _v.set(lo.position.x + Math.sin(lo.rotation.y) * 6, lo.position.y + 4.2, lo.position.z + Math.cos(lo.rotation.y) * 6);
    const beat = 4 * T.v / (2 * Math.PI * 0.96); T.puffT += dt * Math.min(beat, 6); // four exhaust beats per driving-wheel turn
    const dist = Math.hypot(ex.x - cam.x, ex.z - cam.z);
    if (inst && !T.prewarm) { T.prewarm = true; for (let k = 0; k < 60; k++) { sm.userData.emit(ex.x - Math.sin(lo.rotation.y) * k * 1.6, ex.y + k * 0.25, ex.z - Math.cos(lo.rotation.y) * k * 1.6, k * 0.12, T.v); } }
    while (T.puffT >= 1) { T.puffT -= 1; sm.userData.emit(ex.x, ex.y, ex.z, 0, T.v, lo.rotation.y);
      if (dist < 700) { const vol = Math.pow(Math.max(0, 1 - dist / 700), 1.6) * 0.8; this.w.events?.sfx('chuff', vol, this._pan(ex)); } }
    if (dist < 900) this.w.events?.sfx('train', Math.pow(Math.max(0, 1 - dist / 900), 1.5), this._pan(ex));
    if (!T.whistled && dist < 320) { T.whistled = true; this.w.events?.sfx('whistle', Math.max(0.25, 1 - dist / 500), this._pan(ex)); }
  }
  _pan(p) { const c = this.w.camera, e = c.matrixWorld.elements, dx = p.x - c.position.x, dz = p.z - c.position.z, l = Math.hypot(dx, dz) || 1; return (dx * e[0] + dz * e[2]) / l; }

  // ---------------- the track: a levelled ballast bed with sleepers and rails (procedural, every 100 m), the 10 m track
  // models close to the camera, telegraph poles with their wires ----------------
  _track() {
    if (!this.rLen) return; const CH = 100, nCh = Math.ceil(this.rLen / CH), gleis = this.A0?.list.find(e => /\/gleis_segment\.glb$|^gleis_segment\.glb$/.test(e.file) && !e.stub && e.scene) || null;
    const ballast = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    const pole = this.A0?.list.find(e => /telegrafenmast\.glb$/.test(e.file) && !e.stub && e.scene) || null;
    this.trackMat = ballast; this.gleis = gleis; this.pole = pole;
    for (let k = 0; k < nCh; k++) { const s0 = k * CH, s1 = Math.min(this.rLen, s0 + CH), p = this.railPos((s0 + s1) / 2);
      this.railChunks.push({ k, s0, s1, x: p.x, z: p.z, mesh: null, glb: null, poles: null }); }
  }
  _trackMesh(c) { // ballast trapezoid + sleepers + two rails as one vertex-coloured mesh
    const pos = [], col = [], idx = [], p = {}, quad = (a, b, cc, d, rgb) => { const n = pos.length / 3; pos.push(...a, ...b, ...cc, ...d); for (let k = 0; k < 4; k++) col.push(...rgb); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    const BAL = [0.42, 0.4, 0.37], SL = [0.26, 0.2, 0.15], RL = [0.36, 0.34, 0.33], RT = [0.62, 0.62, 0.64], GIR = [0.3, 0.31, 0.3];
    const prof = []; for (let s = c.s0; s <= c.s1 + 0.01; s += 2.5) { this.railPos(Math.min(s, c.s1), p); prof.push({ ...p }); }
    const at = (q, u, v) => [q.x + q.tz * u, q.y - 0.51 + v, q.z - q.tx * u]; // u: across (+ = left of travel), v: above the planum
    for (let k = 0; k < prof.length - 1; k++) { const A = prof[k], B = prof[k + 1]; if (A.flag === 2 && B.flag === 2) continue; // the viaduct carries its own track
      quad(at(A, -2.8, 0.02), at(B, -2.8, 0.02), at(B, -1.6, 0.32), at(A, -1.6, 0.32), BAL); quad(at(A, -1.6, 0.32), at(B, -1.6, 0.32), at(B, 1.6, 0.32), at(A, 1.6, 0.32), BAL);
      quad(at(A, 1.6, 0.32), at(B, 1.6, 0.32), at(B, 2.8, 0.02), at(A, 2.8, 0.02), BAL);
      for (const r of [-0.72, 0.72]) { quad(at(A, r - 0.035, 0.51), at(B, r - 0.035, 0.51), at(B, r + 0.035, 0.51), at(A, r + 0.035, 0.51), RT);
        quad(at(A, r - 0.035, 0.36), at(B, r - 0.035, 0.36), at(B, r - 0.035, 0.51), at(A, r - 0.035, 0.51), RL); quad(at(A, r + 0.035, 0.51), at(B, r + 0.035, 0.51), at(B, r + 0.035, 0.36), at(A, r + 0.035, 0.36), RL); }
      if (A.flag === 1 && B.flag === 1) { quad(at(A, 2.0, -0.9), at(B, 2.0, -0.9), at(B, -2.0, -0.9), at(A, -2.0, -0.9), GIR); for (const r of [-2.0, 2.0]) quad(at(A, r, 0.32), at(B, r, 0.32), at(B, r, -0.9), at(A, r, -0.9), GIR); } // a plain girder under the bridges
    }
    const sp = {}; for (let s = c.s0 + 0.35; s < c.s1; s += 0.71) { this.railPos(s, sp); if (sp.flag === 2) continue; // sleepers
      const f0 = { x: sp.x - sp.tx * 0.12, z: sp.z - sp.tz * 0.12, y: sp.y, tx: sp.tx, tz: sp.tz }, f1 = { x: sp.x + sp.tx * 0.12, z: sp.z + sp.tz * 0.12, y: sp.y, tx: sp.tx, tz: sp.tz };
      quad(at(f0, -1.3, 0.37), at(f0, 1.3, 0.37), at(f1, 1.3, 0.37), at(f1, -1.3, 0.37), SL); }
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.trackMat); m.receiveShadow = true; m.layers.set(1); return m;
  }
  _trackGlb(c) { // the detailed 10 m track pieces near the camera
    const items = [], p = {}, q = {};
    for (let s = c.s0; s < c.s1 - 1; s += 10) { this.railPos(s, p); this.railPos(Math.min(s + 10, this.rLen), q); if (p.flag === 2 || q.flag === 2) continue;
      items.push({ e: this.gleis, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 - 0.51, z: (p.z + q.z) / 2, yaw: Math.atan2(q.x - p.x, q.z - p.z), pitch: -Math.atan2(q.y - p.y, Math.hypot(q.x - p.x, q.z - p.z)) }); }
    return items.length ? this._instanced(items, false) : null;
  }
  _poles(c) { // telegraph poles every ~60 m on the left of the line, two wires sagging between them
    const items = [], wire = [], p = {}; let prev = null;
    for (let s = Math.ceil(c.s0 / 60) * 60; s <= c.s1 + 60; s += 60) { this.railPos(s, p); if (p.flag === 2 || p.flag === 1) { prev = null; continue; }
      const x = p.x + p.tz * 3.6, z = p.z - p.tx * 3.6, y = this.f.height(x, z), top = [x, y + 7.35, z];
      if (s <= c.s1) items.push({ e: this.pole, x, y: y - 0.1, z, yaw: Math.atan2(p.tx, p.tz) });
      if (prev) for (const dx of [-0.55, 0.55]) for (let k = 0; k < 6; k++) { const t0 = k / 6, t1 = (k + 1) / 6, sag = t => 4 * t * (1 - t) * 0.45, L = (a, b, t) => a + (b - a) * t;
        const ox = p.tx * dx, oz = p.tz * dx; // crossarm runs across the line
        wire.push(L(prev[0], top[0], t0) - oz, L(prev[1], top[1], t0) - sag(t0), L(prev[2], top[2], t0) + ox, L(prev[0], top[0], t1) - oz, L(prev[1], top[1], t1) - sag(t1), L(prev[2], top[2], t1) + ox); }
      prev = top; }
    const g = items.length && this.pole ? this._instanced(items, true) : new THREE.Group();
    if (wire.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); const l = new THREE.LineSegments(lg, WIRE); l.layers.set(1); g.add(l); }
    return g;
  }

  // ---------------- ground cover, boulders, walls and fences: instanced chunks of 150 m of road, built around the rider ----------------
  _groundPlan() {
    const F = n => this.find(n), sp = (...n) => n.map(F).filter(Boolean);
    this.kinds = { heather: sp('heidekraut_a', 'heidekraut_b', 'heidekraut_c', 'heidekraut_d', 'heidekraut'), bracken: sp('farn_a', 'farn_b', 'farn_c'), grass: sp('moorgras_a', 'moorgras_b', 'moorgras_c'),
      cotton: sp('wollgras_a', 'wollgras_b'), reed: sp('schilf_a', 'schilf_b'), gorse: sp('ginster_a', 'ginster_b'), flower: sp('fingerhut', 'distel'), moss: sp('torfmoos'), peat: sp('torfloch'),
      stone: sp('findling_a', 'findling_b', 'findling_c', 'findling_d'), boulder: sp('findling_e', 'findling_f'), scree: sp('geroell_feld_a', 'geroell_feld_b', 'geroell_feld_c'),
      crag: sp('felswand_stueck_a', 'felswand_stueck_b', 'felswand_stueck_c'), cairn: sp('steinmann'), burn: sp('bach_steine'), wall: sp('trockenmauer_segment'), fence: sp('zaun_draht'), gate: sp('tor_feld'),
      hedge: sp('hecke_weissdorn_a', 'hecke_weissdorn_b'), oak: sp('verwunschener_baum', 'erle_a', 'eberesche_a') };
    this.CH = 150; this.nCh = Math.ceil(this.L / this.CH);
  }
  _buildChunk(k) {
    const K = this.kinds; if (!K) return null; const f = this.f, r = rng(9000 + k * 7), CH = this.CH, d0 = k * CH, cover = [], detail = [], rock = [], walls = [], segs = this.w.track.segments || [];
    const pickW = list => { let s = 0; for (const [, w] of list) s += w; let x = r() * s; for (const [l, w] of list) { if ((x -= w) <= 0) return l; } return list[list.length - 1][0]; };
    const any = l => l[Math.floor(r() * l.length)];
    const spot = (d, off) => { const p = f.at(d), l = Math.hypot(p.tx, p.tz) || 1; return { x: p.x - p.tz / l * off, z: p.z + p.tx / l * off, tx: p.tx / l, tz: p.tz / l }; };
    const okGround = (x, z, h) => h > 1.3 && (f.road(x, z)?.d ?? 99) > ROAD_W + 1.2 && (!f.lakes.length || f.inLake(x, z, 1.5) === null) && !(this.railAt(x, z, 5)) && !this.ctx.taken.some(c => (c[0] - x) ** 2 + (c[1] - z) ** 2 < (c[2] + 1) ** 2);
    const seg = segs.find(s => d0 + CH / 2 >= s.from && d0 + CH / 2 < s.to) || {}, village = !!seg.village;
    const glen = this.glen(d0), moorZ = this.moorAt(d0), low = this.low;
    const N = village ? 260 : low ? 520 : 820;
    for (let i = 0; i < N; i++) {
      const d = d0 + r() * CH, sd = r() < 0.5 ? -1 : 1, off = ROAD_W + 2.2 + Math.pow(r(), 2.1) * 150, q = spot(d, sd * off), h = f.height(q.x, q.z);
      if (!okGround(q.x, q.z, h)) continue;
      const hx = f.height(q.x + 2, q.z), hz = f.height(q.x, q.z + 2), slope = Math.hypot(hx - h, hz - h) / 2, high = smooth(180, 320, h), moor = Math.max(high, moorZ);
      const wet = h < 4 || (f.lakes.length && f.inLake(q.x, q.z, 10) !== null);
      const opts = low ? [[K.grass, 1.2], [K.bracken, slope > 0.12 ? 1.5 : 0.08], [K.gorse, slope > 0.08 || off < 12 ? 1.0 : 0.15], [K.flower, 0.5], [K.reed, wet ? 4 : 0], [K.stone, 0.12]].filter(([l, w]) => l.length && w > 0) // lowland verges: grass tussocks, thistles and foxgloves, gorse on the banks
        : [[K.heather, 3 + 3 * moor], [K.grass, 2.5 + 2 * moor], [K.bracken, slope > 0.08 && h < 280 ? 3.2 * (1 - moor) : 0.2], [K.cotton, 2.2 * moor * (slope < 0.15 ? 1 : 0.2)],
        [K.moss, 0.8 * moor * (slope < 0.1 ? 1 : 0)], [K.gorse, h < 140 && off < 50 ? 1.1 : 0], [K.flower, h < 200 ? 0.15 : 0.03], [K.reed, wet ? 5 : 0], [K.stone, 0.5 + 1.2 * glen + 0.5 * moor]].filter(([l, w]) => l.length && w > 0);
      if (!opts.length) continue;
      const l = pickW(opts), e = any(l), big = l === K.stone;
      ((big || (e.tris || 0) > 600) ? detail : cover).push({ e, x: q.x, y: h - (big ? 0.15 : 0.04), z: q.z, yaw: r() * 6.28, s: (big ? 0.7 + r() * 0.9 : 0.75 + r() * 0.6) }); // heavier plants and small stones: only close by
    }
    // boulders, scree fans and broken crags on the glen sides; peat hags and cairns on the moor
    const nb = low ? 1 : Math.round(3 + 10 * glen + 3 * moorZ);
    for (let i = 0; i < nb; i++) { const d = d0 + r() * CH, sd = r() < 0.5 ? -1 : 1, off = ROAD_W + 8 + Math.pow(r(), 1.3) * 260, q = spot(d, sd * off), h = f.height(q.x, q.z);
      if (!okGround(q.x, q.z, h)) continue; const slope = Math.hypot(f.height(q.x + 4, q.z) - h, f.height(q.x, q.z + 4) - h) / 4;
      let l = K.boulder; if (glen > 0.3 && slope > 0.35 && slope < 1.1 && K.scree.length && r() < 0.6) l = K.scree; else if (glen > 0.3 && slope > 0.55 && off > 40 && K.crag.length && r() < 0.35) l = K.crag;
      else if (moorZ > 0.5 && slope < 0.1 && r() < 0.25 && K.peat.length) l = K.peat; else if (r() < 0.05 && K.cairn.length) l = K.cairn;
      if (!l.length) continue; const e = any(l), down = Math.atan2(-(f.height(q.x + 4, q.z) - h), -(f.height(q.x, q.z + 4) - h));
      rock.push({ e, x: q.x, y: h - (l === K.crag ? 3 : l === K.scree ? 0.2 : 0.3), z: q.z, yaw: l === K.scree ? down : r() * 6.28, s: l === K.crag ? 0.5 + r() * 0.4 : 0.8 + r() * 0.6 }); }
    // drystone walls and wire fences along the road in the low, farmed stretches
    if (low) this._fieldEdges(d0, r, spot, okGround, walls, village);
    else if ((K.wall.length || K.fence.length) && glen < 0.8 && r() < (village ? 0.75 : 0.5)) {
      const useWall = K.wall.length && (r() < 0.65 || !K.fence.length), e = useWall ? K.wall[0] : K.fence[0], len = useWall ? 4.0 : e.size[0] * 0.98, sd = r() < 0.5 ? -1 : 1, off = ROAD_W + 5 + r() * 9;
      let d = d0 + r() * 40; const end = Math.min(d0 + CH, d + 40 + r() * 110);
      for (; d < end; d += len) { const q = spot(d, sd * off), h = f.height(q.x, q.z); if (!okGround(q.x, q.z, h)) continue;
        const q2 = spot(d + len, sd * off), h2 = f.height(q2.x, q2.z); if (Math.abs(h2 - h) > 2.2) continue;
        const yaw = Math.atan2(q2.x - q.x, q2.z - q.z) + (useWall ? 0 : Math.PI / 2);
        walls.push({ e, x: (q.x + q2.x) / 2, y: (h + h2) / 2 - 0.12, z: (q.z + q2.z) / 2, yaw, pitch: useWall ? -Math.atan2(h2 - h, len) : 0, roll: useWall ? 0 : Math.atan2(h2 - h, len) * (sd > 0 ? 1 : 1) }); }
    }
    const p = f.at(d0 + CH / 2), c = { k, x: p.x, z: p.z }, mk = (l, sh) => l.length ? this._instanced(l, sh) : null;
    c.cover = mk(cover, false); c.detail = mk(detail, false); c.rock = mk(rock, true); c.walls = mk(walls, true);
    for (const g of [c.cover, c.detail, c.rock, c.walls]) if (g) this.w.scene.add(g);
    return c;
  }
  /** lowland road edges (Northumberland): hawthorn hedgerows on most of both verges, drystone walls on the higher ground, a field
   *  gate now and then, wire fences where neither model is there; an oak or alder standing in the hedge line */
  _fieldEdges(d0, r, spot, okGround, out, village) {
    const K = this.kinds, f = this.f, CH = this.CH;
    for (const sd of [1, -1]) { if (village && r() < 0.7) continue;
      const hgt = f.at(d0 + CH / 2).e, wallish = K.wall.length && (hgt > 110 || !K.hedge.length) && r() < 0.8, fence = !wallish && !K.hedge.length;
      const e0 = wallish ? K.wall[0] : fence ? K.fence[0] : null; if (!e0 && !K.hedge.length) continue;
      const off = ROAD_W + 2.6 + r() * 1.6, gateAt = K.gate.length && r() < 0.35 ? d0 + 20 + r() * (CH - 40) : -1;
      let d = d0 + r() * 6; const end = d0 + CH;
      while (d < end) { const e = e0 || K.hedge[Math.floor(r() * K.hedge.length)], len = wallish ? 4.0 : fence ? e.size[0] * 0.98 : 4.4; // hedge bodies are 4.6 m (the sprays overhang): chained with a little overlap
        if (gateAt > 0 && d < gateAt && d + len >= gateAt) { const q = spot(d + 2, sd * off), h = f.height(q.x, q.z); const q2 = spot(d + 4.2, sd * off);
          if (okGround(q.x, q.z, h)) out.push({ e: K.gate[0], x: (q.x + q2.x) / 2, y: h - 0.05, z: (q.z + q2.z) / 2, yaw: Math.atan2(q2.x - q.x, q2.z - q.z) + Math.PI / 2 }); d += 5.2; continue; }
        const q = spot(d, sd * off), h = f.height(q.x, q.z), q2 = spot(d + len, sd * off), h2 = f.height(q2.x, q2.z);
        if (okGround(q.x, q.z, h) && okGround(q2.x, q2.z, h2) && Math.abs(h2 - h) < 2.4) {
          const yaw = Math.atan2(q2.x - q.x, q2.z - q.z) + (wallish || !fence ? 0 : Math.PI / 2), pitch = -Math.atan2(h2 - h, len);
          out.push({ e, x: (q.x + q2.x) / 2, y: (h + h2) / 2 - 0.12, z: (q.z + q2.z) / 2, yaw, pitch: fence ? 0 : pitch, roll: fence ? Math.atan2(h2 - h, len) : 0, s: wallish || fence ? 1 : [0.9 + r() * 0.25, 0.85 + r() * 0.35, 1] });
          if (!wallish && !fence && K.oak.length && r() < 0.06) { const q3 = spot(d + len / 2, sd * (off + 1.5)), h3 = f.height(q3.x, q3.z); // a hedgerow tree
            if (okGround(q3.x, q3.z, h3)) out.push({ e: K.oak[Math.floor(r() * K.oak.length)], x: q3.x, y: h3 - 0.2, z: q3.z, yaw: r() * 6.28, s: 0.8 + r() * 0.35 }); }
        }
        d += len;
      }
    }
  }
  /** lowland: deciduous trees only (birch, alder, rowan, the old oak); the Highlands keep every tree of the set */
  treeOk(e) { return !this.low || /birke|erle|eberesche|verwunschener_baum/.test(e.file || e.name || ''); }
  /** big set pieces at their real places (json "hl".landmarks): Alnwick's castle, the Warkworth ruin. Kept clear of the road. */
  _landmarks() {
    for (const L of this.cfg.landmarks || []) { const p = this.sp[L.sp]; if (!p) continue; const e = (L.models || []).map(n => this.find(n)).find(Boolean); if (!e) continue;
      const f = this.f, k = L.scale || 1, R = Math.hypot(e.size[0], e.size[2]) / 2 * k * 0.8, yaw = (p.yaw || 0) + (L.yaw || 0); let x = p.x, z = p.z;
      for (let i = 0; i < 40; i++) { const rd = f.road(x, z); if (!rd || rd.d > R + (L.clear ?? 6) + ROAD_W) break; const q = f.at(rd.i * DS), l = Math.hypot(q.tx, q.tz) || 1, sg = Math.sign((x - q.x) * -q.tz / l + (z - q.z) * q.tx / l) || 1;
        x += -q.tz / l * sg * 3; z += q.tx / l * sg * 3; } // pushed away from the road until the footprint is clear
      let y = 1e9; for (const [a, b] of [[0, 0], [R * 0.6, 0], [-R * 0.6, 0], [0, R * 0.6], [0, -R * 0.6]]) y = Math.min(y, f.height(x + a, z + b)); // on its lowest corner: the walls reach below ground
      const { obj } = this.A.make(e, null, this.r); obj.position.set(x, y - (L.sink ?? 0.3), z); obj.rotation.y = yaw; obj.scale.setScalar(k); obj.userData.big = true;
      const far = e.farScene && L.far_lod_m ? e.farScene.clone(true) : null; if (far) { far.position.copy(obj.position); far.rotation.copy(obj.rotation); far.scale.copy(obj.scale); this.w.scene.add(far); }
      this.w.scene.add(obj); this.w.props.push(obj); this.ctx.taken.push([x, z, R + 4]); if (far) (this.lods ||= []).push({ near: obj, far, x, z, lod: L.far_lod_m });
      for (const [n, dx, dz, dy = 0, s = 1] of L.extra || []) { const e2 = this.find(n); if (!e2) continue; const c = Math.cos(yaw), sn = Math.sin(yaw), ex = x + dx * c + dz * sn, ez = z - dx * sn + dz * c;
        if ((f.road(ex, ez)?.d ?? 99) < Math.hypot(e2.size[0], e2.size[2]) / 2 * s + ROAD_W + 3) continue; // never on or across the road
        const { obj: o2 } = this.A.make(e2, null, this.r); o2.position.set(ex, f.height(ex, ez) - 0.2, ez); o2.rotation.y = yaw + dy; o2.scale.setScalar(s); this.w.scene.add(o2); this.w.props.push(o2); this.ctx.taken.push([ex, ez, Math.hypot(e2.size[0], e2.size[2]) / 2 * s]); }
      if (L.magic) this._magicAt(x, z, yaw, R);
      console.info(`RIDEFRAME Wahrzeichen ${e.name || L.sp} bei d=${p.d}, ${Math.round(Math.hypot(x - p.x, z - p.z))} m verschoben`);
    }
  }
  /** a little magic at a landmark (sparingly, lowland): glowing lanterns along the way to its gate, a robed wizard if the set has one */
  _magicAt(x, z, yaw, R) {
    const lat = this.find('laterne_magisch'), f = this.f, gx = x + Math.sin(yaw) * (R + 3), gz = z + Math.cos(yaw) * (R + 3);
    if (lat) for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) { const px = gx + Math.cos(yaw) * sd * 3 + Math.sin(yaw) * k * 6, pz = gz - Math.sin(yaw) * sd * 3 + Math.cos(yaw) * k * 6; if (f.road(px, pz)?.d < ROAD_W + 1) continue;
      const { obj } = this.A.make(lat, null, this.r); obj.position.set(px, f.height(px, pz) - 0.05, pz); obj.rotation.y = yaw; this.w.scene.add(obj); this.w.props.push(obj); }
    const wz = ['zauberer', 'zauberer_gruen', 'magier'].map(n => this.find(n)).find(Boolean);
    if (wz) { const px = gx + Math.sin(yaw) * 8, pz = gz + Math.cos(yaw) * 8; const { obj, mixer } = this.A.make(wz, wz.clips?.find(c => /stehen|zaubern/i.test(c.name))?.name, this.r);
      obj.position.set(px, f.height(px, pz), pz); obj.rotation.y = yaw; this.w.scene.add(obj); this.w.props.push(obj); if (mixer) { mixer.obj = obj; this.mixers.push(mixer); } }
  }
  /** sheep and cattle grazing in the fields (lowland, and sheep on the Highland verges), when the set brings the models */
  _livestock() {
    const pick = re => { const all = this.A.list.filter(e => re.test(e.name || '') && this.ok(e)), own = all.filter(e => e.world === 'highlands'); return own.length ? own : all; }, sheep = pick(/^schaf/), cows = pick(/^(kuh|rind|hochlandrind)/), r = this.r, f = this.f, { spot } = this.ctx;
    if (!sheep.length && !cows.length) return; let n = 0;
    for (let d = 400; d < this.L - 400; d += (this.low ? 700 : 2600) + r() * 900) {
      const herd = cows.length && (!sheep.length || r() < 0.35) ? cows : sheep, sd = r() < 0.5 ? -1 : 1, off = sd * (22 + r() * 60), cnt = herd === cows ? 3 + Math.floor(r() * 5) : 5 + Math.floor(r() * 9);
      const c = spot(d, off), h0 = f.height(c.x, c.z); if (h0 < 2 || f.road(c.x, c.z)?.d < ROAD_W + 8 || (f.lakes.length && f.inLake(c.x, c.z, 4) !== null)) continue;
      if (herd === sheep) (this.flocks ||= []).push(c);
      for (let k = 0; k < cnt; k++) { const x = c.x + (r() - 0.5) * 34, z = c.z + (r() - 0.5) * 34, h = f.height(x, z); if (h < 1.5 || f.road(x, z)?.d < ROAD_W + 5) continue;
        const e = herd[Math.floor(r() * herd.length)], { obj, mixer } = this.A.make(e, e.clips?.find(cl => /grasen|fressen|stehen/i.test(cl.name))?.name, r);
        obj.position.set(x, h, z); obj.rotation.y = r() * 6.28; this._noMirror(obj); this._add(obj, x, z, 380); if (mixer) { mixer.obj = obj; this.mixers.push(mixer); } n++; }
    }
    console.info('RIDEFRAME Weidetiere', n);
  }
  // ---------------- people and beasts (the figure set: rigged, one clip each, German clip names; skipped when a model is missing) ----------------
  _fig(name, x, z, o = {}) { // one figure standing on the ground, its clip by name pattern, shown within o.range m
    const e = typeof name === 'string' ? this.find(name) : name; if (!e) return null; const h = this.f.height(x, z); if (h < (o.wet ? -1 : 0.4)) return null;
    const clip = e.clips?.find(c => (o.clip || /steh|idle|warten/i).test(c.name))?.name || e.clips?.[0]?.name, { obj, mixer } = this.A.make(e, clip, this.r);
    obj.position.set(x, h + (o.dy || 0), z); obj.rotation.y = o.yaw ?? this.r() * 6.28; if (o.scale) obj.scale.setScalar(o.scale); this._noMirror(obj);
    obj.traverse(c => { if (c.isMesh) { c.castShadow = true; if (c.isSkinnedMesh) c.frustumCulled = false; } }); this._add(obj, x, z, o.range || 260); // skinned (cm rigs under a scaled armature): their bind-pose bounds do not follow the bones, so they are never culled
    if (mixer) { mixer.obj = obj; mixer.timeScale = 0.85 + this.r() * 0.3; this.mixers.push(mixer); } this.ctx.taken.push([x, z, o.R || 1.2]); return obj; }
  _faceRoad(x, z) { const rd = this.f.road(x, z); if (!rd) return this.r() * 6.28; const q = this.f.at(rd.i * DS); return Math.atan2(q.x - x, q.z - z) + (this.r() - 0.5) * 0.8; }
  _people() {
    const { spot } = this.ctx, r = this.r, f = this.f, P = this.cfg.people || {}, segs = this.w.track.segments || [];
    const kinds = (this.low ? ['wanderer', 'schueler', 'schuelerin', 'fischer', 'zauberin', 'wanderer'] : ['schueler', 'schuelerin', 'wanderer', 'hexe', 'zauberer', 'zauberin', 'fischer', 'schueler']).map(n => this.find(n)).filter(Boolean);
    const walkOk = e => e.clips?.some(c => /geh|lauf|walk/i.test(c.name)); let n = 0;
    for (const s of segs) { if (!s.village || !kinds.length) continue; const a = s.from + 30, b = s.to - 30; if (b - a < 60) continue;
      const want = Math.min(160, Math.round((b - a) / (s.place === 'town' ? 22 : s.place === 'hamlet' ? 110 : 45))); // a busy town street, a few souls in a hamlet
      for (let k = 0; k < want; k++) { const e = kinds[Math.floor(r() * kinds.length)], d = a + r() * (b - a), sd = r() < 0.5 ? -1 : 1;
        if (walkOk(e) && r() < 0.55) { // walking along the pavement, turning at the ends of the village
          const off = sd * (ROAD_W + 1.5 + r() * 0.8), q = spot(d, off), o = this._fig(e, q.x, q.z, { clip: /geh|lauf|walk/i, range: 260 }); if (!o) continue;
          this.walkers.push({ o, d, off, a, b, v: (1.1 + r() * 0.4) * (r() < 0.5 ? -1 : 1) }); n++; continue; }
        const off = sd * (ROAD_W + (s.place === 'town' ? 1.6 + r() * 1.4 : 1.8 + r() * 3.2)), q = spot(d, off); /* town: on the pavement in front of the terraces */ if (this._fig(e, q.x, q.z, { yaw: this._faceRoad(q.x, q.z), range: 200 })) n++; }
    }
    // out on the road between the villages: hikers on the verge every ~1 km, now and then a group of students or a wizard waiting by the road
    const out = (this.low ? ['wanderer', 'wanderer', 'fischer', 'schuelerin'] : ['wanderer', 'wanderer', 'schueler', 'schuelerin', 'zauberer', 'hexe', 'fischer']).map(n => this.find(n)).filter(Boolean);
    if (out.length) for (let d = 600 + r() * 400; d < this.L - 300; d += 800 + r() * 700) { if (segs.some(s => s.village && d > s.from - 60 && d < s.to + 60)) continue;
      const e = out[Math.floor(r() * out.length)], sd = r() < 0.5 ? -1 : 1;
      if (walkOk(e) && r() < 0.6) { const off = sd * (ROAD_W + 1.6 + r() * 0.8), q = spot(d, off), o = this._fig(e, q.x, q.z, { clip: /geh|lauf|walk/i, range: 260 }); if (o) this.walkers.push({ o, d, off, a: d - 90, b: d + 90, v: (1.1 + r() * 0.3) * (r() < 0.5 ? -1 : 1) }); continue; }
      const k = 1 + Math.floor(r() * 3); for (let j = 0; j < k; j++) { const q = spot(d + j * 1.6, sd * (ROAD_W + 2 + r() * 2.5)); this._fig(out[Math.floor(r() * out.length)], q.x, q.z, { yaw: this._faceRoad(q.x, q.z), range: 240 }); } }
    // the piper at the start (Glenfinnan): by the road, where you set off
    if (P.piper != null) { const q = spot(P.piper, ROAD_W + 3.5);
      const o = this._fig('dudelsackspieler', q.x, q.z, { yaw: this._faceRoad(q.x, q.z), range: 400 }); if (o) this.calls.push({ o, name: 'dudelsack', R: 260, loop: true }); }
    // the crew on the platform: driver and guard
    if (P.station && this.sp.station) { const st = this.sp.station;
      for (const [nm, dx, dz] of [['lokfuehrer', 4, 3], ['schaffnerin', -5, 2]]) { const x = st.x + dx, z = st.z + dz; if ((f.road(x, z)?.d ?? 99) > ROAD_W + 2) this._fig(nm, x, z, { yaw: this._faceRoad(x, z), range: 300 }); } }
    // two suits of armour at the castle gate, a wizard casting on the terrace (the spell crackles when you come by)
    const c = this.sp.castle; if (c) { const yaw = c.yaw || 0, gx = c.x + Math.sin(yaw) * 46, gz = c.z + Math.cos(yaw) * 46;
      for (const sd of [-1, 1]) this._fig('ruestung', gx + Math.cos(yaw) * sd * 4, gz - Math.sin(yaw) * sd * 4, { yaw, range: 500, clip: /steh|wache|idle/i });
      const wz = this._fig('zauberer', gx + Math.sin(yaw) * 8, gz + Math.cos(yaw) * 8, { yaw, range: 500, clip: /zauber|spell/i }); if (wz) this.calls.push({ o: wz, name: 'zauber', R: 140, every: 14 }); }
    // at the cauldron market: a dwarf and a witch stirring, the cauldrons bubble
    const g = this.cfg.market && this.sp[this.cfg.market]; if (g) {
      for (const [nm, dd, oo] of [['zwerg', -10, ROAD_W + 3.4], ['hexe', 12, ROAD_W + 3.2], ['zauberin', 26, ROAD_W + 3.6]]) { const q = spot(g.d + dd, oo), o = this._fig(nm, q.x, q.z, { yaw: this._faceRoad(q.x, q.z), range: 260 }); if (o && nm === 'hexe') this.calls.push({ o, name: 'kessel', R: 90, loop: true }); } }
    // the troll under a stone bridge
    if (P.troll) { const br = (this.w.track.dem?.bridges || []).filter(([a, b]) => b - a <= this.cfg.stoneMax)[P.troll - 1];
      if (br) { const d = (br[0] + br[1]) / 2, sd = r() < 0.5 ? -1 : 1; for (const off of [12, 16, 20, 9]) { const q = spot(d + 6, sd * off); if (f.height(q.x, q.z) > 0.3) { this._fig('troll', q.x, q.z, { yaw: this._faceRoad(q.x, q.z), range: 300, R: 3 }); break; } } } }
    console.info('RIDEFRAME Highlands Leute', n, 'davon gehend', this.walkers.length);
  }
  _beasts() {
    const { spot } = this.ctx, r = this.r, f = this.f, P = this.cfg.people || {};
    const flyer = (name, x, z, y, R, w) => { const e = this.find(name); if (!e) return null; const { obj, mixer } = this.A.make(e, e.clips?.find(c => /flieg|flug|gleit|fly/i.test(c.name))?.name, r);
      if (mixer) { mixer.obj = obj; this.mixers.push(mixer); } obj.userData.circle = { x, z, y, R, w, ph: r() * 6.28 }; this._noMirror(obj); this._add(obj, x, z, 2500); this.flyers.push(obj); return obj; };
    if (P.dragon != null && P.dragon < this.L) { const q = spot(P.dragon, 260), o = flyer('drache', q.x, q.z, Math.max(f.height(q.x, q.z), 0) + 55, 190, 0.08); if (o) this.calls.push({ o, name: 'drache', R: 700, every: 28 }); }
    const gs = typeof P.griffin === 'string' ? this.sp[P.griffin] : null; if (gs) flyer('greif', gs.x, gs.z, (gs.y ?? f.height(gs.x, gs.z)) + 75, 110, -0.12);
    const glade = (name, d, n = 1) => { if (d == null || d > this.L) return; const sd = r() < 0.5 ? -1 : 1;
      for (const off of [70, 90, 55, 110]) { const q = spot(d, sd * off); if (f.height(q.x, q.z) > 2 && (f.road(q.x, q.z)?.d ?? 99) > ROAD_W + 30) { for (let k = 0; k < n; k++) this._fig(name, q.x + (r() - 0.5) * 8, q.z + (r() - 0.5) * 8, { yaw: this._faceRoad(q.x, q.z), range: 450, R: 2 }); return; } } };
    glade('einhorn', P.unicorn); glade('kentaur', P.centaur);
    for (const d of P.deer || []) glade('rothirsch', d, 2 + Math.floor(r() * 3));
    // a collie with each sheep flock on the verge
    const dog = this.find('collie'); if (dog) for (const c of (this.flocks || []).filter((_, i) => i % 2 === 0)) this._fig(dog, c.x + 18, c.z + 10, { range: 300, yaw: Math.atan2(-18, -10) });
  }
  /** music for the stretch of road: the train, the castle, the glen and the moor, a village, a hard climb; null = the ride's own */
  mood(d) {
    const T = this.train, cam = this.w.camera?.position; if (!cam) return null;
    if (T?.units?.[0]?.obj.visible && Math.hypot(T.units[0].obj.position.x - cam.x, T.units[0].obj.position.z - cam.z) < 600) return 'hl_zug';
    const c = this.castle || (this.lods && this.lods[0]); if (c && Math.hypot(c.x - cam.x, c.z - cam.z) < 900) return 'hl_burg';
    const seg = (this.w.track.segments || []).find(s => d >= s.from - 80 && d < s.to + 40); if (seg?.village) return 'hl_taverne';
    if (this.glen(d) > 0.4 || this.moorAt(d) > 0.5) return 'hl_nebel';
    const a = this.f.at(Math.max(0, d - 150)), b = this.f.at(Math.min(this.L - 1, d + 350)); if ((b.e - a.e) / 500 > 0.045) return 'hl_anstieg';
    return 'highlands';
  }
  _life(time, dt, cam, d) { // walkers, calls (piper, cauldron, wizard, dragon, wraiths, ravens, owls) and the moor wind
    const { spot } = this.ctx || {}, f = this.f, ev = this.w.events, S = ev?.sound;
    if (spot) for (const w of this.walkers) { if (!w.o.visible) continue; w.d += w.v * Math.min(dt, 0.1); if (w.d < w.a || w.d > w.b) { w.v = -w.v; w.d = Math.max(w.a, Math.min(w.b, w.d)); }
      const q = spot(w.d, w.off); w.o.position.set(q.x, f.height(q.x, q.z), q.z); w.o.rotation.y = Math.atan2(q.tx, q.tz) + (w.v < 0 ? Math.PI : 0); }
    if (!S || this.w.instant) return;
    S.ambient('wind_moor', (0.45 * this.moorAt(d) + 0.3 * this.glen(d)) * (this.low ? 0 : 1));
    for (const c of this.calls) { if (!c.o.visible) { if (c.loop) S._loop(c.name, 0, 0); continue; } const p = c.o.position, dist = Math.hypot(p.x - cam.x, p.z - cam.z);
      if (c.loop) { const v = Math.max(0, 1 - dist / c.R); S._loop(c.name, v * v, this._pan(p), v); continue; }
      if (dist < c.R && time > (c.next || 0)) { c.next = time + c.every * (0.8 + Math.random() * 0.5); S.play3d(c.name, ev._where(p, c.R)); } }
    if (time - this.amb.t > 0.5) { this.amb.t = time; // ghosts whisper, ravens call over the glen, owls round the owlery
      let wd = 1e9, wp = null; for (const o of this.wraiths) { const dd = Math.hypot(o.position.x - cam.x, o.position.z - cam.z); if (dd < wd) { wd = dd; wp = o.position; } }
      if (wp && wd < 70 && time > (this.amb.ghost || 0)) { this.amb.ghost = time + 18; S.play3d('geist_fluestern', ev._where(wp, 90)); }
      if (this.glen(d) > 0.3 && time > (this.amb.raven ??= time + 15)) { this.amb.raven = time + 35 + Math.random() * 45; const q = spot?.(d + 80, (Math.random() < 0.5 ? -1 : 1) * 60); if (q) S.play3d('rabe', ev._where({ x: q.x, z: q.z }, 200)); }
      const owl = this.flyers.find(b => b.visible && /eule/.test(b.userData.asset || '') && Math.hypot(b.position.x - cam.x, b.position.z - cam.z) < 120);
      if (owl && time > (this.amb.owl || 0)) { this.amb.owl = time + 40 + Math.random() * 30; S.play3d('eule', ev._where(owl.position, 150)); } }
  }
  _dropChunk(c) { for (const g of [c.cover, c.detail, c.rock, c.walls]) if (g) { this.w.scene.remove(g); g.traverse(o => o.isInstancedMesh && o.dispose()); } }

  // ---------------- every frame (WorldScene._life) ----------------
  update(time, dt, cam, d) {
    const W = this.w, inst = W.instant;
    // chunks: build the ones ahead and around within the budget (all at once for a still), drop far ones
    if (this.kinds) { const t0 = performance.now(), kc = Math.max(0, Math.min(this.nCh - 1, Math.floor(d / this.CH))), want = [];
      for (let k = Math.max(0, kc - 3); k <= Math.min(this.nCh - 1, kc + 6); k++) if (!this.chunks.has(k)) want.push(k);
      want.sort((a, b) => Math.abs(a - kc - 0.5) - Math.abs(b - kc - 0.5));
      for (const k of want) { if (!inst && performance.now() - t0 > 6) break; this.chunks.set(k, this._buildChunk(k)); if (!inst) break; }
      for (const [k, c] of this.chunks) { if (!c) continue; const dist = Math.hypot(c.x - cam.x, c.z - cam.z);
        if (Math.abs(k - kc) > 14) { this._dropChunk(c); this.chunks.delete(k); continue; }
        if (c.cover) c.cover.visible = dist < 330; if (c.detail) c.detail.visible = dist < 210; if (c.rock) c.rock.visible = dist < 1200; if (c.walls) c.walls.visible = dist < 520; } } // chunk centre to camera (chunks are 150 m long)
    // track chunks
    if (this.railChunks.length && (!this._tT || time - this._tT > 0.4 || inst)) { this._tT = time; let built = 0;
      for (const c of this.railChunks) { const dist = Math.hypot(c.x - cam.x, c.z - cam.z);
        if (dist < 2600 && !c.mesh && (inst || built < 2)) { c.mesh = this._trackMesh(c) || new THREE.Group(); W.scene.add(c.mesh); built++; }
        if (this.gleis && dist < 170 && !c.glb && (inst || built < 3)) { c.glb = this._trackGlb(c) || new THREE.Group(); W.scene.add(c.glb); built++; }
        if (this.pole && dist < 650 && !c.poles && (inst || built < 3)) { c.poles = this._poles(c); W.scene.add(c.poles); built++; }
        const g = !!(c.glb && dist < 170);
        if (c.mesh) c.mesh.visible = dist < 2600 && !g; if (c.glb) c.glb.visible = g; if (c.poles) c.poles.visible = dist < 650;
        if (c.glb && dist > 400) { W.scene.remove(c.glb); c.glb.traverse(o => o.isInstancedMesh && o.dispose()); c.glb = null; } } }
    // the castle: the detailed model near, its light far model beyond the LOD distance
    if (this.castle) { const c = this.castle, dist = Math.hypot(c.x - cam.x, c.z - cam.z); c.near.visible = !c.far || dist < c.lod; if (c.far) c.far.visible = dist >= c.lod && dist < 9000; }
    if (this.lods) for (const c of this.lods) { const dist = Math.hypot(c.x - cam.x, c.z - cam.z); c.near.visible = dist < c.lod; c.far.visible = dist >= c.lod && dist < 9000; }
    for (const o of this.props) { const u = o.userData.hl; o.visible = Math.hypot(u.x - cam.x, u.z - cam.z) < u.range; }
    for (const o of this.drift) if (o.visible) { const q = o.userData.drift; o.position.set(q.x + Math.sin(time * 0.03 + q.ph) * q.a, q.y + Math.sin(time * 0.11 + q.ph) * 0.4, q.z + Math.cos(time * 0.025 + q.ph) * q.a); }
    for (const o of this.wraiths) if (o.visible) { const h = o.userData.hover; o.position.y = h.y + Math.sin(time * 0.7 + h.ph) * 0.35; o.rotation.y = Math.atan2(cam.x - o.position.x, cam.z - o.position.z) + Math.sin(time * 0.3 + h.ph) * 0.3; }
    for (const m of this.mixers) if (m.obj.visible) m.update(Math.min(dt, 0.1));
    for (const b of this.flyers) if (b.visible) { const c = b.userData.circle, a = c.ph + time * c.w;
      b.position.set(c.x + Math.cos(a) * c.R, c.y + Math.sin(time * 0.4 + c.ph) * 3, c.z + Math.sin(a) * c.R); b.rotation.y = -a + (c.w > 0 ? 0 : Math.PI);
      b.userData.flap?.(time); }
    if (this.scroll) for (const m of this.scroll) m.offset.y = (m.offset.y - dt * 0.8) % 1;
    { let best = null, bd = 260; for (const o of this.cascades) { const dist = Math.hypot(o.position.x - cam.x, o.position.z - cam.z); if (dist < bd) { bd = dist; best = o; } } // the nearest cascade roars
      if (best) W.events?.sfx('waterfall', Math.pow(1 - bd / 260, 1.6), this._pan(best.position)); }
    this._trainUpdate(time, dt, cam, d); this._life(time, dt, cam, d);
    // the ground mist follows the road: thin over the lochs, thick in Glen Coe and on Rannoch Moor
    const mu = W.mist?.material.uniforms; if (mu?.uK) { mu.uK.value = this.mistK(d); mu.uBase.value = this.f.at(d).e; }
  }
}

const WIRE = new THREE.LineBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0.7 });

/** a flapping stand-in bird until real models arrive: an owl (round, tawny) or a raven (black, wedge tail) */
function standInBird(kind) {
  const owl = kind === 'owl', g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: owl ? 0x8c7458 : 0x141518, roughness: 0.9, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.SphereGeometry(owl ? 0.22 : 0.16, 8, 6), mat); body.scale.set(1, owl ? 1 : 0.8, owl ? 1.3 : 2.4); g.add(body);
  const wing = sd => { const s = new THREE.Shape(); s.moveTo(0, -0.12); s.lineTo(sd * (owl ? 0.62 : 0.7), -0.05); s.lineTo(sd * (owl ? 0.55 : 0.66), 0.12); s.lineTo(0, 0.16);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat); m.rotation.x = -Math.PI / 2; const p = new THREE.Group(); p.add(m); g.add(p); return p; };
  const L = wing(1), R = wing(-1); g.scale.setScalar(owl ? 2.2 : 2.4);
  g.userData.flap = t => { const a = Math.sin(t * (owl ? 6 : 8) + g.id) * 0.55; L.rotation.z = a; R.rotation.z = -a; };
  g.traverse(o => { o.castShadow = false; }); return g;
}

/** soft steam puffs (one draw call): puffs rise, drift with the wind and the train's wake, grow and fade */
function smokeLayer(N = 220) {
  const g = new THREE.BufferGeometry(), P = new Float32Array(N * 3), A = new Float32Array(N * 2), V = new Float32Array(N * 3), age = new Float32Array(N).fill(99);
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.BufferAttribute(A, 2)); // size, alpha
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: { uScale: { value: 600 }, ...THREE.UniformsLib.fog },
    vertexShader: `attribute vec2 aS; uniform float uScale; varying float vA;
#include <fog_pars_vertex>
void main() { vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition; gl_PointSize = aS.x * uScale / max(1., -mvPosition.z); vA = aS.y;
#include <fog_vertex>
}`,
    fragmentShader: `varying float vA;
#include <fog_pars_fragment>
void main() { vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1.) discard; float a = (1. - r) * (1. - r) * vA; vec3 c = mix(vec3(.93, .93, .94), vec3(.72, .73, .76), q.y * .5 + .5);
gl_FragColor = vec4(c, a);
#include <fog_fragment>
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.layers.set(1); o.renderOrder = 3;
  let head = 0;
  o.userData.emit = (x, y, z, a0 = 0, v = 10, yaw = 0) => { const i = head; head = (head + 1) % N; P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; age[i] = a0;
    V[i * 3] = -Math.sin(yaw) * v * 0.15 + (Math.random() - 0.5) * 0.8 + 0.6; V[i * 3 + 1] = 2.2 + Math.random() * 1.2; V[i * 3 + 2] = -Math.cos(yaw) * v * 0.15 + (Math.random() - 0.5) * 0.8; };
  o.userData.tick = (dt, cam, camera, renderer) => { dt = Math.min(dt, 0.1); const h = renderer.domElement.height || 600; m.uniforms.uScale.value = h / (2 * Math.tan(camera.fov * Math.PI / 360));
    let live = 0;
    for (let i = 0; i < N; i++) { if (age[i] > 7) { A[i * 2 + 1] = 0; continue; } live++; age[i] += dt; const t = age[i];
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt; V[i * 3 + 1] *= 1 - 0.25 * dt; V[i * 3] *= 1 - 0.3 * dt; V[i * 3 + 2] *= 1 - 0.3 * dt;
      A[i * 2] = 1.6 + t * 1.6; A[i * 2 + 1] = 0.75 * smooth(0, 0.25, t) * (1 - smooth(1.5, 7, t)); }
    g.attributes.position.needsUpdate = true; g.attributes.aS.needsUpdate = true; o.visible = live > 0; };
  return o;
}
