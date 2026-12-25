// One ride on the desktop (owner 25.12.: the last ride at the top of Rides & Records, a tap opens "eine coole Seite" with its
// statistics): the last-ride card, the page itself and its charts. HTML strings + one mount; the numbers come from stats / numbers.
// Samples are [t s, d m, watts, km/h, rpm, bpm].
import { fmtTime, fmtNum, fmtKm, esc } from './util.js';
import { normPower, tss, best, CURVE, rodeSteps } from './stats.js';
import { POWER_ZONES, hrZones, heldHr } from './numbers.js';

const col = (r, i) => (r.samples || []).map(s => +s[i] || 0), mean = v => v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
const when = t => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** every number of a ride in one place */
export function rideStats(r, S = {}) {
  const pw = col(r, 2), hr = col(r, 5).filter(x => x > 0), cad = col(r, 4).filter(x => x > 0), kmh = col(r, 3), has = pw.some(x => x > 0);
  return { dist: r.distance || 0, dur: r.duration || 0, kmh: r.duration ? r.distance / r.duration * 3.6 : 0, topKmh: Math.max(0, ...kmh), avgW: r.avgPower || 0, maxW: r.maxPower || 0, np: has ? Math.round(normPower(pw)) : r.np || 0,
    hr: Math.round(mean(hr)), hrMax: hr.length ? heldHr(r.samples) || Math.max(...hr) : 0, cad: Math.round(mean(cad)), climb: r.gain || 0, kj: r.kj || Math.round((r.avgPower || 0) * (r.duration || 0) / 1000), load: Math.round(tss(r, S.ftp || 200)) };
}
const tile = (l, v, u = '', s = '') => `<div class="record"><div class="label">${l}</div><div class="v">${v}${u ? `<small>${u}</small>` : ''}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
const dash = (v, d = 0) => v > 0 ? fmtNum(v, d) : '–';

// ---------- charts: one per quantity on the same time axis, one cursor through all of them ----------
const W = 1200, N = 300;
function buckets(v) { const n = Math.min(N, v.length); return Array.from({ length: n }, (_, i) => mean(v.slice(Math.floor(i * v.length / n), Math.max(Math.floor(i * v.length / n) + 1, Math.floor((i + 1) * v.length / n))))); }
function strip(title, unit, v, cls, H, zero) {
  const b = buckets(v), on = b.filter(x => x > 0); if (on.length < 2) return '';
  const hi = Math.max(...on) * 1.06, lo = zero ? 0 : Math.min(...on) * .95, y = x => H - 4 - (Math.max(lo, x) - lo) / (hi - lo || 1) * (H - 10), x = i => i / (b.length - 1) * W;
  const p = b.map((k, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(k).toFixed(1)}`).join('');
  return `<div class="rpstrip"><div class="rpl"><span class="label">${title}</span><b data-u="${unit}"></b><small>max ${fmtNum(v.reduce((a, k) => Math.max(a, k), 0))} ${unit}</small></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="rpsvg ${cls}" role="img" aria-label="${title} over time"><path class="a" d="${p}L${W},${H}L0,${H}Z"/><path class="l" d="${p}" vector-effect="non-scaling-stroke"/></svg></div>`;
}
function charts(r, big) {
  const v = [['Power', 'W', col(r, 2), 'pw', big ? 170 : 90, true], ['Heart rate', 'bpm', col(r, 5), 'hr', 110], ['Speed', 'km/h', col(r, 3), 'sp', 90, true], ['Cadence', 'rpm', col(r, 4), 'cd', 80, true]].filter(([, , x], i) => (big || !i) && x.some(k => k > 0));
  const h = v.map(a => strip(...a)).join(''); if (!h) return '';
  return `<div class="rpcharts${big ? '' : ' mini'}">${h}${big ? `<i class="rpcur" hidden></i><div class="rpt"><span>0:00</span><span class="now"></span><span>${fmtTime(r.duration)}</span></div>` : ''}</div>`;
}
function zoneBars(title, z) {
  const sum = z.reduce((a, x) => a + x.t, 0); if (!sum) return '';
  return `<div class="dcard"><div class="dhead"><h3>${title}</h3></div><div class="rpz">${z.map(x => `<span>${x.z}</span><span class="n">${x.name}</span><i><b style="width:${(x.t / sum * 100).toFixed(1)}%;background:${x.col}"></b></i><span class="t">${x.t ? fmtTime(x.t) : '–'}</span>`).join('')}</div></div>`;
}
/** seconds per zone (1 sample = 1 s) */
export function zoneTimes(r, S = {}) {
  const pz = POWER_ZONES.map(([, z, c, name]) => ({ z, name, col: c, t: 0 })), hz = (hrZones(S.hrMax) || []).map(z => ({ z: z.z, name: z.name, col: z.col, lo: z.lo, t: 0 }));
  if (S.ftp > 0) for (const w of col(r, 2)) if (w > 0) { const k = POWER_ZONES.findIndex(z => w / S.ftp * 100 < z[0]); pz[k < 0 ? pz.length - 1 : k].t++; }
  if (hz.length) for (const h of col(r, 5)) if (h >= hz[0].lo) { let i = hz.length - 1; while (i > 0 && h < hz[i].lo) i--; hz[i].t++; }
  return { power: pz, hr: hz };
}

