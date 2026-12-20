// Navigating on the ride screen (20.12.): a layer on the recorder, not a second recorder. The banner with the next
// maneuver (drawn arrow, distance, street, "then" hint), off route with the way back and Reroute, arrived; the map that
// follows heading-up (north-up toggle, recenter after panning) with the route ahead in orange and the ridden part dimmed,
// zoom by speed and closer before a turn; the strip with distance / climb left, ETA and the profile ahead; the voice.
// The logic (what to say, when) is pure in js/navguide.js; this file only draws, speaks and moves the map.
import { manIcon } from './navicons.js';
import { bannerDist, pointAt, profilePath, etaSeconds, manText } from './navguide.js';
import { esc, fmtNum } from './util.js';

const ORANGE = '#ff5a1f', R_E = 6371008.8, rad = x => x * Math.PI / 180, deg = x => x * 180 / Math.PI;
const ll = pts => pts.map(p => [p[0], p[1]]);
const SPK = on => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none"/>${on ? '<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/>' : '<path d="M16 9l5 6M21 9l-5 6"/>'}</svg>`;

// ---------------- voice ----------------
export const voice = {
  muted: false, voice: null,
  pick() { const v = window.speechSynthesis?.getVoices?.() || []; this.voice = v.find(x => /^en-GB/i.test(x.lang)) || v.find(x => /^en/i.test(x.lang)) || null; },
  /** iOS speaks only after a first utterance inside a tap: called from Start */
  unlock() { try { const s = window.speechSynthesis; if (!s) return; this.pick(); s.onvoiceschanged = () => this.pick(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; s.speak(u); } catch {} },
  say(t, urgent = false) {
    if (this.muted || !t) return; try { const s = window.speechSynthesis; if (!s) return; if (urgent) s.cancel();
      const u = new SpeechSynthesisUtterance(t); u.lang = 'en-GB'; if (this.voice) u.voice = this.voice; u.rate = 1.02; s.speak(u); } catch {}
  },
};
export const buzz = p => { try { navigator.vibrate?.(p); } catch {} };

// ---------------- banner ----------------
/** the banner over the map: { cls, html }. s = NavGuide state, o = { muted, canReroute, rerouting, heading } */
export function banner(s, o = {}) {
  const mute = `<button class="nmute" id="oMute" aria-label="${o.muted ? 'Voice on' : 'Mute voice'}" aria-pressed="${o.muted}">${SPK(!o.muted)}</button>`;
  if (s?.done) return { cls: 'onav nban done', html: `<div class="nicw">${manIcon('arrive')}</div><div class="nmain"><b class="nbig">Arrived</b><span class="nst">You have arrived</span></div>${mute}` };
  if (s?.off) {
    const d = bannerDist(s.offD), rot = Math.round((s.back ?? 0) - (o.heading ?? 0));
    return { cls: 'onav nban off', html: `<div class="nicw"><i class="oarr" style="transform:rotate(${rot}deg)" title="Way back"><svg viewBox="0 0 48 48" class="nico"><path d="M24 6l14 30-14-8-14 8z" fill="currentColor"/></svg></i></div>
      <div class="nmain"><b class="nlab">Off route · ${d.v} ${d.u}</b><span class="nst">${o.rerouting ? 'Finding a way back …' : o.err ? esc(o.err) : 'Back to the route'}</span></div>
      ${o.canReroute ? `<button class="nrr" id="oReroute" ${o.rerouting ? 'disabled' : ''}>Reroute</button>` : ''}${mute}` };
  }
  const m = s?.man; if (!m) return { cls: 'onav nban wait', html: `<div class="nicw">${manIcon('straight')}</div><div class="nmain"><b class="nlab">Follow the route</b><span class="nst">${s ? '' : 'Waiting for GPS'}</span></div>${mute}` };
  const d = bannerDist(m.d), st = m.street || (m.k === 'roundabout' ? `${m.exit ? ordinal(m.exit) + ' exit' : 'Roundabout'}` : m.k === 'arrive' ? 'Destination' : manText(m, false));
  const th = s.then ? `<div class="nthen"><span>then</span>${manIcon(s.then.k, s.then.exit, 'nico sm')}<span>${esc(s.then.street || (s.then.k === 'arrive' ? 'arrive' : manText(s.then, false)))}</span></div>` : '';
  return { cls: `onav nban ${m.d <= 60 ? 'now' : ''} ${th ? 'has-then' : ''}`, html: `<div class="nicw">${manIcon(m.k, m.exit)}</div><div class="nmain"><b class="nbig num">${d.v}<small>${d.u}</small></b><span class="nst">${esc(st)}</span></div>${mute}${th}` };
}
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

// ---------------- strip ----------------
const profCache = new WeakMap();
/** distance left, climb left, ETA, and the profile of the route with the ridden part dimmed and the position marked */
export function strip(g, s, v) {
  const left = s ? s.left : g.len, cl = s ? s.climbLeft : g.climb, eta = new Date(Date.now() + etaSeconds(left, cl, v) * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  let pp = profCache.get(g); if (pp === undefined) { pp = profilePath(g.pts, 300, 40); profCache.set(g, pp); }
  const x = (Math.min(1, (s?.along || 0) / (g.len || 1)) * 300).toFixed(1);
  return `<div class="nnum"><b class="num">${left >= 1000 ? fmtNum(left / 1000, 1) : Math.round(left / 10) * 10}</b><small>${left >= 1000 ? 'km' : 'm'} left</small></div><div class="nnum"><b class="num">${fmtNum(cl)}</b><small>m ↑ left</small></div><div class="nnum"><b class="num">${eta}</b><small>ETA</small></div>`
    + (pp ? `<svg class="nprof" viewBox="0 0 300 40" preserveAspectRatio="none"><path d="${pp.d}"/><rect x="0" y="0" width="${x}" height="40" class="nrid"/><line x1="${x}" x2="${x}" y1="0" y2="40"/></svg>` : '');
}

// ---------------- the map ----------------
/** moves a Leaflet map like a navigation app: follow with the rider in the lower third, heading-up while moving (north-up
 *  when chosen), zoom by speed and closer before a turn. Heading-up rotates the map's element (a square the size of the
 *  box's diagonal, so no corner shows); a touch on the map turns it north-up and stops following until Recenter. */
export class NavMap {
  constructor(map, box, g, o = {}) {
    this.map = map; this.box = box; this.el = map.getContainer(); this.o = o; this.northUp = !!o.northUp; this.follow = true; this.rot = 0; this.z = null; this.last = null;
    box.classList.add('navmap'); this.size();
    this.dim = L.polyline([], { color: ORANGE, weight: 7, opacity: .3, className: 'rt-dim', interactive: false }).addTo(map);
    this.ahead = L.polyline([], { color: ORANGE, weight: 6, opacity: 1, className: 'rt-ahead', interactive: false }).addTo(map);
    this.next = L.circleMarker([0, 0], { radius: 6, color: '#0b0b0b', weight: 3, fillColor: '#fff', fillOpacity: 1, interactive: false });
    this.setGuide(g);
    this.down = e => { if (e.target.closest('button')) return; if (this.follow) { this.follow = false; this.turn(0, false); o.onFollow?.(false); } };
    box.addEventListener('pointerdown', this.down, { capture: true });
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.size()) : null; this.ro?.observe(box);
  }
  size() { const w = this.box.clientWidth, h = this.box.clientHeight, d = Math.ceil(Math.hypot(w, h)); if (!w || !h) return;
    Object.assign(this.el.style, { width: d + 'px', height: d + 'px', left: Math.round((w - d) / 2) + 'px', top: Math.round((h - d) / 2) + 'px' }); this.map.invalidateSize({ pan: false }); if (this.follow && this.last) this.update(...this.last); }
  setGuide(g) { this.g = g; this.dim.setLatLngs(ll(g.pts)); this.ahead.setLatLngs(ll(g.pts)); this.dim.bringToFront(); this.ahead.bringToFront(); }
  marker(pt) {
    if (!this.me) { this.me = L.marker(pt, { interactive: false, zIndexOffset: 2000, icon: L.divIcon({ className: 'nmew', html: '<i class="nme"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="15"/><path d="M20 8l8 19-8-5-8 5z"/></svg></i>', iconSize: [40, 40], iconAnchor: [20, 20] }) }).addTo(this.map); }
    else this.me.setLatLng(pt);
    return this.me;
  }
  /** rotate the map so `h` (deg) points up; the shorter way round */
  turn(h, smooth = true) { let d = ((-h - this.rot) % 360 + 540) % 360 - 180; this.rot += d; this.el.style.transition = smooth ? 'transform .8s linear' : 'none'; this.el.style.transform = this.rot ? `rotate(${this.rot.toFixed(1)}deg)` : ''; this.box.dataset.rot = Math.round(((-this.rot % 360) + 360) % 360); }
  setNorthUp(on) { this.northUp = on; if (this.last) this.update(...this.last); }
  recenter() { this.follow = true; this.o.onFollow?.(true); if (this.last) this.update(...this.last); }
  /** one GPS fix: pt, heading (deg or null), speed m/s, the guide's state */
  update(pt, heading, v, s) {
    this.last = [pt, heading, v, s]; const g = this.g;
    const me = this.marker(pt), ico = me.getElement()?.firstChild; if (ico) ico.style.transform = `rotate(${Math.round(heading ?? 0)}deg)`; me.getElement()?.classList.toggle('nohead', heading == null);
    if (s && g.started) { const a = pointAt(g.pts, g.cum, g.along); this.ahead.setLatLngs([[a.pt[0], a.pt[1]], ...ll(g.pts.slice(a.i + 1))]); }
    if (s?.man && !s.off) { this.next.setLatLng([s.man.lat, s.man.lon]); if (!this.map.hasLayer(this.next)) this.next.addTo(this.map); } else this.next.remove();
    if (!this.follow) return;
    this.turn(this.northUp ? 0 : heading != null && v > 1.5 ? heading : -this.rot);
    let z = v < 4 ? 17 : v < 8 ? 16.5 : v < 11 ? 16 : 15.5; if (s?.man && s.man.d < 150 && !s.off) z = Math.min(17.5, z + .75);
    if (this.z == null || Math.abs(z - this.z) >= .25) this.z = z;
    const mpp = 156543.03 * Math.cos(rad(pt[0])) / 2 ** this.z, k = this.box.clientHeight * .22 * mpp, b = rad(this.northUp ? 0 : -this.rot);
    const c = [pt[0] + deg(k * Math.cos(b) / R_E), pt[1] + deg(k * Math.sin(b) / (R_E * Math.cos(rad(pt[0]))))];
    this.map.setView(c, this.z, { animate: false });
  }
  destroy() { this.box.removeEventListener('pointerdown', this.down, { capture: true }); this.ro?.disconnect(); this.box.classList.remove('navmap'); Object.assign(this.el.style, { width: '', height: '', left: '', top: '', transform: '' }); }
}
