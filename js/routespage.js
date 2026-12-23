// Routes (20.12., Freddy: "plan a route on the phone, Komoot for all I care, and navigate it"): one full-screen home inside
// the outdoor recorder with three ways in (Plan, Komoot link, file; Strava when connected) and one list. A tap on a route
// opens its preview (map, numbers, profile, Navigate). Routes stay on this phone (kv 'navRoutes'); "Send to watch" keeps a
// copy on the host for the Garmin watch. The planner: js/planner.js; navigating: js/navui.js on the ride screen.
import { esc, fmtNum } from './util.js';
import { parseRoute, makeRoute, profOf } from './navroute.js';
import { profileSvg, stages } from './elevation.js';
import { etaSeconds, defaultSpeed, hm } from './navguide.js';
import { nav, signedIn, ensureMan, preloadTiles, online } from './navapi.js';
import { TILES, LABELS, ATTR, NATIVE_MAX } from './maptiles.js';
import { voice } from './navui.js';

const $ = (s, r = document) => r.querySelector(s);
const SRC = { plan: 'Planned', komoot: 'Komoot', file: 'File', strava: 'Strava', ride: 'Ride' };
const srcOf = r => r.src || (r.stravaId ? 'strava' : r.from ? 'ride' : 'file');
const ORANGE = '#ff5a1f';
let C = null; // the recorder's context (js/outdoor.js)

/** a full-screen page on top of the recorder; returns the element; close() removes it */
function page(cls, html) { const p = document.createElement('div'); p.className = 'rpage ' + cls; p.innerHTML = html; document.body.append(p); document.documentElement.classList.add('rpage-open'); return p; }
function closePage(p) { p.remove(); if (!document.querySelector('.rpage')) document.documentElement.classList.remove('rpage-open'); }
export const timeOf = r => etaSeconds(r.len, r.climb, C?.speed?.(r.profile) || defaultSpeed(r.profile));

