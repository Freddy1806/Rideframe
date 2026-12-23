// The e-bike page of a route (23.12., Freddy: "enter a model, e.g. Cube Nuroad with this battery, and it works out whether
// the battery lasts, or sets the difficulty so that it does"). Opened from a route's preview (js/routespage.js): the bike
// (kept once per phone, localStorage 'rf_ebike'), the forecast for THIS route per support mode and for Auto (js/ebike.js),
// and the mode the watch starts in (the chosen row of the forecast: one place for both). "Use" turns the e-bike on for the route (r.eb = { mode }); sent to the watch it rides
// the route on the trainer as this e-bike. Back top left, the main action bottom right; no explaining texts.
import { esc, fmtNum } from './util.js';
import { BIKES, SYSTEMS, KINDS, setupOf, forecast, defaultRiderW } from './ebike.js';
import { hm } from './navguide.js';

const $ = (s, r = document) => r.querySelector(s);
const KEY = 'rf_ebike';
/** the bike chosen on this phone (a stored choice for js/ebike.js setupOf); the first bike of the list when none */
export function bikeSetup() { try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && typeof j === 'object') return j; } catch {} return { id: BIKES[0].id }; }
const keep = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
const hmTxt = sec => { const t = hm(sec); return `${t.v} ${t.u}`; };
const km = m => fmtNum(m / 1000, 1);
/** what a mode's forecast says in a few words: "35 % left" / "empty at km 38.9" */
const outcome = m => m.emptyAt != null ? `empty at km ${km(m.emptyAt)}` : `${m.leftPct} % left`;
/** the preview's line for a route with an e-bike: "Auto · arrives with 5 %", "Turbo · empty at km 38.9", "Tour · 35 % left" */
export function ebLine(pf, r, rider = {}) {
  if (!pf || !r.eb) return '';
  const fc = forecast(pf, { ...bikeSetup(), mode: r.eb.mode ?? 'auto' }, rider), mode = r.eb.mode;
  if (mode === 'auto' || mode == null) return `Auto · arrives with ${fc.auto.leftPct} %`;
  const m = fc.modes[Math.min(fc.modes.length - 1, Math.max(0, +mode || 0))]; return `${m.name} · ${outcome(m)}`;
}

