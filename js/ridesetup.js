// Workout, mode and shifting chosen inside the ride (Freddy 17.11. 22:14): right after the start or any time later from the
// pause menu ("Workout & mode"), the HUD chip "Workout" or the key O. Mode: ERG (the trainer holds the workout's watts),
// with gradient (the trainer follows the road) or just ride (no gradient); shifting: virtual or on the bike; the workout:
// any built-in or personal one, or none. Every change applies at once and the ride keeps recording: a new workout starts
// from its first step (js/ride.js _wClock), the interval bar comes and goes, the trainer switches between ERG and grade.
// It lives in the pause overlay, so the ride's own controller menu (D-pad, A, B) and the keyboard (Tab, Enter) reach every
// button; no browser dialogs. Power source (Freddy 18.11. 11:34): trainer control, or a power meter only (pedals / crank,
// Cycling Power Service) as pure data source while another app runs the trainer: never both, no ERG, no gradient then. The pure part (choices, which mode is on) is tested in Node (tools/ridesetup-test.mjs).
import { esc } from './util.js';
import { trainerName } from './trainernames.js';
import { heartNow } from './trainer.js';
import { TESTS } from './numbers.js';
import { allWorkouts, workoutDuration, workoutSVG, setFtp, fmtAdj, rideCat } from './workouts.js';