/** the top of Rides & Records: the last ride big, the two before it as rows; everything opens the ride */
export function lastRideHTML(rides, ctx) {
  const r = rides[0], s = rideStats(r, ctx.settings), row = x => `<button class="rprow" data-ride="${x.id}"><span>${when(x.date)}</span><b>${esc(ctx.name(x))}</b><span>${fmtKm(x.distance)} km</span><span>${fmtTime(x.duration)}</span><span>${x.avgPower > 0 ? x.avgPower + ' W' : '–'}</span><i>›</i></button>`;
  return `<div class="rplast"><button class="rpcard" data-ride="${r.id}"><div class="rphead"><div><div class="label">${when(r.date)}</div><h3>${esc(ctx.name(r))}</h3></div><i>›</i></div>
      <div class="rpnums"><div><b>${fmtKm(s.dist)}</b><small>km</small></div><div><b>${fmtTime(s.dur)}</b><small>time</small></div><div><b>${fmtNum(s.kmh, 1)}</b><small>km/h</small></div><div><b>${dash(s.avgW)}</b><small>avg W</small></div><div><b>${dash(s.hr)}</b><small>avg bpm</small></div></div>${charts(r, false)}</button>
    ${rides.length > 1 ? `<div class="rprows">${rides.slice(1, 4).map(row).join('')}</div>` : ''}</div>`;
}

