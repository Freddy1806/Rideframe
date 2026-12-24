// "My numbers" (24.12.): the one sheet for FTP, max heart rate, resting heart rate, weight, the zones that come out of them and the fitness
// tests. Opened from the Profile and from the Indoor settings (as a sheet inside the page, so the trainer stays connected).
import { db } from './db.js';
import { powerZones, hrZones, peakHr, testHistory, hrFromAge, RANGE, TESTS } from './numbers.js';

const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const numOf = (v, k) => { const x = parseFloat(String(v).replace(',', '.')); return x >= RANGE[k][0] && x <= RANGE[k][1] ? x : null; };

/** opens the sheet. rides: already loaded activities, else read here; riding: hides the test start; onSaved(settings) after Save */
export async function openNumbers({ rides = null, riding = false, onSaved = null } = {}) {
  document.getElementById('fDataSheet')?.remove();
  const s = document.createElement('div'); s.className = 'psheet'; s.id = 'fDataSheet'; const $ = q => s.querySelector(q);
  const S = (await db.kvGet('settings').catch(() => null)) || {}, W = await import('./workouts.js');
  const min = id => Math.round(W.workoutDuration(W.workoutById(id)) / 60), src = { test: 'Fitness test', easy: 'Easy test', entered: 'Entered', rides: 'From my rides' }[S.ftpSrc];
  const f = (id, l, v, u, sub = '', ph = '') => `<label class="prow nrow"><span>${l}<small id="${id}S">${sub}</small></span><input id="${id}" type="text" inputmode="decimal" autocomplete="off" value="${v ?? ''}" placeholder="${ph}"><span>${u}</span></label>`;
  const test = (id, n) => `<a class="ntest" href="pure.html?workout=${id}"><b>${n}</b><small>≈ ${TESTS[id].min || min(id)} min</small></a>`;
  s.innerHTML = `<div class="psheetin nums" role="dialog" aria-modal="true" aria-labelledby="numT"><div class="label" id="numT">My numbers</div>
    ${f('dFtp', 'FTP', S.ftp, 'W', src && S.ftpSrcAt ? `${src} · ${day(S.ftpSrcAt)}` : '')}
    <label class="prow">FTP follows my rides<input type="checkbox" class="toggle" id="dAuto"${S.ftpAuto !== false ? ' checked' : ''}></label>
    ${f('dMax', 'Max heart rate', S.hrMax, 'bpm')}
    <div class="nhint" id="dSug" hidden><span></span><button type="button" class="btn ghost ksmall" id="dUse">Use</button></div>
    ${f('dBorn', 'Year of birth', S.birthYear, '')}
    ${f('dRest', 'Resting heart rate', S.hrRest, 'bpm', '', '60')}
    ${f('dKg', 'Weight', S.riderKg, 'kg', S.riderKgAt && !(+S.numAt?.kg > S.riderKgAt + 864e5) ? `Scale · ${day(S.riderKgAt)}` : '')}
    <div class="nzones"><div><h3 class="ksec">Power zones</h3><div id="dPz"></div></div><div><h3 class="ksec">Heart rate zones</h3><div id="dHz"></div></div></div>
    <h3 class="ksec">Fitness test</h3>${riding ? '' : `<div class="ntests">${test('easy', 'Easy test')}${test('ramp', 'Ramp test')}${test('ftp20', '20-min test')}</div>`}<div id="dHist"></div>
    <div class="pfoot"><button type="button" class="btn ghost" id="dX">Cancel</button><button type="button" class="btn" id="dOk">Save</button></div></div>`;
  document.body.append(s);
  let peak = null;
  const zones = (z, u) => z.length ? z.map(x => `<div class="nz"><i style="background:${x.col}"></i><b>${x.z}</b><span>${x.hi == null ? `${x.lo}+` : `${x.lo}–${x.hi}`}</span></div>`).join('') + `<small class="nzu">${u}</small>` : '<div class="nz nzno">–</div>';
  const draw = () => {
    const max = numOf($('#dMax').value, 'hrMax'), age = hrFromAge(numOf($('#dBorn').value, 'birthYear')), auto = Math.max(peak?.v || 0, age); $('#dPz').innerHTML = zones(powerZones(numOf($('#dFtp').value, 'ftp')), 'W'); $('#dHz').innerHTML = zones(hrZones(max || auto), 'bpm');
    $('#dMaxS').textContent = max || !auto ? '' : peak?.v >= age ? `Measured ${peak.v} · ${day(peak.date)}` : 'Estimated from your age'; $('#dMax').placeholder = auto || '–';
    $('#dSug').hidden = !(peak && max && peak.v > max); if (peak) $('#dSug span').textContent = `You held ${peak.v} bpm on ${day(peak.date)}`;
  };
  s.querySelectorAll('input[type=text]').forEach(i => { i.oninput = () => { i.classList.remove('bad'); draw(); }; }); draw();
  $('#dUse').onclick = () => { $('#dMax').value = peak.v; draw(); };
  const close = () => s.remove(); $('#dX').onclick = close; s.onclick = e => { if (e.target === s) close(); };
  $('#dOk').onclick = async () => {
    const patch = {}, old = { dFtp: 'ftp', dMax: 'hrMax', dRest: 'hrRest', dBorn: 'birthYear', dKg: 'riderKg' }; let bad = null;
    for (const [id, k] of Object.entries(old)) { const i = $('#' + id), v = numOf(i.value, k), empty = !i.value.trim();
      if (!empty && v == null) { i.classList.add('bad'); $(`#${id}S`).textContent = `${RANGE[k][0]} to ${RANGE[k][1]}`; bad ||= i; continue; }
      if (v == null) { if (S[k] != null && k !== 'riderKg') patch[k] = null; } else if (v !== +S[k]) patch[k] = k === 'riderKg' ? Math.round(v * 10) / 10 : Math.round(v); }
    if (bad) return bad.focus();
    if ('ftp' in patch) { patch.ftpSrc = patch.ftp ? 'entered' : null; patch.ftpSrcAt = patch.ftp ? Date.now() : null; }
    if ($('#dAuto').checked !== (S.ftpAuto !== false)) patch.ftpAuto = $('#dAuto').checked;
    const st = await (await import('./account.js')).saveNumbers(patch); if ('birthYear' in patch) import('./account.js').then(a => a.account() && fetch('/api/body/prefs', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-RF-Token': a.account().token || '' }, body: JSON.stringify({ birthYear: patch.birthYear ?? '' }) })).catch(() => {}); // the Body page works with the same year
    close(); onSaved?.(st);
  };
  const list = rides || await db.all('rides').catch(() => []); if (!s.isConnected) return s;
  if (!S.birthYear && !$('#dBorn').value) import('./bodycard.js').then(b => b.loadBody(Math.floor(Date.now()))).then(b => { if (b?.prefs?.birthYear && s.isConnected && !$('#dBorn').value) { $('#dBorn').value = b.prefs.birthYear; draw(); } }).catch(() => {}); // already entered on the Body page
  peak = peakHr(list); const h = testHistory(list).slice(0, 5); draw();
  $('#dHist').innerHTML = h.map(t => `<div class="prow2"><span>${t.name}</span><b>${t.est ? '≈ ' : ''}${t.w} W</b><small>${day(t.date)}${t.applied ? '' : ' · not applied'}</small></div>`).join('');
  return s;
}