if (typeof document !== 'undefined' && !document.querySelector('link[data-rs]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/ridesetup.css'; l.dataset.rs = '1'; document.head.append(l); }

export const MODES = [
  ['erg', 'ERG', 'Trainer holds the watts'],
  ['sim', 'With gradient', 'Trainer follows the road'],
  // 'flat' ("Just ride", no gradient) is no longer offered (owner 27.11.: ERG or the road is enough); setMode still knows it
];
export const SOURCES = [
  ['trainer', 'Trainer control', 'Sets ERG and gradient'],
  ['pm', 'Power meter only', 'Another app runs the trainer'],
];
/** what the power source choice means: behind the (i) of the power source */
export const SOURCE_NOTE = {
  trainer: 'Trainer control: RIDEFRAME sets ERG and gradient. A separate power meter is not used.',
  pm: 'Power meter only: RIDEFRAME reads the watts and never controls the trainer, so another app can. No ERG, no gradient: workouts show targets only.',
};
export const SHIFTS = [['virtual', 'Virtual', 'Virtual gears'], ['real', 'On the bike', 'Your real gears']];

/** which mode runs: ERG only with a workout (without one the ERG setting has nothing to hold) */
export const sourceOf = r => r.state?.trainer?.pmOnly ? 'pm' : 'trainer';
export const modeOf = r => sourceOf(r) === 'pm' ? 'pm' : (r.workout && r.erg) || (!r.workout && r.berg && r._holdW) ? 'erg' : r.flatRide ? 'flat' : 'sim';
export const shiftOf = r => r.virtual ? 'virtual' : 'real';
/** the workout list: your own first (personal ★, then the Training-tab ones), then the standard ones; minutes rounded */
export function workoutChoices(list = allWorkouts()) {
  const rank = w => w.personal ? 0 : w.mine ? 1 : w.coach ? 2 : 3; // the coach's ones before the standard list (owner 27.11.: the 30 / 15 was out of sight at the very end)
  return list.map((w, i) => ({ w, i, r: rank(w) })).sort((a, b) => a.r - b.r || a.i - b.i)
    .map(({ w }) => ({ id: w.id, name: w.name, min: Math.round(workoutDuration(w) / 60), own: !!(w.personal || w.mine), coach: !!w.coach, w }));
}
/** what a tap changes, without touching the ride: { erg, flat } for a mode; null when it is not possible (ERG, no workout) */
export function modeChange(m, hasWorkout, pm = false) {
  if (pm) return null; // power meter only: the trainer is not ours to set
  if (m === 'erg') return hasWorkout ? { erg: true, flat: false } : null;
  return { erg: false, flat: m === 'flat' };
}

/* ---------------- applied to a running ride (js/ride.js RideSession) ---------------- */
export function setMode(r, m) {
  if (m === 'erg' && !r.workout && sourceOf(r) !== 'pm' && r.holdWatts) return r.holdWatts(); // no workout: hold watts, set with the pad (L / R, D-pad ↑ ↓)
  const c = modeChange(m, !!r.workout, sourceOf(r) === 'pm'); if (!c) return false;
  if (!r.workout && r.berg && r._holdW && r._setShift) r._setShift(r.state.settings.shiftMode === 'virtual' ? 'virtual' : 'real'); // leaving hold watts
  const t = r.state.trainer, wasErg = r.workout && r.erg;
  r.erg = c.erg; r.flatRide = c.flat;
  if (r.workout) r.state.settings.erg = r.erg; // the route page's ERG switch is the same setting
  if (wasErg && !r.erg) { t.setPower(null); r._ergSpan(false); }
  if (r.erg) r._workout(0); // the target goes to the trainer now, not with the next frame
  else if (t.connected && !r.berg) t.setGrade(r._trainerGrade(), true);
  const nm = r.q('#hWName'); if (nm && r.workout) nm.textContent = r.workout.name + (r.erg ? ' · ERG' : '');
  r._flash({ erg: 'ERG · the trainer holds the watts', sim: 'With gradient · the trainer follows the road', flat: 'Just ride · no gradient' }[m]);
  return true;
}
export function setShift(r, s) {
  if (shiftOf(r) === s && !r.berg) return;
  if (s === 'virtual' && sourceOf(r) === 'pm') return; // virtual gears work through the trainer's resistance
  r._setShift(s === 'virtual' ? (r.state.settings.autoShift ? 'auto' : 'virtual') : 'real');
}
/** trainer control or power meter only, never both: the device of the other one is disconnected, ERG and the trainer's
 *  shifting modes (virtual, climb watts) end; a running workout goes on with its targets shown only */
export function setSource(r, s) {
  const t = r.state.trainer; if (sourceOf(r) === s) return false;
  if (s === 'pm') {
    if (r.virtual || r.berg) r._setShift('real');
    if (r.workout && r.erg) { t.setPower(null); r._ergSpan(false); }
    r.erg = false;
  }
  const dropped = t.setPmOnly(s === 'pm'); r.state.settings.powerSource = s;
  if (s === 'trainer' && r.workout) { r.erg = r.state.settings.erg !== false; if (r.erg) r._workout(0); }
  const nm = r.q('#hWName'); if (nm && r.workout) nm.textContent = r.workout.name + (r.erg ? ' · ERG' : '');
  r._flash((s === 'pm' ? 'Power meter only · the trainer is free' : 'Trainer control · ERG and gradient') + (dropped ? ' · connect the ' + (s === 'pm' ? 'power meter' : 'trainer') : ''), 3000);
  return true;
}

/** a fitness test and no live heart rate: it must not start (owner 30.12.) */
export const testNoHeart = (r, w = r.workout) => !!TESTS[w?.id] && !r.autopilot && !heartNow(r.state.trainer, r.state.hr);
/** a new workout (or none) mid-ride: from its first step, offsets back to 0, the interval bar built or removed */
export function setWorkout(r, w, again = false) {
  const t = r.state.trainer, old = r.workout;
  if (old && w && old.id === w.id && !r.wDone && !again) return; // again: the same workout adjusted (openAdjust) starts over
  if (w && testNoHeart(r, w)) return r._flash('No test without your heart rate: connect the strap', 5000);
  if (old) r._wName = old.name + (r.wDone ? '' : ' (ended early)');
  const wasErg = old && r.erg && !r.wDone;
  if (old && !w && !r.wDone && r._wClock) r._wEnd = r._wClock(); // stopped early: its intervals end here (js/ride.js _wDefReal)
  r.workout = w || null; r.wNow = null; r.wDone = false; r._wi = undefined; r._wT = 0; r._wbh = 0;
  if (w) { r._wEnd = null; r._wDef = w; r._wId = w.id; r._wT0 = r.elapsed; r._wRun = { i: 0, t0: 0, d0: 0, k0: 0, durs: [], holdT: null, same: true }; /* js/workouts.js runInit */ r._wLog = { s: [], last: null, end: null }; /* js/workoutlaps.js newLog */ r.wAdj = 0; r.wAdjE = 0; r._adjAcc = 0; r._adjT = 0; r._stepAdj = []; r._wName = ''; }
  if (sourceOf(r) === 'pm') r.erg = false; // targets shown only
  if (wasErg && !(w && r.erg)) { t.setPower(null); r._ergSpan(false); }
  r.q('#hWork')?.remove(); r.el.classList.toggle('wk', !!w); r.q('.metric.power')?.classList.remove('z-lo', 'z-ok', 'z-hi');
  if (w) { r.q('.hud-top')?.insertAdjacentHTML('afterend', r._workoutBarHTML()); r._wireWorkoutStop(); r._workout(0); r._workoutHUD(r.power); }
  else if (t.connected && !r.berg) t.setGrade(r._trainerGrade(), true);
  r._flash(w ? `${w.name} · starts now from step 1` : 'No workout · ride freely');
}

const press = (on, extra = '') => `aria-pressed="${on}"${on ? ' class="rsopt on"' : ' class="rsopt"'}${extra}`;

/* ---------------- the pause sheets' shared parts (js/ridemenus.js uses them too; owner 27.11.: one look for every sheet) ---------------- */
/** the one line about the devices (pause menu hint, Workout & mode): long = "Trainer: KICKR ✓ · Heart rate: not connected" */
export function devLine(t = {}, h = {}, long = false) {
  const tr = t.connected ? `${trainerName(t.device?.name, t.pmOnly ? 'Power meter' : 'Trainer')} ✓` : t.rejoining ? 'reconnecting …' : 'not connected';
  const hr = h?.connected ? `${h.device?.name || 'Heart rate'} ✓` : h?.rejoining ? 'reconnecting …' : 'not connected';
  if (long) return `${t.pmOnly ? 'Power meter' : 'Trainer'}: ${tr} · Heart rate: ${hr}`;
  return `${t.connected ? tr : (t.pmOnly ? 'power meter ' : 'trainer ') + tr} · ${h?.connected ? hr : 'heart rate ' + hr}`;
}
/** the laps a ride can still be set to: never below the lap it is on */
export const LAPS = [1, 2, 3, 4, 5, 10];
export const lapChoices = lap => LAPS.filter(n => n >= (lap || 1));
/** every window of the ride has the same frame (owner 27.11. evening: "Ride on belongs bottom right and Back top left, as
 *  everybody knows it", the title once, no pad hints: the button layout has one home, Settings → Controller):
 *  head = "‹ Back" top left, then the title; foot = secondary / destructive actions left, the primary action right.
 *  Head and foot are .padmenu too, so the pad walks head → body → foot from top to bottom. B / Esc = Back. */
export const sheetHead = (title, extra = '', back = true) => `<div class="padmenu rmhead">${back ? '<button type="button" class="btn ghost rmback" id="mBack">‹ Back</button>' : ''}<h2 class="display">${title}</h2>${extra}</div>`;
export const GO = '<button type="button" class="btn rsgo" id="oBack">Ride on ▸</button>';
export const sheetFoot = (left = '', primary = GO) => `<div class="padmenu rmfoot"><div class="rmfl">${left}</div>${primary}</div>`;
/** a sentence one may want but not always read: behind a small (i) that shows it (and as the hover title) */
export const info = (id, text) => `<button type="button" class="rsinfo" aria-expanded="false" aria-controls="${id}" aria-label="More about this" title="${esc(text.replace(/<[^>]+>/g, ''))}">i</button>`;
export const infoText = (id, text) => `<div class="rsnote rsinfotext" id="${id}" hidden>${text}</div>`;
/** puts a sheet into the pause overlay's box; null when the overlay is gone */
export function sheetBox(r, name, cls = '') {
  const box = r.q('#pauseOverlay .box'); if (!box) return null;
  box.className = 'box rsbox' + (cls ? ' ' + cls : ''); r._menu = name; return box;
}
export function wireTop(r, box) {
  box.querySelector('#oBack')?.addEventListener('click', () => r._resume());
  box.querySelector('#mBack')?.addEventListener('click', () => r._menuBack());
  wireInfo(box);
}
export function wireInfo(box) {
  box.querySelectorAll('.rsinfo').forEach(b => b.onclick = e => { e.preventDefault(); e.stopPropagation();
    const t = box.querySelector('#' + b.getAttribute('aria-controls')), on = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(on)); if (t) t.hidden = !on; });
}
export const padIndex = (box, el) => Math.max(0, [...box.querySelectorAll('.padmenu button')].indexOf(el));
/** where the pad stands when a sheet opens: on its primary action (bottom right) */
export const goIndex = (box, sel = '#oBack') => padIndex(box, box.querySelector(sel));