/** the page. C = the routes context, r = the route, pf = its profile; ui = { page, closePage, onDone } of the routes page */
export function openEbike(C, r, pf, ui) {
  const rider = C.rider?.() || {};
  let st = { ...bikeSetup() }, mode = r.eb ? r.eb.mode ?? 'auto' : st.mode ?? 'auto', timer = 0;
  const p = ui.page('rebk', `<header class="rhead"><button class="pback" id="ebBack" aria-label="Back">‹</button><h1>E-bike</h1><i class="ebinfo" title="An estimate, about ±15 %. It knows the route's climbs, the weights, your power and the motor. It does not know wind or cold." aria-label="An estimate, about ±15 %. No wind, no cold.">ⓘ</i></header>
    <div class="ebform" id="ebForm"></div>
    <div class="ebfc" id="ebFc"></div>
    <footer class="rfoot">${r.eb ? '<button class="btn ghost" id="ebOff">Remove e-bike</button>' : ''}<button class="btn" id="ebUse">Use</button></footer>`);
  const close = () => { clearTimeout(timer); ui.closePage(p); };
  const S = () => setupOf(st);
  function form() {
    const s = S(), custom = s.id === 'custom';
    $('#ebForm', p).innerHTML = `<label class="ebf wide"><span>Bike</span><select class="ksearch" id="ebBike">${BIKES.map(b => `<option value="${b.id}" ${b.id === s.id ? 'selected' : ''}>${esc(b.n)}</option>`).join('')}<option value="custom" ${custom ? 'selected' : ''}>Other</option></select></label>
      ${custom ? `<label class="ebf"><span>Motor</span><select class="ksearch" id="ebSys">${Object.entries(SYSTEMS).map(([k, v]) => `<option value="${k}" ${k === s.sys ? 'selected' : ''}>${esc(v.n)}</option>`).join('')}</select></label>
        <label class="ebf"><span>Type</span><select class="ksearch" id="ebKind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === s.kind ? 'selected' : ''}>${v.n}</option>`).join('')}</select></label>` : ''}
      <label class="ebf"><span>Battery</span><div class="ebin"><input class="ksearch num" id="ebWh" type="text" inputmode="numeric" autocomplete="off" value="${s.wh}"><small>Wh</small></div></label>
      <label class="ebf"><span>Bike weight</span><div class="ebin"><input class="ksearch num" id="ebKg" type="text" inputmode="decimal" autocomplete="off" value="${fmtNum(s.kg, 1)}"><small>kg</small></div></label>
      <label class="ebf"><span>Your power</span><div class="ebin"><input class="ksearch num" id="ebPw" type="text" inputmode="numeric" autocomplete="off" value="${s.riderW ?? defaultRiderW(rider.ftp)}"><small>W</small></div></label>
      ${s.canExt ? `<label class="ebf ebext"><span>Range extender</span><div class="ebin"><b class="num">+${BIKES.find(b => b.id === s.id).ext[0]} Wh</b><input id="ebExt" type="checkbox" class="toggle" ${s.ext ? 'checked' : ''}></div></label>` : '<span></span>'}`;
    const numOf = el => { const v = parseFloat(String(el.value).replace(',', '.')); return Number.isFinite(v) ? v : null; };
    $('#ebBike', p).onchange = e => { const id = e.target.value, old = S(); st = id === 'custom' ? { id: 'custom', n: 'My e-bike', kg: old.kg, wh: old.wh, sys: old.sys, kind: old.kind, riderW: st.riderW } : { id, riderW: st.riderW };
      if (mode !== 'auto' && mode >= SYSTEMS[S().sys].modes.length) mode = 'auto'; e.target.blur(); form(); calc(); };
    const sys = $('#ebSys', p); if (sys) sys.onchange = e => { st.sys = e.target.value; if (mode !== 'auto' && mode >= SYSTEMS[st.sys].modes.length) mode = 'auto'; calc(); };
    const kind = $('#ebKind', p); if (kind) kind.onchange = e => { st.kind = e.target.value; calc(); };
    const later = () => { clearTimeout(timer); timer = setTimeout(calc, 250); };
    $('#ebWh', p).oninput = e => { const v = numOf(e.target); if (v != null) { st.wh = v; later(); } };
    $('#ebKg', p).oninput = e => { const v = numOf(e.target); if (v != null) { st.kg = v; later(); } };
    $('#ebPw', p).oninput = e => { const v = numOf(e.target); if (v != null) { st.riderW = v; later(); } };
    const ext = $('#ebExt', p); if (ext) ext.onchange = e => { st.ext = e.target.checked; calc(); };
  }
  function calc() {
    const fc = forecast(pf, { ...st, mode }, rider), M = fc.M, auto = fc.auto;
    const row = (k, name, sub, out, sec, cls) => `<button class="ebrow ${cls}" data-m="${k}" aria-pressed="${String(mode) === String(k)}"><b>${name}</b><small class="num">${sub}</small><span class="num">${out}</span><em class="num">${hmTxt(sec)}</em></button>`;
    $('#ebFc', p).innerHTML = `<div class="ebhead"><span>Watch starts in</span><span class="num">${fmtNum(M.wh)} Wh · ${fmtNum(M.kg, 1)} kg</span></div>`
      + row('auto', 'Auto', auto.capped ? `${auto.factor} %` : `≈ ${auto.factor} %`, auto.emptyAt != null ? `empty at km ${km(auto.emptyAt)}` : `${auto.leftPct} % left`, auto.sec, 'auto' + (auto.emptyAt != null ? ' bad' : ''))
      + fc.modes.map((m, i) => row(i, esc(m.name), `${m.factor} %`, outcome(m), m.sec, (m.emptyAt != null ? 'bad' : m.ok ? '' : 'low') + (i === fc.best ? ' best' : ''))).join('')
      + `<div class="ebhead foot"><span>Without motor</span><span class="num">${hmTxt(fc.off.sec)}</span></div>`;
    $('#ebFc', p).querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m === 'auto' ? 'auto' : +b.dataset.m; calc(); });
  }
  $('#ebBack', p).onclick = close;
  $('#ebUse', p).onclick = async () => { const s = S(); st = { id: s.id, ...(s.id === 'custom' ? { n: s.n, sys: s.sys, kind: s.kind } : {}), kg: s.kg, wh: s.wh, ext: s.ext, ...(st.riderW != null ? { riderW: s.riderW } : {}) };
    keep(st); r.eb = { mode }; close(); await ui.onDone?.(); };
  const off = $('#ebOff', p); if (off) off.onclick = async () => { delete r.eb; close(); await ui.onDone?.(); };
  form(); calc();
  return p;
}
