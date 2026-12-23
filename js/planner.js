// The route planner (20.12.): start = my position (or a searched place / a tapped point), destination by search or a tap,
// via points by tapping the map (each goes where it lengthens the route least), markers to drag, undo, round trip, the
// bike (Road / Gravel / Bike). Every change asks our server for the route (tools/nav-api.mjs: Valhalla behind it) and draws
// it with distance, climb, time and the elevation profile. Save keeps it in the routes list, Start saves and navigates.
// 23.12. stages: a via point chosen by its name (the + row, a search) is a STOP, the end of a stage ("to Alpe d'Huez, then
// on"); a point tapped on the map only shapes the way. A tap on a via row's dot switches between the two. Climb and profile
// come from js/elevation.js (the stored route's own numbers), the stages are listed under the profile.
// iOS: no field is ever focused from script (it reopens the keyboard / pickers); a choice only blurs.
import { esc, fmtNum } from './util.js';
import { makeRoute } from './navroute.js';
import { alignMan, viaSlot, etaSeconds, defaultSpeed, hm } from './navguide.js';
import { buildProfile, profileSvg, stages } from './elevation.js';
import { nav, signedIn } from './navapi.js';
import { afterSave, stageRows, resend } from './routespage.js';
import { TILES, LABELS, ATTR, NATIVE_MAX } from './maptiles.js';

const $ = (s, r = document) => r.querySelector(s);
const PROF = [['road', 'Road'], ['gravel', 'Gravel'], ['bike', 'Bike']];
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