/** Workout & mode in the pause overlay; focus = index of the button to stand on (the pad's menu index).
 *  No connect buttons here any more (owner 27.11.: one home for devices): one status line with a button to Devices. */
export function openSetup(r, focus) {
  const box = sheetBox(r, 'setup'); if (!box) return;
  const mode = modeOf(r), shift = shiftOf(r), src = sourceOf(r), pm = src === 'pm', t = r.state.trainer, cur = r.workout?.id || '', ftp = r.ftp || 200; setFtp(ftp);
  const list = workoutChoices(), tune = r.workout && !r.wDone && r.wNow?.step && !r.wNow.step.free, laps = !r.group && !r.ow && !r.autopilot && r.track;
  r._repaint = () => openSetup(r, padIndex(box, document.activeElement));
  box.innerHTML = `${sheetHead('Workout &amp; mode')}
    <div class="padmenu rs">
      <div class="rsdevline"><span id="rsDevS">${esc(devLine(t, r.state.hr, true))}</span><button type="button" class="btn ghost small" id="rsDev">Devices</button></div>
      <div class="rsg" role="group" aria-label="Workout"><div class="rsl">Workout${r.workout ? ` <span class="rscur">${esc(r.workout.name)}${r.wDone ? ' · done' : ''}</span>` : ''}</div>
        <div class="rsw"><button type="button" data-w="" ${press(!cur)}><b>No workout</b></button>${list.map(x => `<button type="button" data-w="${esc(x.id)}" ${press(cur === x.id)}>
          <b>${x.own ? '★ ' : ''}${esc(x.name)}</b><small>${x.min} min${x.coach ? ' · Coach' : ''}</small><span class="rsmini">${workoutSVG(x.w, null, 18)}</span></button>`).join('')}</div></div>
      ${tune ? `<div class="rsg" role="group" aria-label="Target"><div class="rsl">Target <span class="rscur" id="rsAdj">${r.wNow.hard ? 'intervals' : 'easy parts'} ${fmtAdj(r.wNow.hard ? r.wAdj : r.wAdjE)}</span>${info('rsAdjI', 'Hard intervals and easy parts keep their own offset.')}</div>
        ${infoText('rsAdjI', 'Hard intervals and easy parts keep their own offset.')}
        <div class="rsrow rsrow2"><button type="button" class="rsopt" id="oAdjDn"><b>−5 W</b></button><button type="button" class="rsopt" id="oAdjUp"><b>+5 W</b></button></div></div>` : ''}
      <div class="rsg" role="group" aria-label="Mode"><div class="rsl">Mode${pm ? ' <span class="rscur">off with a power meter only</span>' : ''}</div><div class="rsrow">${MODES.map(([id, n, h]) => { const hold = id === 'erg' && !r.workout;
        return `<button type="button" data-mode="${id}" ${press(mode === id, pm ? ' disabled' : '')} title="${esc(h)}"><b>${n}</b>${pm ? '' : `<small>${hold ? (mode === 'erg' ? `Holds ${r._holdW} W` : 'Holds your watts') : h}</small>`}</button>`; }).join('')}</div></div>
      ${mode === 'erg' ? '<div class="rsg rsoff"><div class="rsl">Shifting <span class="rscur">not needed in ERG</span></div></div>' : `<div class="rsg" role="group" aria-label="Shifting"><div class="rsl">Shifting</div><div class="rsrow">${SHIFTS.map(([id, n, h]) => { const off = pm && id === 'virtual';
        return `<button type="button" data-shift="${id}" ${press(shift === id && !r.berg, off ? ' disabled' : '')} title="${esc(h)}"><b>${n}</b>${off ? '<small>Needs trainer control</small>' : ''}</button>`; }).join('')}</div></div>`}
      ${laps ? `<div class="rsg" role="group" aria-label="Laps"><div class="rsl">Laps${r.laps > 1 ? ` <span class="rscur">lap ${r.lap} of ${r.laps}</span>` : ''}</div><div class="rsrow rslaps">${lapChoices(r.lap).map(n => `<button type="button" data-laps="${n}" ${press(r.laps === n)}><b>${n === 1 ? '1 lap' : n + ' laps'}</b></button>`).join('')}</div></div>` : ''}
      <div class="rsg" role="group" aria-label="Power source"><div class="rsl">Power source${info('rsNote', SOURCE_NOTE[src])}</div>${infoText('rsNote', esc(SOURCE_NOTE[src]))}<div class="rsrow">${SOURCES.map(([id, n, h]) => `<button type="button" data-src="${id}" ${press(src === id)} title="${esc(h)}"><b>${n}</b><small>${h}</small></button>`).join('')}</div></div>
    </div>
    ${sheetFoot()}`;
  const again = el => openSetup(r, padIndex(box, el));
  wireTop(r, box);
  box.querySelector('#rsDev').onclick = e => { const i = padIndex(box, e.currentTarget); (r._backs ||= []).push(() => openSetup(r, i)); r._devices(); };
  box.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { if (setMode(r, b.dataset.mode)) again(b); });
  const save = () => import('./app.js').then(m => m.saveSettings()).catch(() => {});
  box.querySelectorAll('[data-src]').forEach(b => b.onclick = () => { if (setSource(r, b.dataset.src)) save(); again(b); });
  box.querySelectorAll('[data-shift]').forEach(b => b.onclick = () => { setShift(r, b.dataset.shift); again(b); });
  box.querySelectorAll('[data-laps]').forEach(b => b.onclick = () => { r._setLaps(+b.dataset.laps); again(b); });
  for (const [id, d] of [['oAdjDn', -5], ['oAdjUp', 5]]) { const b = box.querySelector('#' + id); if (b) b.onclick = () => { r._wTune(d); again(b); }; }
  box.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { const w = list.find(x => x.id === b.dataset.w)?.w || null; if (!w) { setWorkout(r, null); return again(b); }
    const i = padIndex(box, b); (r._backs ||= []).push(() => openSetup(r, i)); if (testNoHeart(r, w)) { r._devices(); return r._flash('No test without your heart rate: connect the strap', 5000); } openAdjust(r, w); });
  r._padFocus(focus ?? goIndex(box));
}