/** the routes home */
export function openRoutes(ctx) {
  C = ctx; document.querySelectorAll('.rpage').forEach(closePage);
  const p = page('rhome', '');
  const paint = () => {
    const routes = C.routes(), cur = C.current();
    p.innerHTML = `<header class="rhead"><button class="pback" id="rDone" aria-label="Back">‹</button><h1>Routes</h1></header>
      <div class="rways">
        <button class="rway main" id="rPlan"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="18" r="2.6"/><circle cx="18" cy="6" r="2.6"/><path d="M8.5 17.5c6 0 1.5-11 7-11"/></svg><b>Plan</b></button>
        <button class="rway" id="rKomoot"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg><b>Komoot</b></button>
        <label class="rway"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7zM14 3v5h5M12 11v7M9 15l3 3 3-3"/></svg><b>File</b><input type="file" id="rFile" accept=".gpx,.tcx,.fit,application/gpx+xml" hidden></label>
        <button class="rway" id="rStrava" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3l-6 12h4l2-4 2 4h4zM15 15l-2 4-2-4"/></svg><b>Strava</b></button>
      </div>
      <p class="rmsg" id="rMsg" hidden></p>
      ${routes.length ? `<div class="rlist">${routes.map(r => card(r, cur)).join('')}</div>` : `<div class="rempty">${C.shape(null, 64, 64, [])}<b>No routes yet</b></div>`}`;
    wire();
  };
  const msg = t => { const m = $('#rMsg', p); m.textContent = t || ''; m.hidden = !t; };
  const close = () => { closePage(p); C.render(); };
  const add = async (rt, dup) => { const routes = C.routes(), old = dup && routes.find(dup); if (old) Object.assign(old, { pts: rt.pts, len: rt.len, climb: rt.climb, name: rt.name, man: rt.man }); else routes.unshift(rt);
    await C.save(); C.use(old || rt); const r = old || rt; afterSave(r, paint); return r; };
  function wire() {
    $('#rDone', p).onclick = close;
    $('#rPlan', p).onclick = async () => { const { openPlanner } = await import('./planner.js'); openPlanner(C, { onSaved: (r, go) => { closePage(p); if (go) navigate(r); else { openRoutes(C); } } }); };
    $('#rKomoot', p).onclick = () => komootSheet(add, paint);
    $('#rFile', p).onchange = async e => { const f = e.target.files[0]; if (!f) return;
      try { const x = parseRoute(f.name, new Uint8Array(await f.arrayBuffer())); const rt = await add(makeRoute(x.name, x.pts, { src: 'file' })); paint(); C.flash(`Route: ${short(rt.name, 24)}`); }
      catch (err) { msg(err.message || String(err)); } };
    p.querySelectorAll('[data-r]').forEach(b => b.onclick = e => { if (e.target.closest('button')) return; preview(C.routes().find(r => r.id === b.dataset.r), paint); });
    p.querySelectorAll('[data-ren]').forEach(b => b.onclick = async () => { const r = C.routes().find(x => x.id === b.dataset.ren), n = prompt('Route name', r.name); if (!n?.trim()) return; r.name = n.trim().slice(0, 80); await C.save();
      if (onWatch?.has(r.id)) await sendW(r).catch(() => {}); paint(); });
    p.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const r = C.routes().find(x => x.id === b.dataset.del); if (!confirm(`Delete the route “${r.name}”?`)) return;
      C.setRoutes(C.routes().filter(x => x !== r)); await C.save(); if (C.current() === r) C.use(null);
      if (onWatch?.has(r.id)) { await C.watch('DELETE', '/' + encodeURIComponent(r.id)).catch(() => {}); onWatch.delete(r.id); } paint(); });
    paintW(p); C.watch('GET').then(j => { if (!j) return; onWatch = new Set(j.routes.map(x => x.id)); paintW(p); }).catch(() => {});
    p.querySelectorAll('[data-w]').forEach(b => b.onclick = async () => { const r = C.routes().find(x => x.id === b.dataset.w); if (!r || b.disabled) return; b.disabled = true; msg('');
      try { if (onWatch.has(r.id)) { await C.watch('DELETE', '/' + encodeURIComponent(r.id)); onWatch.delete(r.id); } else await sendW(r); } catch (e) { msg(e.message); }
      b.disabled = false; paintW(p); });
    import('./stravaup.js').then(async su => { const st = await su.stravaStatus(), b = $('#rStrava', p); if (!b || !st.configured || !st.connected) return; b.hidden = false; b.onclick = () => C.strava(su, add, paint); }).catch(() => {});
  }
  paint();
  return p;
}
const short = (t, n = 18) => t.length > n ? t.slice(0, n - 1).trim() + '…' : t;
function card(r, cur) {
  const s = srcOf(r);
  return `<div class="oroute ${cur?.id === r.id ? 'on' : ''}" data-r="${esc(r.id)}">${C.shape(null, 52, 52, r.pts)}<div class="oinfo"><b>${esc(r.name)}</b>
    <div class="rmeta"><span class="num">${fmtNum(r.len / 1000, 1)} km</span><span class="num">${fmtNum(r.climb)} m ↑</span><i class="rsrc s-${s}">${SRC[s]}</i>${r.offline?.ok ? '<i class="roff" title="Offline ready">✓ Offline</i>' : ''}</div>
    <button class="owsend" data-w="${esc(r.id)}" aria-pressed="false" hidden>Send to watch</button></div>
    <button class="kx" data-ren="${esc(r.id)}" title="Rename" aria-label="Rename">✎</button><button class="kx" data-del="${esc(r.id)}" title="Delete" aria-label="Delete">✕</button></div>`;
}
/** "Send to watch" (19.11.): only signed in; the host keeps a simplified copy for the Garmin watch (tools/watch-feed.mjs) */
let onWatch = null;
const paintW = p => p.querySelectorAll('[data-w]').forEach(b => { const on = !!onWatch?.has(b.dataset.w); b.hidden = !onWatch; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'On watch ✓' : 'Send to watch'; });
/** 23.12.: with the route's height profile, its stages and (when the route is ridden as an e-bike) the e-bike plan, for the
 *  watch's route ride on the trainer (tools/watch-feed.mjs validateRoute, GET /api/watch/profile) */
