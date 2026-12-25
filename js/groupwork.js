// A workout ridden together (owner 25.12.: "zusammen einen Workout aussuchen … bei Jan mit seiner prozentualen FTP und bei mir meine").
// Everybody in the group rides the same steps at the same time, each at the percentages of the own FTP. Chosen in the lobby (js/share.js: any rider
// may pick) or in the ride (Workout & mode → a workout → Start for everyone); js/group.js carries it, this file holds the pure parts
// (what goes over the wire and what is accepted from it) and the card in the ride (ask, countdown, who is in).
import { esc } from './util.js';
import { allWorkouts, isHard, rideCat, setFtp, workoutDuration, workoutSVG } from './workouts.js';
import { setWorkout } from './ridesetup.js';

export const LEAD = 20e3;      // from "Start for everyone" to the first step: time to read the card and answer
export const LEAD_LOBBY = 8e3; // chosen in the lobby: everybody already knows it
export const LATE_CARD = 60e3; // somebody who comes later may join the running workout this long after being asked
const num = (v, lo, hi) => { const x = +v; return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : null; };

/** a workout from the wire (or for it): steps in % FTP only, never watts, names cut, null when it is none. Steps that end by heart rate,
 *  distance or the lap button run on time here, so the group stays on the same step; steps without a power target are ridden freely. */
export function cleanWorkout(w) {
  if (!w || typeof w !== 'object' || !Array.isArray(w.steps) || !w.steps.length || w.steps.length > 600) return null;
  const steps = [];
  for (const s of w.steps) { const dur = num(s?.dur, 5, 4 * 3600), pct = num(s?.pct, 20, 250), pct2 = s?.pct2 == null ? null : num(s.pct2, 20, 250); if (dur == null) return null;
    steps.push({ dur: Math.round(dur), pct: pct ?? 60, label: String(s.label ?? '').slice(0, 40), ...(pct2 != null ? { pct2 } : {}), ...(s.free || pct == null ? { free: true } : {}) }); }
  if (workoutDuration({ steps }) > 8 * 3600) return null;
  return { id: String(w.id ?? 'group').slice(0, 60), name: String(w.name || 'Workout').slice(0, 60), steps };
}
/** the same for sending: coach steps in watts become the sender's percentages (`ftp` = the sender's) */
export const packWorkout = (w, ftp) => { setFtp(ftp); return cleanWorkout(w); };

/** what the group can choose from: everything but the fitness tests (each ends at the own limit, not together) */
export const groupChoices = (list = allWorkouts()) => list.filter(w => rideCat(w) !== 'ftp');

const clock = s => s >= 60 && s % 60 === 0 ? `${s / 60} min` : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min` : `${s} s`;
/** the hard part in one line, in the reader's own watts: "5 × 5 min at 231 W"; '' without hard steps */
export function mainSet(w, ftp) {
  const by = new Map(); for (const s of w?.steps || []) if (isHard(s) && s.pct2 == null) { const k = s.dur + '|' + s.pct; by.set(k, { s, n: (by.get(k)?.n || 0) + 1 }); }
  const top = [...by.values()].sort((a, b) => b.n * b.s.dur - a.n * a.s.dur)[0]; if (!top) return '';
  return `${top.n > 1 ? top.n + ' × ' : ''}${clock(top.s.dur)} at ${Math.round(top.s.pct / 100 * ftp)} W`;
}
export const summary = (w, ftp) => [mainSet(w, ftp), `${Math.round(workoutDuration(w) / 60)} min`].filter(Boolean).join(' · ');

/** the offer { id, w, by, mine, auto, in (ms until step 1), into (s already ridden) } reached this ride (js/ride.js RideSession r) */
export async function offer(r, o) {
  if (r.finished || r._closed || r.autopilot || !o?.w || r._gw?.id === o.id) return;
  const at = performance.now() + (o.in || 0) - (o.into || 0) * 1000, late = !(o.in > 0);
  r._gwCard?.remove(); clearInterval(r._gwT);
  const c = r._gwCard = document.createElement('div'); c.className = 'joinask glass gwask'; c.id = 'hGw';
  const names = () => (r.group?.others() || []).filter(x => x.wk?.id === o.id).map(x => x.name), ftp = r.ftp || 200; setFtp(ftp);
  const head = o.mine ? 'You start for everyone' : `${esc(o.by)} · ride it together?`;
  c.innerHTML = `<div class="label" id="gwL">${o.auto ? 'Together' : head}</div><div class="jqt"><b>${esc(o.w.name)}</b></div><div class="gwsvg">${workoutSVG(o.w, null, 40)}</div>
    <div class="gws">${esc(summary(o.w, ftp))}</div><div class="gwt" id="gwT" aria-live="polite"></div>
    <div class="jqbtns">${o.mine || o.auto ? '' : '<button class="btn small" id="gwYes">Ride it</button>'}<button class="btn ghost small" id="gwNo">${o.mine || o.auto ? 'Without me' : 'Not now'}</button></div>`;
  r.el.append(c);
  let state = 'ask'; const t0 = performance.now();
  const end = () => { clearInterval(r._gwT); if (r._ask === askH) r._ask = null; c.classList.add('out'); setTimeout(() => c.remove(), 250); if (r._gwCard === c) r._gwCard = null; };
  const go = () => { end(); r._gw = { id: o.id, w: o.w }; setWorkout(r, o.w, true); const into = (performance.now() - at) / 1000;
    if (into > 2) { r._wT0 = r.elapsed - into; r._workout(0); r._flash(`${o.w.name} · you are in, with the group`); } }; // into the running workout: the step the others are in
  const yes = () => { if (state !== 'ask') return; state = 'in'; r._gw = { id: o.id, w: o.w, wait: true }; c.querySelector('#gwYes')?.remove(); if (performance.now() >= at) go(); else tick(); };
  const no = () => { const was = state; state = 'no'; if (was === 'in') r._gw = null; end(); };
  const askH = { answer: ok => ok ? yes() : no() }; // pad: A = ride it, B = not now
  const tick = () => { if (r._closed || r.finished) return end();
    const left = Math.ceil((at - performance.now()) / 1000), who = names();
    if (state === 'in' && left <= 0) return go();
    if (state === 'ask' && left <= 0 && performance.now() - t0 > LATE_CARD) return no();
    c.querySelector('#gwT').textContent = `${left > 0 ? `Starts in ${left} s` : 'Running'}${who.length ? ` · ${who.slice(0, 3).join(', ')}${who.length > 3 ? ` +${who.length - 3}` : ''} ${who.length > 1 ? 'are' : 'is'} in` : ''}`; };
  if (!r._ask && !o.mine && !o.auto) r._ask = askH; // only a question takes the pad's A and B
  const y = c.querySelector('#gwYes'); if (y) y.onclick = yes; c.querySelector('#gwNo').onclick = no;
  r._gwT = setInterval(tick, 250); if (o.mine || o.auto) yes(); else tick();
}

/** what the others see of my group workout: { id, i (step), p (% of the own FTP) }; null while not in it */
export function wkState(r) {
  const g = r._gw; if (!g) return null; if (g.wait) return { id: g.id, i: -1, p: 0 };
  return r.workout === g.w && !r.wDone ? { id: g.id, i: r.wNow?.i ?? 0, p: Math.round((r.power || 0) / (r.ftp || 200) * 100) } : null;
}