/* ---------------- adjust the chosen workout before it starts (owner 19.11.: "die einzelnen Zonen … Wattwerte und Zeit
   eintragen", and no second warm-up after 20 minutes of riding). Equal steps are one row (5 × Interval, 4 × Rest), each
   with its minutes and watts and a way to leave it out; nothing is saved to the account, the ride gets the adjusted copy. */
const kindKey = s => [s.dur, s.pct, s.pct2 ?? '', String(s.label || '').replace(/\s*\d+\s*\/\s*\d+\s*$/, ''), s.free ? 1 : 0].join('|');
/** rows of equal steps in riding order: [{ name, n, idx: [step indexes], dur, pct, pct2, free, skip }] */
export function stepGroups(steps) {
  const rows = [], by = new Map();
  steps.forEach((s, i) => { const k = kindKey(s); let g = by.get(k);
    if (!g) { g = { name: String(s.label || '').replace(/\s*\d+\s*\/\s*\d+\s*$/, '') || (s.pct >= 76 ? 'Interval' : 'Easy'), n: 0, idx: [], dur: s.dur, pct: s.pct, pct2: s.pct2 ?? null, free: !!s.free, skip: false }; by.set(k, g); rows.push(g); }
    g.n++; g.idx.push(i); });
  return rows;
}
/** everything before the main part (the row with the most riding time that is not a ramp): warm-up ramp, openers, spins */
export function warmupRows(rows) {
  const main = rows.filter(g => g.pct2 == null).sort((a, b) => b.n * b.dur - a.n * a.dur)[0]; if (!main) return [];
  return rows.filter(g => g !== main && g.idx.every(i => i < main.idx[0]));
}
/** the workout with the rows' changes: skipped rows left out, minutes and % FTP of each row on all its steps */
export function applyGroups(w, rows) {
  const steps = [];
  w.steps.forEach((s, i) => { const g = rows.find(x => x.idx.includes(i)); if (!g || g.skip) return;
    steps.push({ ...s, dur: g.dur, pct: g.pct, ...(g.pct2 != null ? { pct2: g.pct2 } : {}) }); });
  const changed = steps.length !== w.steps.length || steps.some((s, i) => s.dur !== w.steps[i].dur || s.pct !== w.steps[i].pct || (s.pct2 ?? null) !== (w.steps[i].pct2 ?? null));
  return changed ? { ...w, name: w.name.replace(/ \(adjusted\)$/, '') + ' (adjusted)', steps } : w;
}
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const durStep = (dur, d) => { const st = (d < 0 ? dur <= 120 : dur < 120) ? 15 : 60; return Math.max(15, Math.min(7200, dur + d * st)); };
export function openAdjust(r, w, rows = stepGroups(w.steps), focus) {
  const box = sheetBox(r, 'adjust'); if (!box) return;
  const ftp = r.ftp || 200; setFtp(ftp); const W = p => Math.round(p / 100 * ftp), out = applyGroups(w, rows), total = out.steps.reduce((a, s) => a + s.dur, 0), warm = warmupRows(rows), warmOff = warm.length > 0 && warm.every(g => g.skip), together = !!(r.group?.open && r.group.others().length && rideCat(w) !== 'ftp'); // together: the same steps for the group, each at the own FTP (js/groupwork.js)
  box.innerHTML = `${sheetHead(esc(w.name)).replace('<h2 class="display">', '<h2 class="display rsah">')}
    <div class="rsasum">${Math.round(total / 60)} min · FTP ${ftp} W<span class="rsmini rsabig">${out.steps.length ? workoutSVG(out, null, 44) : ''}</span></div>
    <div class="padmenu rs">
      <div class="rsa">${rows.map((g, i) => `<div class="rsar${g.skip ? ' off' : ''}" data-i="${i}">
        <div class="rsan"><b>${g.n > 1 ? g.n + ' × ' : ''}${esc(g.name)}</b><small>${g.free ? 'free riding' : g.pct2 != null ? `${g.pct} → ${g.pct2} % FTP` : `${g.pct} % FTP`}</small></div>
        <div class="rsaf"><button type="button" data-a="t-" aria-label="Shorter">−</button><span><b>${mmss(g.dur)}</b><small>min</small></span><button type="button" data-a="t+" aria-label="Longer">+</button></div>
        <div class="rsaf">${g.free ? '<span class="rsafree">free</span>' : `<button type="button" data-a="w-" aria-label="Fewer watts">−</button><span><b>${g.pct2 != null ? `${W(g.pct)}–${W(g.pct2)}` : W(g.pct)}</b><small>W</small></span><button type="button" data-a="w+" aria-label="More watts">+</button>`}</div>
        <button type="button" class="rsask" data-a="skip" aria-pressed="${g.skip}">${g.skip ? 'Left out' : 'Leave out'}</button></div>`).join('')}</div>
    </div>
    ${sheetFoot(warm.length ? `<button type="button" class="btn ghost" id="raWarm" aria-pressed="${warmOff}">${warmOff ? 'Warm-up skipped ✓' : 'Skip warm-up'}</button>` : '', together ? `<span class="rsgo2"><button type="button" class="btn ghost" id="raGo">Only me</button><button type="button" class="btn rsgo" id="raAll"${out.steps.length ? '' : ' disabled'}>Start for everyone ▸</button></span>` : `<button type="button" class="btn rsgo" id="raGo"${out.steps.length ? '' : ' disabled'}>Start workout ▸</button>`)}`;
  r._repaint = () => again(document.activeElement);
  const again = el => openAdjust(r, w, rows, Math.max(0, [...box.querySelectorAll('.padmenu button')].indexOf(el)));
  wireTop(r, box);
  box.querySelector('#raGo').onclick = () => { setWorkout(r, applyGroups(w, rows), true); r._resume(); };
  const all = box.querySelector('#raAll'); if (all) all.onclick = () => import('./groupwork.js').then(m => { r.group.startWorkout(m.packWorkout(applyGroups(w, rows), ftp)); r._resume(); });
  const wb = box.querySelector('#raWarm'); if (wb) wb.onclick = () => { const on = !warmOff; warm.forEach(g => g.skip = on); again(wb); };
  box.querySelectorAll('.rsar [data-a]').forEach(b => b.onclick = () => {
    const g = rows[+b.closest('.rsar').dataset.i], a = b.dataset.a, d = a.endsWith('+') ? 1 : -1;
    if (a === 'skip') g.skip = !g.skip;
    else if (a[0] === 't') g.dur = durStep(g.dur, d);
    else { const dp = d * 5 / ftp * 100, cl = v => Math.max(30, Math.min(200, Math.round((v + dp) * 10) / 10)); g.pct = cl(g.pct); if (g.pct2 != null) g.pct2 = cl(g.pct2); }
    again(b); });
  r._padFocus(focus ?? goIndex(box, together ? '#raAll' : '#raGo'));
}