const sendW = async r => {
  const pf = profOf(r), body = { name: r.name, pts: r.pts };
  if (pf) { body.prof = { d: pf.d, e: pf.e }; const legs = (r.legs || []).map(l => Math.round(l.at)).filter(x => x > 0 && x < pf.len).slice(0, 12); if (legs.length) body.legs = legs;
    if (r.eb) { const { watchPlan } = await import('./ebike.js'), { bikeSetup } = await import('./ebikeui.js'); body.eb = watchPlan(pf, { ...bikeSetup(), mode: r.eb.mode ?? 'auto' }, C.rider?.() || {}); } }
  await C.watch('PUT', '/' + encodeURIComponent(r.id), body); onWatch?.add(r.id);
};
/** the stage rows under a profile: number, where it ends, length, climb */
export const stageRows = st => st.map((x, i) => `<div class="rstage"><i>${i + 1}</i><b>${esc(x.name)}</b><span class="num">${fmtNum(x.len / 1000, 1)} km</span><span class="num">${fmtNum(x.up)} m ↑</span></div>`).join('');
/** is this route on the watch? (null = not known: signed out or not asked yet) */
export const isOnWatch = id => !!onWatch?.has(id);
export const resend = r => isOnWatch(r.id) ? sendW(r).catch(() => {}) : Promise.resolve();
/** the stages of a stored route: [{ from, to, len, up, down, name }], one or none without stops / heights */
export function stagesOf(r, pf = profOf(r)) { if (!pf) return []; const l = r.legs || []; return stages(pf, l.map(x => x.at)).map((x, i) => ({ ...x, name: l[i]?.name || `Stage ${i + 1}` })); }

/** after a route is stored: street maneuvers and the offline map in the background (both only online) */
export function afterSave(r, repaint) {
  ensureMan(r, C.save).then(() => repaint?.());
  preloadTiles(r).then(o => { if (!o) return; r.offline = o.skip ? { skip: o.skip } : { ok: o.ok >= o.n * .9, n: o.n, z: o.z, at: o.at }; C.save(); repaint?.(); }).catch(() => {});
}

/** paste a Komoot tour link: the server reads the tour (public or with a share token) */
function komootSheet(add, repaint) {
  const s = C.sheet(`<div class="label">Komoot tour</div>
    <input class="ksearch" id="kUrl" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://www.komoot.com/tour/…">
    <p class="rmsg" id="kMsg" hidden></p>
    <div class="pfoot"><button class="btn ghost" id="kPaste">Paste</button><button class="btn" id="kGo">Import</button></div>`);
  const msg = t => { const m = $('#kMsg', s); m.textContent = t || ''; m.hidden = !t; };
  if (!signedIn()) msg('Sign in to import Komoot links.');
  const paste = $('#kPaste', s); if (!navigator.clipboard?.readText) paste.hidden = true;
  paste.onclick = async () => { try { $('#kUrl', s).value = (await navigator.clipboard.readText()).trim(); } catch {} };
  $('#kGo', s).onclick = async e => { const url = $('#kUrl', s).value.trim(); if (!url) return; e.target.disabled = true; msg('Reading the tour …');
    try { const j = await nav('komoot', { body: { url } }); const id = (url.match(/tour\/(\d+)/) || [])[1];
      const rt = await add(makeRoute(j.name, j.pts, { src: 'komoot', komootId: id }), x => id && x.komootId === id); s.remove(); repaint(); C.flash(`Route: ${short(rt.name, 24)}`); }
    catch (err) { msg(err.message); e.target.disabled = false; } };
}