export function openPlanner(C, { edit = null, onSaved } = {}) {
  const fix = C.fix();
  let wps = edit?.plan?.wps ? edit.plan.wps.map(w => ({ ...w })) : [fix ? { pt: fix, name: 'My position', me: true } : null, null];
  let profile = edit?.plan?.profile || ls.get('rf_plan_profile') || 'road', round = !!edit?.plan?.round, res = null, prof = null, err = '', busy = false, hist = [], ctl = null, active = -1;
  const p = document.createElement('div'); p.className = 'rpage rplan'; document.body.append(p); document.documentElement.classList.add('rpage-open');
  p.innerHTML = `<div class="rmap full" id="plMap"></div>
    <header class="plhead"><button class="pback" id="plBack" aria-label="Back">‹</button><div class="plcol"><div class="plfields" id="plF"></div><div class="plsug" id="plSug" hidden></div></div></header>
    <section class="plpanel"><div class="plbtns"><button id="plUndo" aria-label="Undo" title="Undo"><svg viewBox="0 0 24 24"><path d="M9 7H5V3M5.5 7.5A8 8 0 1 1 4 13"/></svg></button><button id="plMe" aria-label="My position" title="My position"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button></div>
      <span class="plattr">${ATTR}</span>
      <div class="plopts"><div class="pseg plprof" id="plProf">${PROF.map(([k, l]) => `<button data-p="${k}" class="${profile === k ? 'on' : ''}">${l}</button>`).join('')}</div><button class="plround" id="plRound" aria-pressed="false"><svg viewBox="0 0 24 24"><circle cx="6" cy="18" r="2.2"/><path d="M8.2 18H15a4.5 4.5 0 0 0 0-9H8a3.5 3.5 0 0 1 0-7h8"/><path d="M14 0l2.5 2-2.5 2"/></svg>Round trip</button></div>
      <div class="rstats" id="plStats"></div><div id="plProfile"></div><div class="rstages" id="plStages" hidden></div><p class="rmsg" id="plMsg" hidden></p>
      <footer class="rfoot"><button class="btn ghost" id="plSave" disabled>Save</button><button class="btn" id="plGo" disabled>Start</button></footer></section>`;
  const close = () => { ctl?.abort(); p.remove(); if (!document.querySelector('.rpage')) document.documentElement.classList.remove('rpage-open'); };
  const map = L.map($('#plMap', p), { zoomControl: false, attributionControl: false, zoomSnap: .25 }).setView(fix || wps.find(Boolean)?.pt || [51.16, 10.45], fix || wps.some(Boolean) ? 14 : 5);
  L.tileLayer(TILES(), { attribution: ATTR, maxZoom: 19, maxNativeZoom: NATIVE_MAX }).addTo(map); L.tileLayer(LABELS(), { maxZoom: 19, maxNativeZoom: NATIVE_MAX }).addTo(map);
  let line = null, under = null; const marks = L.layerGroup().addTo(map), me = fix ? L.circleMarker(fix, { radius: 7, color: '#fff', weight: 2, fillColor: '#3d8bff', fillOpacity: 1, interactive: false }).addTo(map) : null;
  const snap = () => { hist.push(JSON.stringify({ wps, round })); if (hist.length > 40) hist.shift(); };
  const label = i => i === 0 ? 'Start' : i === wps.length - 1 ? 'Destination' : 'Via';

  function rows() {
    $('#plF', p).innerHTML = wps.map((w, i) => `<div class="plrow">${i && i < wps.length - 1 ? `<button class="pldot ${w?.stop ? 'st' : 'v'}" data-t="${i}" aria-pressed="${!!w?.stop}" aria-label="${w?.stop ? 'Stop' : 'Via point'}" title="${w?.stop ? 'Stop: a stage ends here' : 'Via point'}">${i}</button>` : `<i class="pldot ${i === 0 ? 's' : 'd'}"></i>`}
      <input data-i="${i}" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="${label(i)}" value="${esc(w?.name || '')}">
      ${i > 0 && i < wps.length - 1 ? `<button class="plx" data-x="${i}" aria-label="Remove">✕</button>` : i === wps.length - 1 ? '<button class="plx plus" id="plAdd" aria-label="Add via point" title="Add via point">+</button>' : ''}</div>`).join('');
    $('#plF', p).querySelectorAll('input').forEach(inp => {
      inp.onfocus = () => { active = +inp.dataset.i; inp.select?.(); if (active === 0) sugMe(); };
      inp.oninput = () => { active = +inp.dataset.i; clearTimeout(rows.t); const q = inp.value.trim(); if (q.length < 2) { active === 0 ? sugMe() : sug(null); return; } rows.t = setTimeout(() => find(q, active), 350); };
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const b = $('#plSug [data-s]', p); b?.click(); } };
      inp.onblur = () => setTimeout(() => { if (!p.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') { sug(null); active = -1; } }, 200);
    });
    $('#plF', p).querySelectorAll('[data-x]').forEach(b => b.onclick = () => { snap(); wps.splice(+b.dataset.x, 1); changed(); });
    $('#plF', p).querySelectorAll('[data-t]').forEach(b => b.onclick = () => { const w = wps[+b.dataset.t]; if (!w) return; snap(); if (w.stop) delete w.stop; else w.stop = true; changed(); });
    const add = $('#plAdd', p); if (add) add.onclick = () => { snap(); wps.splice(wps.length - 1, 0, null); rows(); };
  }
  function pins() {
    marks.clearLayers();
    wps.forEach((w, i) => { if (!w?.pt) return; const k = i === 0 ? 's' : i === wps.length - 1 ? 'd' : w.stop ? 'st' : 'v';
      const m = L.marker(w.pt, { draggable: true, icon: L.divIcon({ className: 'plpinw', html: `<i class="plpin ${k}">${k === 'v' || k === 'st' ? i : ''}</i>`, iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(marks);
      m.on('dragend', () => { snap(); const ll = m.getLatLng(); wps[i] = { pt: [+ll.lat.toFixed(6), +ll.lng.toFixed(6)], name: 'Dropped pin', ...(w.stop ? { stop: true } : {}) }; named(i); changed(); }); });
  }
  /** a tapped or dragged point gets the name of the street there (Photon reverse) */
  async function named(i) { const w = wps[i]; if (!w || !signedIn()) return; try { const j = await nav('reverse', { query: { lat: w.pt[0], lon: w.pt[1] } }); if (wps[i] === w && j.place) { w.name = j.place.name; rows(); } } catch {} }
  function sugMe() { const f = C.fix(); sug(f ? [{ name: 'My position', sub: '', lat: f[0], lon: f[1], me: true }] : null); }
  function sug(list) {
    const box = $('#plSug', p); if (!list?.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.innerHTML = list.map((s, k) => `<button data-s="${k}"><i>${s.me ? '◎' : '⌖'}</i><span><b>${esc(s.name)}</b>${s.sub ? `<small>${esc(s.sub)}</small>` : ''}</span></button>`).join(''); box.hidden = false;
    box.querySelectorAll('[data-s]').forEach(b => { b.onpointerdown = e => e.preventDefault(); b.onclick = () => { const s = list[+b.dataset.s], i = active < 0 ? wps.length - 1 : active; snap();
      wps[i] = { pt: [s.lat, s.lon], name: s.name, ...(s.me ? { me: true } : {}), ...(i > 0 && i < wps.length - 1 ? { stop: true } : {}) }; /* a place by its name in between: a stop */ sug(null); document.activeElement?.blur?.(); active = -1; changed(true); }; });
  }
  async function find(q, i) {
    if (!signedIn()) return; const f = C.fix() || wps.find(Boolean)?.pt || null;
    try { const j = await nav('search', { query: { q, ...(f ? { lat: f[0].toFixed(3), lon: f[1].toFixed(3) } : {}) } }); if (active === i) sug(i === 0 && C.fix() ? [{ name: 'My position', sub: '', lat: C.fix()[0], lon: C.fix()[1], me: true }, ...j.places] : j.places); }
    catch (e) { if (active === i) { msg(e.message); } }
  }
  const msg = t => { const m = $('#plMsg', p); m.textContent = t || ''; m.hidden = !t; };
  map.on('click', e => {
    if (active >= 0) { document.activeElement?.blur?.(); sug(null); active = -1; return; }
    const pt = [+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]; snap();
    let i = wps.findIndex(w => !w); if (i < 0) { i = viaSlot(wps.map(w => w.pt), pt); wps.splice(i, 0, null); }
    wps[i] = { pt, name: 'Dropped pin' }; named(i); changed();
  });
  $('#plBack', p).onclick = close;
  $('#plUndo', p).onclick = () => { const h = hist.pop(); if (!h) return; const o = JSON.parse(h); wps = o.wps; round = o.round; changed(); };
  $('#plRound', p).onclick = () => { snap(); round = !round; changed(); };
  $('#plMe', p).onclick = () => { const f = C.fix(); if (f) map.setView(f, Math.max(map.getZoom(), 15)); };
  $('#plProf', p).querySelectorAll('[data-p]').forEach(b => b.onclick = () => { profile = b.dataset.p; ls.set('rf_plan_profile', profile); $('#plProf', p).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); calc(); });
  function changed(fit = false) { rows(); pins(); $('#plRound', p).setAttribute('aria-pressed', String(round)); $('#plRound', p).classList.toggle('on', round); calc(fit); }
  async function calc(fit = true) {
    ctl?.abort(); const set = wps.filter(w => w?.pt), pts = set.map((w, i) => w.stop && i > 0 && i < set.length - 1 ? [...w.pt, 1] : w.pt); res = null; prof = null; err = '';
    if (pts.length < 2 && !(round && pts.length >= 2)) { draw(); return; }
    if (!signedIn()) { err = 'Sign in to plan routes.'; draw(); return; }
    ctl = new AbortController(); busy = true; draw();
    try { const j = await nav('route', { body: { wps: pts, profile, round }, signal: ctl.signal }); res = j.route; prof = buildProfile(res.pts); busy = false; draw(fit); }
    catch (e) { if (e?.name === 'AbortError') return; busy = false; err = e.message; draw(); }
  }
  function draw(fit = false) {
    line?.remove(); under?.remove(); line = under = null;
    const ok = !!res; $('#plSave', p).disabled = !ok; $('#plGo', p).disabled = !ok; msg(err);
    const speed = C.speed(profile) || defaultSpeed(profile);
    const climb = prof ? prof.up : 0, st = legsOf();
    $('#plStats', p).innerHTML = `<div><span>Distance</span><b class="num">${ok ? fmtNum((prof?.len || res.len) / 1000, 1) : busy ? '…' : '–'}<small>km</small></b></div><div><span>Climb</span><b class="num">${ok ? fmtNum(climb) : '–'}<small>m</small></b></div><div><span>Time</span>${ok ? (t => `<b class="num">${t.v}<small>${t.u}</small></b>`)(hm(etaSeconds(res.len, climb, speed))) : '<b class="num">–</b>'}</div>`;
    const pp = ok && prof ? profileSvg(prof, 340, 56) : null;
    $('#plProfile', p).innerHTML = pp ? `<svg class="rprof" viewBox="0 0 340 56" preserveAspectRatio="none"><path d="${pp.d}"/><path class="l" d="${pp.line}"/>${st.slice(0, -1).map(x => `<line class="st" x1="${pp.x(x.to).toFixed(1)}" x2="${pp.x(x.to).toFixed(1)}" y1="0" y2="56"/>`).join('')}<text x="3" y="11">${pp.hi} m</text><text x="3" y="53">${pp.lo} m</text></svg>` : '<div class="rprof empty"></div>';
    const sb = $('#plStages', p); sb.hidden = st.length < 2; sb.innerHTML = st.length < 2 ? '' : stageRows(st);
    p.classList.toggle('busy', busy);
    if (!ok) return;
    const ll = res.pts.map(q => [q[0], q[1]]);
    under = L.polyline(ll, { color: '#0b0b0b', weight: 9, opacity: .35, interactive: false }).addTo(map); line = L.polyline(ll, { color: '#ff5a1f', weight: 5.5, opacity: 1, interactive: false }).addTo(map);
    marks.eachLayer(m => m.setZIndexOffset?.(1000));
    if (fit) map.fitBounds(line.getBounds(), { paddingTopLeft: [24, $('.plhead', p).offsetHeight + 16], paddingBottomRight: [70, $('.plpanel', p).offsetHeight + 16] });
  }
  /** the stages of the route on screen: [{ from, to, len, up, down, name }] (one when there is no stop or no height) */
  function legsOf() {
    if (!res || !prof) return [];
    const names = [...wps.filter(w => w?.pt).slice(1, -1).filter(w => w.stop).map(w => w.name), round ? wps[0]?.name || 'Start' : wps[wps.length - 1]?.name || 'Destination'];
    const ends = (res.legs || []).map(l => Math.min(prof.len, l.at)), st = stages(prof, ends.slice(0, -1));
    return st.map((x, i) => ({ ...x, name: names[Math.min(i, names.length - 1)] || `Stage ${i + 1}` }));
  }
  async function save(go) {
    if (!res) return; const nm = round ? `Round trip from ${wps[0]?.name || 'start'}` : `${wps[0]?.name || 'Start'} → ${wps[wps.length - 1]?.name || 'Destination'}`;
    const r = makeRoute(edit && edit.name !== edit.autoName ? edit.name : nm, res.pts, { src: 'plan', profile, plan: { wps: wps.filter(Boolean), profile, round }, autoName: nm, ...(legsOf().length > 1 ? { legs: legsOf().map(x => ({ at: x.to, name: String(x.name).slice(0, 60) })) } : {}), ...(edit ? { id: edit.id } : {}), ...(edit?.eb ? { eb: edit.eb } : {}) });
    r.man = alignMan(r.pts, res.man); r.manSrc = 'street';
    const list = C.routes(), i = edit ? list.findIndex(x => x.id === edit.id) : -1; if (i >= 0) list[i] = r; else list.unshift(r);
    await C.save(); if (go || C.current()?.id === r.id) C.use(r); afterSave(r); if (edit) resend(r); close(); onSaved?.(r, go);
  }
  $('#plSave', p).onclick = () => save(false); $('#plGo', p).onclick = () => save(true);
  changed(true);
  if (!signedIn()) { err = 'Sign in to plan routes.'; draw(); }
  return p;
}