export function ridePageHTML(r, ctx) {
  const S = ctx.settings || {}, s = rideStats(r, S), z = zoneTimes(r, S), pw = col(r, 2), cv = CURVE.map(([sec, l]) => [l, Math.round(best(pw, sec))]).filter(x => x[1] > 0);
  const id = `data-id="${r.id}"`;
  return `<section class="view rpage1"><button class="btn ghost small" id="rpBack">‹ Back</button>
    <div class="view-head"><div><div class="label">${when(r.date)}${ctx.best(r) ? ' · best time' : ''}</div><h1 class="display">${esc(ctx.name(r))}</h1></div></div>
    <div class="records">${tile('Distance', fmtKm(s.dist), 'km', s.climb ? `${fmtNum(s.climb)} m climb` : '')}${tile('Time', fmtTime(s.dur))}${tile('Avg speed', fmtNum(s.kmh, 1), 'km/h', s.topKmh ? `max ${fmtNum(s.topKmh, 1)} km/h` : '')}${tile('Avg power', dash(s.avgW), 'W', s.maxW ? `max ${s.maxW} W${s.np ? ` · NP ${s.np} W` : ''}` : '')}
      ${tile('Heart rate', dash(s.hr), 'bpm', s.hrMax ? `max ${s.hrMax} bpm` : '')}${tile('Cadence', dash(s.cad), 'rpm')}${tile('Work', dash(s.kj), 'kJ', s.kj ? `about ${fmtNum(s.kj * 1.1)} kcal` : '')}${tile('Load', dash(s.load), '', S.ftp && s.np ? `${Math.round(s.np / S.ftp * 100)} % of FTP` : '')}</div>
    ${charts(r, true)}
    <div class="dash"><div class="dgrid">${S.ftp ? zoneBars('Power zones', z.power) : ''}${zoneBars('Heart rate zones', z.hr)}</div>
      ${cv.length ? `<div class="dcard"><div class="dhead"><h3>Best efforts</h3></div><div class="rpbest">${cv.map(([l, w]) => `<div><small>${l}</small><b>${w}</b><small>W${S.riderKg ? ` · ${fmtNum(w / S.riderKg, 1)} W/kg` : ''}</small></div>`).join('')}</div></div>` : ''}</div>
    <div id="rpIvs"></div><div id="rpHrp"></div>
    ${r.manLaps?.length ? `<h2 class="section">Laps</h2><table class="table rplaps"><tr><th class="label">Lap</th><th class="label">Time</th><th class="label">Distance</th><th class="label">Avg W</th></tr>${r.manLaps.map((l, i) => `<tr><td>${i + 1}</td><td>${fmtTime(l.t)}</td><td>${fmtKm(l.d)} km</td><td>${l.w} W</td></tr>`).join('')}</table>` : ''}
    <div class="rpacts"><button class="btn danger rdel" ${id}>Delete</button><span></span><button class="btn ghost rimg" ${id}>Image</button><button class="btn ghost share" ${id}>Share</button>${r.strava ? `<a class="btn" href="${esc(r.strava)}" target="_blank" rel="noopener">On Strava ✓</a>` : `<button class="btn strava" ${id}>Upload to Strava</button>`}</div></section>`;
}

/** every [data-ride] opens its ride (tap, Enter) */
export function wireRideLinks(root, open) { root.querySelectorAll('[data-ride]').forEach(e => { e.onclick = () => open(e.dataset.ride); if (e.tagName === 'TR') e.onkeydown = k => { if (k.key === 'Enter') open(e.dataset.ride); }; }); }

export function mountRidePage(root, r, rides, S = {}) {
  if (r.ivs?.length && rodeSteps(r)) import('./ivview.js').then(m => { const e = root.querySelector('#rpIvs'); if (e) e.innerHTML = m.ivSummaryHTML(r, m.ivCompare(r, rides, S.riderKg)); }).catch(() => {});
  if (r.workoutId && rodeSteps(r)) import('./hrpview.js').then(m => m.mountHrpRide(root.querySelector('#rpHrp'), r, rides)).catch(() => {});
  const c = root.querySelector('.rpcharts'), cur = c?.querySelector('.rpcur'), svg = c?.querySelector('svg'); if (!cur || !svg) return;
  const data = { W: 2, bpm: 5, 'km/h': 3, rpm: 4 }, ss = r.samples;
  const move = e => { const b = svg.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)), i = Math.round(f * (ss.length - 1)), a = ss.slice(Math.max(0, i - 2), i + 3);
    cur.hidden = false; cur.style.left = `${b.left - c.getBoundingClientRect().left + f * b.width}px`; c.querySelector('.now').textContent = fmtTime(ss[i][0]);
    c.querySelectorAll('.rpl b').forEach(k => { const u = k.dataset.u; k.textContent = `${fmtNum(mean(a.map(s => +s[data[u]] || 0)), u === 'km/h' ? 1 : 0)} ${u}`; }); };
  c.onpointermove = move; c.onpointerdown = move; c.onpointerleave = () => { cur.hidden = true; c.querySelector('.now').textContent = ''; c.querySelectorAll('.rpl b').forEach(k => { k.textContent = ''; }); };
}