/** the preview of one route: map, numbers, profile, Navigate */
export function preview(r, back) {
  if (!r) return;
  const s = srcOf(r), pf = profOf(r), pp = pf ? profileSvg(pf, 340, 64) : null, stg = stagesOf(r, pf), cnt = (r.man || []).filter(m => !m.quiet && m.k !== 'depart' && m.k !== 'arrive').length;
  const p = page('rprev', `<header class="rhead"><button class="pback" id="pvBack" aria-label="Back">‹</button><h1>${esc(r.name)}</h1></header>
    <div class="rmap" id="pvMap"></div>
    <div class="rstats"><div><span>Distance</span><b class="num">${fmtNum(r.len / 1000, 1)}<small>km</small></b></div><div><span>Climb</span><b class="num">${fmtNum(r.climb)}<small>m</small></b></div>
      <div><span>Time</span>${(t => `<b class="num">${t.v}<small>${t.u}</small></b>`)(hm(timeOf(r)))}</div><div><span>Turns</span><b class="num">${r.man?.length ? cnt : '–'}</b></div></div>
    ${pp ? `<svg class="rprof" viewBox="0 0 340 64" preserveAspectRatio="none"><path d="${pp.d}"/><path class="l" d="${pp.line}"/>${stg.slice(0, -1).map(x => `<line class="st" x1="${pp.x(x.to).toFixed(1)}" x2="${pp.x(x.to).toFixed(1)}" y1="0" y2="64"/>`).join('')}<text x="3" y="11">${pp.hi} m</text><text x="3" y="61">${pp.lo} m</text></svg>` : ''}
    ${stg.length > 1 ? `<div class="rstages">${stageRows(stg)}</div>` : ''}
    ${pf ? `<button class="rebike ${r.eb ? 'on' : ''}" id="pvEb"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="16" height="9" rx="2"/><path d="M21 11v3M11.5 9.5l-2 3.2h3l-2 3.3"/></svg><b>E-bike</b><span id="pvEbT">${r.eb ? '…' : ''}</span><i>›</i></button>` : ''}
    <div class="rtags"><i class="rsrc s-${s}">${SRC[s]}</i>${r.man?.length ? '<i class="rtag">Street turns</i>' : '<i class="rtag dim" title="Turns from the shape of the line. Street names come once the phone is online and signed in.">Shape turns ⓘ</i>'}${r.offline?.ok ? '<i class="roff">✓ Offline ready</i>' : r.offline?.skip ? '<i class="rtag dim">Too long for the offline map</i>' : ''}</div>
    <footer class="rfoot">${r.plan ? '<button class="btn ghost" id="pvEdit">Edit</button>' : ''}${C.current()?.id === r.id ? '<button class="btn ghost" id="pvStop">Stop route</button>' : ''}<button class="btn" id="pvGo">Navigate</button></footer>`);
  const eb = $('#pvEb', p);
  if (eb) { const again = () => { closePage(p); preview(r, back); };
    eb.onclick = async () => { const { openEbike } = await import('./ebikeui.js'); openEbike(C, r, pf, { page, closePage, onDone: async () => { await C.save(); await resend(r); again(); } }); };
    if (r.eb) import('./ebikeui.js').then(u => { const t = $('#pvEbT', p); if (t) t.textContent = u.ebLine(pf, r, C.rider?.() || {}); }).catch(() => {}); }
  setTimeout(() => drawRoute($('#pvMap', p), r), 20);
  $('#pvBack', p).onclick = () => { closePage(p); back?.(); };
  $('#pvGo', p).onclick = () => { document.querySelectorAll('.rpage').forEach(closePage); navigate(r); };
  const st = $('#pvStop', p); if (st) st.onclick = () => { C.use(null); closePage(p); back?.(); };
  const ed = $('#pvEdit', p); if (ed) ed.onclick = async () => { const { openPlanner } = await import('./planner.js'); closePage(p);
    openPlanner(C, { edit: r, onSaved: (nr, go) => { document.querySelectorAll('.rpage').forEach(closePage); if (go) navigate(nr); else openRoutes(C); } }); };
}
/** a still map of the route with start and finish */
export function drawRoute(box, r) {
  if (!window.L || !box) return null;
  const m = L.map(box, { zoomControl: false, attributionControl: true, zoomSnap: .25 });
  L.tileLayer(TILES(), { attribution: ATTR, maxZoom: 19, maxNativeZoom: NATIVE_MAX }).addTo(m); L.tileLayer(LABELS(), { maxZoom: 19, maxNativeZoom: NATIVE_MAX }).addTo(m);
  const ln = L.polyline(r.pts.map(q => [q[0], q[1]]), { color: ORANGE, weight: 5, opacity: .95 }).addTo(m);
  L.circleMarker(r.pts[0], { radius: 7, color: '#fff', weight: 3, fillColor: '#2fb36b', fillOpacity: 1 }).addTo(m);
  L.circleMarker(r.pts[r.pts.length - 1], { radius: 7, color: '#fff', weight: 3, fillColor: '#0b0b0b', fillOpacity: 1 }).addTo(m);
  m.fitBounds(ln.getBounds(), { padding: [22, 22] }); return m;
}
/** Navigate: this route on the ride screen; maneuvers and the offline map are fetched once more when still missing */
export function navigate(r) {
  voice.unlock(); // a tap: iOS lets the page speak from now on
  C.use(r); C.render(); C.flash(`Route: ${short(r.name, 24)}`);
  if (!r.man?.length || !r.offline?.ok) afterSave(r, () => C.refreshNav?.());
}
export { online };
