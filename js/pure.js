// RIDEFRAME Pure: the phone mode. No map, no video, no world: connect the trainer, set watts (ERG), a grade or a workout,
// and read every number big, like a bike computer. Portrait first. Rides land in the same history (routeId 'pure').
import { Trainer, HeartRate, heartNow, chooserHint, BT_HELP } from './trainer.js';
import { db, uid } from './db.js';
import { fmtTime, fmtNum, esc, bestAvg, appHome } from './util.js';
import { allWorkouts, workoutById, workoutAt, workoutDuration, workoutSVG, setMyWorkouts, isHard, tunedTarget, tuneAdj, fmtAdj, setFtp, runInit, runTick, runNext, runView, endInfo, tgtInfo } from './workouts.js';
import { defaultParams, step } from './physics.js';
import { stravaChoice, uploadSaved } from './stravaup.js';
import { applyTheme, icon } from './theme.js';
import { gearSet, gearName, parseGear, parseRings, shiftGrade, CASSETTES, COG_TEETH } from './gears.js';
import { click } from './zwiftclick.js';
import { padButtons } from './controller.js';
import { initRemote, remotePage, virtualPad } from './remotepad.js';
import { newLog, logTick, logDone, riddenSteps } from './workoutlaps.js';
import { POWER_ZONES as ZONES, GROUPS, TESTS, testOutcome, testBase, heldHr, hrZoneOf, easyResult, maxHrOf, EASY_STOP } from './numbers.js';
import { openNumbers } from './numbers-ui.js';
import { saveNumbers, syncNumbers } from './account.js';
import { knownDevices, rememberedDevice } from './rejoin.js';
import { trainerName, syncTrainers } from './trainernames.js';
import { watchTitle } from './watchtitle.js';

const $ = (s, r = document) => r.querySelector(s);
const params = new URLSearchParams(location.search), DEMO = params.has('demo'), FREE = params.has('free'); // ?free = "Ride free" on the start page: flat road, connect, go
const S = { riderKg: 75, bikeKg: 8.5, ftp: 250, accent: 'orange', shiftMode: 'real' };
const P = { tiles: ['cad', 'hr', 'time', 'dist', 'speed', 'avg', 'np', 'kj', 'lapTime', 'lapAvg', 'max', 'tss'], smooth: 3, autoPause: true, erg: 200, grade: 0, mode: 'erg', workout: '' };

const trainer = new Trainer(), hrStrap = new HeartRate();
// screens to swipe through, like on a Wahoo (owner 19.11.): each has one big value and its own fields; pages[0].tiles is P.tiles
const PAGES0 = () => [{ big: 'pow', tiles: P.tiles }, { big: 'cad', tiles: ['pow', 'hr', 'time', 'dist'] }, { big: 'hr', tiles: ['pow', 'cad', 'time', 'kj'] }, { big: 'dist', tiles: ['speed', 'avgSpeed', 'time', 'wall', 'pow', 'cad'] }];
function fixPages() {
  const okK = k => typeof k === 'string' && k.length < 20;
  if (!Array.isArray(P.pages) || !P.pages.length) P.pages = PAGES0();
  P.pages = P.pages.filter(g => g && Array.isArray(g.tiles)).slice(0, 6).map(g => { const tiles = g.tiles.filter(okK).slice(0, 12); return { big: okK(g.big) ? g.big : 'pow', tiles, show: zoomFit(Number.isFinite(+g.show) ? +g.show : tiles.length, tiles.length) }; });
  if (!P.pages.length) P.pages = PAGES0();
  P.tiles = P.pages[0].tiles; P.page = Math.max(0, Math.min(P.pages.length - 1, P.page | 0));
}
// zoom like on a Wahoo: the fields are a list in order of importance; zooming in shows fewer of them, bigger
const ZOOM = [0, 1, 2, 3, 4, 6, 9, 12];
const zoomFit = (n, max) => ZOOM.filter(z => z <= max).reduce((a, z) => Math.abs(z - n) <= Math.abs(a - n) ? z : a, 0);
function zoom(d) { const g = pg(), zs = ZOOM.filter(z => z <= g.tiles.length), i = zs.indexOf(zoomFit(g.show, g.tiles.length)), to = zs[Math.max(0, Math.min(zs.length - 1, i + d))]; if (to === g.show) return; g.show = to; saveSettings(); render(); }
const pg = () => P.pages[P.page] || P.pages[0];
const goPage = d => { const n = P.pages.length, to = (P.page + d + n) % n; if (to === P.page) return; P.page = to; saveSettings(); render(); };
const R = { state: 'ready', moving: 0, wall: 0, d: 0, v: 0, kj: 0, samples: [], pw: [], laps: [], lap: null, max: 0, hrMax: 0, wT: 0, wDone: false, intensity: 100, wAdj: 0, adjAcc: 0, adjT: 0, lastSec: 0, idle: 0, roll30: [], np4: 0, npN: 0 };
const live = { power: 0, cad: 0, hr: 0, hrAt: 0, buf: [] };
let wake = null, demoW = 0, G = gearSet({}); // G: virtual gears (list, fixed real gear, current index)

// ---------------- settings ----------------
async function loadSettings() {
  const saved = await db.kvGet('settings').catch(() => null);
  if (saved) Object.assign(S, saved);
  Object.assign(P, S.pure || {}); fixPages();
  setMyWorkouts(S.myWorkouts); G = gearSet(S);
  await import('./myworkouts-store.js').then(m => m.loadPersonal()).catch(() => {}); // personal workouts selectable here too (js/myworkouts-store.js)
  await import('./coachworkouts.js').then(m => m.loadCoach()).catch(() => {}); // coach workouts from coach/workouts.json on the host (js/coachworkouts.js)
  { const w = params.get('workout'); if (w != null) { P.mode = 'work'; if (workoutById(w)) P.workout = w; else if (!workoutById(P.workout)) P.workout = allWorkouts()[0]?.id || ''; } } // from the phone app's "My workouts" (handy.html): straight into this workout
  if (params.has('ride') && P.mode === 'work') P.mode = 'erg'; // from the app's Start window (js/nav.js): just ride at a wattage, not the workout of last time
  if (FREE) { P.grade = 0; if (!workoutById(params.get('workout'))) P.mode = 'grade'; } // ?free&workout=<id>: this workout without a route
  applyTheme(S, 'trainer');
}
async function saveSettings() {
  const saved = (await db.kvGet('settings').catch(() => null)) || {}; // keep everything the main app stored
  saved.pure = { ...P }; if (S.myWorkouts) saved.myWorkouts = S.myWorkouts; // FTP, heart rate and weight never from here: this page's copy may be older (takeNumbers)
  saved.shiftMode = S.shiftMode; if (S.realGear) saved.realGear = S.realGear; // the same switch and bike gear as the 3D ride
  await db.kvSet('settings', saved).catch(() => {});
}

/** the rider's numbers as stored now (js/numbers.js): after My numbers, a fitness test or a change on another device */
function takeNumbers(st) { for (const k of Object.values(GROUPS).flat()) if (st[k] != null) S[k] = st[k]; else if (k !== 'ftp' && k !== 'riderKg') delete S[k];
  if (trainer.connected) trainer.setSim({ riderKg: S.riderKg, bikeKg: S.bikeKg, crr: .004, cw: .51 }); if (R.state !== 'done') { render(); if (R.state === 'run') applyTrainer(); } }

// ---------------- metrics ----------------
const ftp = () => { const f = S.ftp || 200; setFtp(f); return f; };
const avgP = () => R.pw.length ? R.pw.reduce((a, b) => a + b, 0) / R.pw.length : 0;
const NP = () => R.npN ? Math.pow(R.np4 / R.npN, 0.25) : avgP();
const IF = () => NP() / ftp();
const lapNow = () => R.lap ? { t: R.moving - R.lap.t, d: R.d - R.lap.d, w: R.lap.n ? R.lap.sum / R.lap.n : 0 } : { t: 0, d: 0, w: 0 };
const shown = () => { const n = Math.max(1, Math.min(P.smooth, live.buf.length)); return live.buf.length ? live.buf.slice(-n).reduce((a, b) => a + b, 0) / n : live.power; };
const zoneOf = w => ZONES.find(z => w / ftp() * 100 < z[0]);
const noData = () => !trainer.connected && !DEMO && !R.pw.length; // nothing connected, nothing recorded: '–' instead of a fake 0
const nd = f => () => noData() ? '–' : f();
const M = {
  pow: { l: 'Power', u: 'W', v: nd(() => Math.round(shown())) },
  cad: { l: 'Cadence', u: 'rpm', v: nd(() => Math.round(live.cad)) },
  hr: { l: 'Heart rate', u: 'bpm', v: () => live.hr || '–' },
  time: { l: 'Time', u: '', v: () => fmtTime(R.moving) },
  wall: { l: 'Elapsed', u: '', v: () => fmtTime(R.wall) },
  dist: { l: 'Distance', u: 'km', v: () => fmtNum(R.d / 1000, 2) },
  speed: { l: 'Speed', u: 'km/h', v: nd(() => fmtNum(R.v * 3.6, 1)) },
  avgSpeed: { l: 'Avg speed', u: 'km/h', v: () => fmtNum(R.moving ? R.d / R.moving * 3.6 : 0, 1) },
  avg: { l: 'Avg power', u: 'W', v: nd(() => Math.round(avgP())) },
  np: { l: 'NP', u: 'W', v: nd(() => Math.round(NP())) },
  max: { l: 'Max power', u: 'W', v: nd(() => R.max) },
  kj: { l: 'Work', u: 'kJ', v: () => Math.round(R.kj) },
  kcal: { l: 'Calories', u: 'kcal', v: () => Math.round(R.kj * 1.1) },
  tss: { l: 'TSS', u: '', v: () => Math.round(R.moving * NP() * IF() / (ftp() * 3600) * 100) },
  if: { l: 'IF', u: '', v: () => fmtNum(IF(), 2) },
  wkg: { l: 'W/kg', u: '', v: nd(() => fmtNum(shown() / (S.riderKg || 75), 1)) },
  pct: { l: '% FTP', u: '%', v: nd(() => Math.round(shown() / ftp() * 100)) },
  zone: { l: 'Zone', u: '', v: nd(() => zoneOf(shown())[1]) },
  lapTime: { l: 'Lap time', u: '', v: () => fmtTime(lapNow().t) },
  lapAvg: { l: 'Lap avg', u: 'W', v: nd(() => Math.round(lapNow().w)) },
  lapDist: { l: 'Lap km', u: 'km', v: () => fmtNum(lapNow().d / 1000, 2) },
  laps: { l: 'Lap', u: '', v: () => R.laps.length + 1 },
  best5: { l: 'Best 5 min', u: 'W', v: () => bestAvg(R.pw, 300) || '–' },
  best20: { l: 'Best 20 min', u: 'W', v: () => bestAvg(R.pw, 1200) || '–' },
  hrMax: { l: 'Max HR', u: 'bpm', v: () => R.hrMax || '–' },
  hrz: { l: 'HR zone', u: '', v: () => hrZoneOf(live.hr, S.hrMax) || '–' },
  hrPct: { l: '% max HR', u: '%', v: () => live.hr && S.hrMax ? Math.round(live.hr / S.hrMax * 100) : '–' },
  target: { l: 'Target', u: 'W', v: () => targetW() ?? '–' },
  clock: { l: 'Clock', u: '', v: () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) },
};

// ---------------- control ----------------
const work = () => P.mode === 'work' ? workoutById(P.workout) : null;
// steps that end by lap button, distance, calories, heart rate or power (personal workouts): R.run keeps where the rider is (js/workouts.js)
const wView = () => { const w = work(); return w ? runView(w, R.run ||= runInit(), R.wT) : null; };
const wAt = () => { const w = wView(); return w ? workoutAt(w, R.wT, isTest() ? base() : ftp()) : null; };
const wSample = () => ({ d: R.d, kj: R.kj, hr: live.hr, power: live.power, kmh: R.v * 3.6, cad: live.cad });
/** the lap key / "Next step": ends the step running now */
function wNext() { const w = work(); if (!w || R.wDone || R.state !== 'run') return; if (runNext(w, R.run ||= runInit(), R.wT, wSample())) { const a = wAt(); flash(a?.done ? 'Last step done' : `Next: ${a.step.label || 'Block'}`, 2000); applyTrainer(); paint(); } }
// ---------------- fitness tests (24.12., owner: "Warum kann das bisher nur die Laptop-Version?") ----------------
// Ramp: ERG up every minute until the legs give in (noticed by itself, or "End test"); 20 min: the trainer is left free, the rider paces with
// gears and grade. Then the result at once, "Apply" makes it the FTP everywhere, and the cool-down starts. R.test = the result.
const base = () => R.base || testBase(S, S.ftpEv);
/** the preset FTP and no test yet: what the rides show makes the better start (read once, only when a test is chosen) */
async function guessBase() { if (guessBase.on || !isTest() || S.ftpSrc || S.numAt?.ftp || (S.ftp && +S.ftp !== 250)) return; guessBase.on = true;
  try { const { ftpEvidence } = await import('./stats.js'); S.ftpEv = ftpEvidence(await db.all('rides')); if (S.ftpEv && R.state === 'ready') render(); } catch {} }
/** before the start: the watts this test will ask for, and a way to make it easier or harder */
function testCtl() { const m = easy() && maxHrOf(S), b = base(), w = work(), W0 = p => Math.round(p * b / 100);
  return `<div class="pctl small"><button data-tb="-10" aria-label="Easier">−10 W</button><span class="pint"><small>Expected FTP</small><b>${b} W</b></span><button data-tb="10" aria-label="Harder">+10 W</button></div>
    <div class="tplan">${easy() ? `<span>Start <b>${W0(45)} W</b></span>${m ? `<span>Stops at <b>${hrStop()} bpm</b></span>` : '<button type="button" class="btn ghost ksmall" id="tMax">Set max heart rate</button>'}` : P.workout === 'ramp' ? `<span>Start <b>${W0(w.steps[1].pct)} W</b></span><span>Every minute <b>+${W0(w.steps[2].pct - w.steps[1].pct)} W</b></span>` : `<span>Opener <b>${W0(105)} W</b></span><span>Test <b>your pace</b></span>`}</div>`; }
const SAFE = () => easy() ? 'rf_easy_ok' : 'rf_test_ok';
/** once per device: a test to exhaustion is not for everyone (owner 24.12.: his father, 61, rides it too) */
function testSafe() {
  const s = sheet(`<div class="label">${TESTS[P.workout].name}</div><p class="tsafe">${easy() ? `The test stops by itself at ${hrStop()} bpm. Heart medication such as beta blockers keeps the heart rate low, then the test stops too late: ask your doctor first, also with heart or blood pressure trouble. Stop at once with chest pain or dizziness.` : `You ride until you cannot go on. With heart or blood pressure trouble, heart medication, or after a long break from hard sport, ask your doctor first. Stop at once with chest pain or dizziness.`}</p>
    <div class="pfoot"><button class="btn ghost" id="tsNo">Cancel</button><button class="btn" id="tsGo">Start test</button></div>`);
  $('#tsNo', s).onclick = () => s.remove(); $('#tsGo', s).onclick = () => { try { localStorage.setItem(SAFE(), '1'); } catch {} s.remove(); start(); };
}
const isTest = () => P.mode === 'work' && !!TESTS[P.workout];
const testOn = () => isTest() && !R.wDone && !R.test;
/** owner 30.12.: "der Test darf nicht starten, wenn man keinen Pulsfrequenzsensor hat": no test starts or goes on after a pause without a live heart rate */
const noHeart = () => testOn() && !DEMO && !heartNow(trainer, hrStrap);
/** a test chosen in the middle of a ride waits for its own start (heart rate, health note), it never begins by itself */
const holdTest = () => { if (R.state === 'run' && testOn() && R.tOk !== P.workout) pause(); };
const freeNow = () => P.mode === 'work' && !R.wDone && !!wAt()?.step?.free; // a step without watts: the trainer simulates the road
const gradeNow = () => P.mode === 'grade' ? P.grade : freeNow() ? R.fGrade || 0 : 0;
const easy = () => P.workout === 'easy', hrStop = () => Math.round((R.easyMax?.v || maxHrOf(S)?.v || 0) * EASY_STOP); // the easy test ends itself at this heart rate
function testNow() { // what the test has given so far; w 0 = not enough yet
  if (easy()) { const m = R.easyMax || maxHrOf(S) || { v: 0 }; return { id: 'easy', ...easyResult(R.stages, m.v, m.est), max: m, hr: heldHr(R.samples) }; }
  const w = work(), i = wAt()?.i ?? 0, free = w?.steps.findIndex(x => x.free) ?? -1, from = free < 0 ? R.wS0 || 0 : R.freeS0 == null ? R.samples.length : Math.max(0, R.freeS0 - 3); // 20 min: only the block itself counts, never the warm-up
  const o = testOutcome(P.workout, R.samples.slice(from)); o.hr = heldHr(R.samples); if (free < 0 && !R.wDone && i < 3) o.w = 0; return o;
}
function endTest(auto) {
  const o = testNow(), w = work(), last = w.steps.length - 1;
  R.test = { ...o, old: S.ftp || 0, back: !easy() && wAt()?.i < last ? { wT: R.wT, run: structuredClone(R.run) } : null };
  while (R.run.i < last) runNext(w, R.run, R.wT, wSample()); // on to the cool-down
  render(); applyTrainer(); saveDraft(); if (o.w) testSheet(); else flash('Test ended without a result');
}
/** "End test": with too little ridden it asks first and the test goes on meanwhile */
function askEndTest() {
  if (testNow().w) return endTest(false);
  const s = sheet(`<div class="label">${TESTS[P.workout].name}</div><h2 class="display" style="font-size:26px;margin:4px 0 8px">Too short for a result</h2>
    <div class="pfoot"><button class="btn ghost" id="teEnd">End test</button><button class="btn" id="teGo">Keep going</button></div>`);
  $('#teGo', s).onclick = () => s.remove(); $('#teEnd', s).onclick = () => { s.remove(); if (testOn()) endTest(false); };
}
/** the result: new FTP, the best effort, the highest heart rate; HTML for the sheet, the finish sheet and the saved screen */
function testHTML() {
  const t = R.test; if (!t?.w) return ''; const T = TESTS[t.id], ez = t.id === 'easy', d = t.w - t.old, up = !ez && t.hr >= 120 && t.hr > (S.hrMax || 0);
  return `<section class="tres"><div class="label">${T.name} · ${ez ? 'estimated FTP' : 'new FTP'}</div>
    <div class="tresw"><b>${t.w}</b><small>W</small>${t.old ? `<em>${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)} W</em>` : ''}</div>
    <div class="psum">${ez ? `<div><span>Likely range</span><b>${t.lo}–${t.hi} W</b></div>` : `<div><span>${T.best}</span><b>${t.best} W</b></div>`}<div><span>Highest HR</span><b>${t.hr || '–'}</b></div></div>
    ${up ? `<div class="thr"><span>Max heart rate ${S.hrMax ? `${S.hrMax} → ` : ''}${t.hr} bpm</span><button type="button" class="btn ghost ksmall" data-thr>Apply</button></div>` : ''}
    ${t.applied ? `<div class="thr"><span>FTP is now ${t.w} W ✓</span></div>` : t.kept ? '' : `<div class="pfoot"><button type="button" class="btn ghost" data-tkeep>Keep ${t.old || 'old'} W</button><button type="button" class="btn" data-tapply>Apply ${t.w} W</button></div>`}</section>`;
}
/** root holds testHTML() in .tbox; rec: a ride already saved gets the test result too */
function wireTest(root, { rec = null, onDone = null } = {}) {
  const box = $('.tbox', root), draw = () => { box.innerHTML = testHTML(); wireTest(root, { rec, onDone }); };
  const b = q => $(q, box) || {};
  b('[data-thr]').onclick = async () => { const hr = R.test.hr; takeNumbers(await saveNumbers({ hrMax: hr })); draw(); };
  b('[data-tkeep]').onclick = () => { R.test.kept = true; saveDraft(); onDone ? onDone() : draw(); };
  b('[data-tapply]').onclick = async () => { const t = R.test; t.applied = true; takeNumbers(await saveNumbers({ ftp: t.w, ftpSrc: t.id === 'easy' ? 'easy' : 'test', ftpSrcAt: Date.now() })); saveDraft();
    if (rec) { Object.assign(rec, testRec()); await db.put('rides', rec).catch(() => {}); import('./account.js').then(a => a.pushRide?.(rec)).catch(() => {}); }
    onDone && !$('[data-thr]', box) ? (onDone(), flash(`FTP is now ${t.w} W`)) : draw(); };
}
/** what the saved ride keeps: a real test counts as evidence for the FTP (js/stats.js), the easy one is only an estimate */
const testRec = () => !R.test?.w ? {} : R.test.id === 'easy' ? { ftpEasy: R.test.w, ftpEasyOn: !!R.test.applied } : { ftpTest: R.test.applied ? R.test.w : undefined };
function testSheet() {
  const s = sheet(`<div class="tbox">${testHTML()}</div>${R.test.back ? `<button class="btn ghost" id="teBack">Back to the test</button>` : ''}`);
  wireTest(s, { onDone: () => s.remove() });
  const b = $('#teBack', s); if (b) b.onclick = () => { const k = R.test.back; s.remove(); if (R.test.applied) return; R.wT = k.wT; R.run = k.run; R.test = null; R.quit = -20; if (R.wLog) R.wLog.s.length = Math.min(R.wLog.s.length, k.run.i + 1); render(); applyTrainer(); }; // 20 s to get back up to the watts
}
/** every tick of a running test: the ramp ends when the legs stop or fall under half the target for 10 s, never because the signal is gone */
function testTick(dt) {
  if (!testOn()) return; const a = wAt(), fresh = DEMO || (trainer.connected && performance.now() - (trainer.lastData || 0) < 3000);
  if (a?.done || a?.i === work().steps.length - 1) return endTest(true); // ridden to the end
  if (easy()) { // a stage is done: its steady end; the limit held for 5 s or no heart rate for 15 s: the end
    if (a.i !== R.stageI) { if (R.stageI >= 1) { const l = R.samples.slice(-45).filter(x => x[5] > 0); if (l.length >= 30) (R.stages ||= []).push({ w: Math.round(l.reduce((s, x) => s + x[2], 0) / l.length), hr: Math.round(l.reduce((s, x) => s + x[5], 0) / l.length) }); } R.stageI = a.i; }
    R.hot = live.hr >= hrStop() ? (R.hot || 0) + dt : 0; R.noHr = live.hr > 0 && performance.now() - live.hrAt < 6000 || DEMO ? 0 : (R.noHr || 0) + dt;
    if (R.hot >= 5) return endTest(true); if (R.noHr >= 15) { endTest(true); if (!R.test?.w) flash('No heart rate: test ended', 6000); } return; }
  const hr = heartNow(trainer, hrStrap); R.noHr = hr || DEMO ? 0 : (R.noHr || 0) + dt; if (R.noHr >= 15 && R.noHr - dt < 15) flash('No heart rate: check the strap', 6000);
  if (P.workout !== 'ramp' || a.i < 3 || !fresh) return;
  R.quit = live.power < 0.5 * targetW() ? (R.quit || 0) + dt : Math.min(0, R.quit || 0); if (R.quit >= 10) { R.quit = 0; endTest(true); }
}

function targetW() {
  if (P.mode === 'erg') return P.erg;
  const a = wAt(); if (isTest()) return a && !a.done && !a.step.free ? Math.min(2000, a.target) : null; // a test runs at its own watts, without the % and ± of other workouts
  return a && !a.done && !a.step.free ? Math.min(2000, tunedTarget(a.step, Math.round(a.target * R.intensity / 100), R.wAdj)) : null; // a step without a power target: the trainer is left free; 2000 W is all a trainer takes (js/trainer.js)
}
/** workout: the hard intervals a few watts up or down (as in the 3D ride), on top of the % intensity; ERG follows */
function tune(d) {
  const w = work(); if (!w || R.wDone || freeNow()) return; if (testOn()) return flash('The test sets the watts');
  const a = wAt(), i = a?.i ?? 0, st = isHard(w.steps[i]) ? w.steps[i] : w.steps.slice(i).find(isHard) || w.steps.find(isHard);
  R.wAdj = tuneAdj(R.wAdj, d, st ? Math.round(st.pct * ftp() / 100 * R.intensity / 100) : undefined); const b = $('#pAdj b'); if (b) { b.textContent = fmtAdj(R.wAdj); $('#pAdj').classList.toggle('adj', !!R.wAdj); }
  flash(`Intervals ${fmtAdj(R.wAdj)}${st ? ` · target ${tunedTarget(st, Math.round(Math.round(st.pct * ftp() / 100) * R.intensity / 100), R.wAdj)} W` : ''}`, 2000);
  applyTrainer(); paint(); const sv = $('#pWsvg'); if (sv) sv.innerHTML = workoutSVG(w, R.wT, 40, R.wAdj, ftp());
}
function applyTrainer() {
  const t = targetW();
  if (P.mode === 'grade' || t == null) { trainer.setPower(null); trainer.setGrade(P.mode === 'grade' || freeNow() ? simGrade() : 0); }
  else trainer.setPower(t);
}
// ---------------- virtual gears (Grade mode and steps without watts: in ERG the trainer holds the watts whatever the gear) ----------------
const VG = () => S.shiftMode === 'virtual';
/** what goes to the trainer in Grade mode: the grade, with virtual gears the same maths as the 3D ride (gears.js) */
function simGrade() {
  if (!VG()) return gradeNow();
  const k = G.gears[G.gi].ratio / G.real.ratio, ws = trainer.data?.speed > 0.5 ? trainer.data.speed : Math.max(1, R.v / k);
  return shiftGrade(gradeNow(), k, ws, (S.riderKg || 75) + (S.bikeKg || 8.5));
}
/** d = +1 harder / −1 easier, from the buttons, Q/E or the Zwift Click (src 'click' switches virtual gears on, like a pad in the 3D ride) */
function shift(d, src) {
  if (P.mode === 'work' && !freeNow()) return tune(d * 5); // in a workout + / − (keys, Zwift Click) move the interval watts
  if (P.mode === 'erg') return flash(`ERG holds the watts. Gears work in Grade mode.`, 2500);
  if (!VG()) { S.shiftMode = 'virtual'; saveSettings(); render(); flash('Virtual gears on', 1500); } // the first shift from anywhere (screen, keys, pad, Click) switches them on
  G.gi = Math.max(0, Math.min(G.gears.length - 1, G.gi + d)); paintGear();
  if (trainer.connected) trainer.setGrade(simGrade(), true);
}
function paintGear() {
  const g = $('#pGear'); if (!g) return;
  g.querySelector('b').textContent = gearName(G.gears[G.gi]); g.querySelector('small').textContent = `Gear ${G.gi + 1}/${G.gears.length}`;
  g.classList.remove('hit'); void g.offsetWidth; g.classList.add('hit');
}
function setMode(m) {
  P.mode = m; if (m === 'work' && !workoutById(P.workout)) P.workout = allWorkouts()[0]?.id || '';
  if (m === 'grade') { trainer.setPower(null); trainer.setGrade(simGrade(), true); }
  saveSettings(); render(); applyTrainer(); holdTest();
}

// ---------------- ride loop ----------------
function tick(dt) {
  if (DEMO) { // fake rider: follows the target with a little noise, so the screen can be tested without a trainer
    const t = targetW() ?? 150 + P.grade * 25; demoW += (t - demoW) * Math.min(1, dt * 1.5);
    live.power = Math.max(0, Math.round(demoW + (Math.random() - .5) * 14)); live.cad = 88 + Math.round((Math.random() - .5) * 6); live.hr = 120 + Math.round(demoW / 8);
  }
  if (R.state !== 'run') return;
  const pedal = live.power > 0 || live.cad > 0;
  R.idle = pedal ? 0 : R.idle + dt;
  const counting = !P.autoPause || R.idle < 3;
  R.wall += dt;
  const pp = defaultParams(S);
  R.v = step(R.v, live.power, gradeNow(), dt, pp);
  testTick(dt);
  if (!counting) { R.v = 0; return; }
  R.moving += dt; R.d += R.v * dt; R.kj += live.power * dt / 1000;
  if (P.mode === 'work' && !R.wDone) { R.wT += dt; { const w0 = work(); if (w0 && runTick(w0, R.run ||= runInit(), R.wT, wSample())) applyTrainer(); } const a = wAt();
    if (R.wId !== P.workout || !R.wLog) { R.wId = P.workout; R.wLog = newLog(); R.wS0 = R.samples.length; } // the steps as ridden, for Strava (js/workoutlaps.js); another workout starts its own log
    if (a && !a.done) logTick(R.wLog, a.i, R.moving, targetW(), dt, R.run.i === a.i ? R.moving - R.wT + R.run.t0 : null); else if (a?.done) logDone(R.wLog, R.moving - R.wT + R.run.t0); if (a && isHard(a.step)) { R.adjAcc += R.wAdj * dt; R.adjT += dt; } if (a?.done) { R.wDone = true; flash('Workout done. Keep riding freely or finish.'); P.mode = 'erg'; P.erg = Math.round(ftp() * .5); render(); } }
  { const f = freeNow(); if (f !== !!R.wasFree) { R.wasFree = f; if (f) { R.fGrade = 0; if (isTest()) R.freeS0 = R.samples.length; } render(); applyTrainer(); } } // into or out of a step without watts: grade and gears instead of ERG
  if (Math.floor(R.moving) > R.lastSec) { // one sample per second
    R.lastSec = Math.floor(R.moving);
    const w = Math.round(live.power); R.pw.push(w); R.max = Math.max(R.max, w); R.hrMax = Math.max(R.hrMax, live.hr || 0);
    R.roll30.push(w); if (R.roll30.length > 30) R.roll30.shift();
    if (R.roll30.length === 30) { const a = R.roll30.reduce((x, y) => x + y, 0) / 30; R.np4 += a ** 4; R.npN++; }
    R.lap.sum += w; R.lap.n++;
    R.samples.push([R.lastSec, Math.round(R.d), w, Math.round(R.v * 36) / 10, Math.round(live.cad) || 0, live.hr || 0]);
  }
}

function start() {
  if (needTrainer()) return trainer.busy ? undefined : navigator.userActivation?.isActive === false ? flash('Connect the trainer on this screen first') : hookTrainer(); // a pad or the phone may not open the browser's device list
  const fresh = testOn() && R.tOk !== P.workout; // this test has not begun yet (also when it was chosen in the middle of a ride)
  if (fresh && easy() && !DEMO && !maxHrOf(S)) return void openNumbers({ onSaved: takeNumbers }); // the stop needs it: a max heart rate or the year of birth
  if (noHeart()) { sensorsSheet(); return flash('No test without your heart rate: connect the strap', 5000); }
  if (fresh) { let ok = false; try { ok = !!localStorage.getItem(SAFE()); } catch {} if (!ok && !DEMO) return testSafe(); R.base = base(); R.easyMax = maxHrOf(S); R.stages = []; R.stageI = 0; R.hot = R.noHr = R.quit = 0; R.tOk = P.workout; }
  if (R.state === 'ready') { R.lap = { t: 0, d: 0, sum: 0, n: 0 }; R.startAt = Date.now(); R.free = FREE && P.mode === 'grade'; }
  R.state = 'run'; lockScreen(); applyTrainer(); render();
}
// ---------------- forgotten start (owner 02.01.2027: "man losfährt und man vergisst auf Start zu drücken") ----------------
// The trainer shows watts but the ride has not begun: after 5 s of pedalling a window asks. "Not now" keeps quiet until the legs
// have rested for 10 s. Never over another open window.
const F = { on: 0, off: 0, quiet: false, s: null };
function forgotTick(dt) {
  if (F.s && (!F.s.isConnected || R.state !== 'ready')) { F.s.remove(); F.s = null; }
  const w = R.state === 'ready' && !DEMO && trainer.connected ? live.power : 0;
  if (w >= 20) { F.on += dt; F.off = 0; } else { F.on = 0; F.off += dt; if (F.off >= 10) F.quiet = false; }
  if (F.s) { const b = $('#fgW', F.s), g = $('#fgGo', F.s), t = startLabel(); b.textContent = Math.round(live.power); if (g.textContent !== t) g.textContent = t; return; }
  if (F.on >= 5 && !F.quiet && !$('.psheet')) forgotSheet();
}
function forgotSheet() {
  const s = F.s = sheet(`<div class="label">Not recording yet</div><div class="pfgw"><b id="fgW">${Math.round(live.power)}</b><small>W</small></div>
    <div class="pfoot"><button class="btn ghost" id="fgNo">Not now</button><button class="btn" id="fgGo">${startLabel()}</button></div>`);
  s.classList.add('pforgot'); s.setAttribute('role', 'alertdialog'); s.setAttribute('aria-label', 'Not recording yet');
  const shut = () => { F.quiet = true; F.s = null; s.remove(); };
  s.onclick = e => { if (e.target === s) shut(); }; $('#fgNo', s).onclick = shut;
  $('#fgGo', s).onclick = () => { shut(); $('#pStart')?.click(); }; // the same way as the Start button, with the checks of a test
  $('#fgGo', s).focus({ preventScroll: true }); // Space or Enter starts
}
function pause() { R.state = 'pause'; render(); saveDraft(); }
function lap() {
  if (R.state !== 'run') return;
  if (P.mode === 'work' && wAt()?.step?.end?.kind === 'lap') wNext(); // like a bike computer: the lap key ends a lap-button step
  const l = lapNow(); R.laps.push({ t: Math.round(l.t), d: Math.round(l.d), w: Math.round(l.w) });
  R.lap = { t: R.moving, d: R.d, sum: 0, n: 0 }; flash(`Lap ${R.laps.length}: ${fmtTime(l.t)} · avg ${Math.round(l.w)} W`);
}
function record() {
  const pw = R.pw, w = work() || (R.wLog?.s.length && R.wId ? workoutById(R.wId) : null); // a workout ridden to its end (the mode is back to ERG) keeps its name
  return { id: uid(), routeId: 'pure', date: Date.now(), complete: true, duration: Math.round(R.moving), distance: Math.round(R.d), gain: 0, startD: 0,
    workout: w?.name || (R.free ? 'Ride free' : P.mode === 'grade' ? 'Grade' : 'ERG'), avgPower: Math.round(avgP()), maxPower: Math.max(0, ...pw), best5: bestAvg(pw, 300), best20: bestAvg(pw, 1200),
    np: Math.round(NP()), kj: Math.round(R.kj), laps: R.laps.length ? [...R.laps, { t: Math.round(lapNow().t), d: Math.round(lapNow().d), w: Math.round(lapNow().w) }] : undefined, samples: R.samples,
    ...(R.wAdj || R.adjAcc ? { wAdj: R.wAdj, wAdjAvg: R.adjT ? Math.round(R.adjAcc / R.adjT) : R.wAdj } : {}),
    ...(w && R.wLog?.s.length ? { workoutId: w.id, wSteps: riddenSteps(w, R.wLog, { ftp: isTest() ? base() : ftp() }) } : {}), ...testRec() };
}
// a reload or crash must not lose the ride: the state goes to kv every 10 s (like outdoor)
let draftAt = 0;
function saveDraft() { if (R.state === 'run' || R.state === 'pause') db.kvSet('pureDraft', { ...R, savedAt: Date.now() }).catch(() => {}); draftAt = performance.now(); }
const dropDraft = () => db.kvDel('pureDraft').catch(() => {});

// ---------------- screen ----------------
const el = document.getElementById('pure');
function flash(t, ms = 3500) { const f = $('#pflash'); if (!f) return; f.textContent = t; f.classList.add('on'); clearTimeout(flash.t); flash.t = setTimeout(() => f.classList.remove('on'), ms); }
async function lockScreen() { try { wake = await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (R.state === 'run') lockScreen(); } else saveDraft(); });
window.addEventListener('beforeunload', e => { if (R.samples.length && R.state !== 'done') { saveDraft(); e.preventDefault(); e.returnValue = ''; } });

/** grade −/+ and the virtual gears; edit: a tap on the number types it in */
const gradeCtl = (g, edit) => `<div class="pctl tight"><button data-d="-1">−1</button><button data-d="-0.5">−½</button><button class="pval" id="pSet"${edit ? '' : ' disabled'}><b>${fmtNum(g, 1)}</b><small>%</small></button><button data-d="0.5">+½</button><button data-d="1">+1</button></div>
    <div class="pgears"><button data-sh="-1" aria-label="Easier gear">−</button><div class="pgv" id="pGear"><b>${gearName(G.gears[G.gi])}</b><small>Gear ${G.gi + 1}/${G.gears.length}</small></div><button data-sh="1" aria-label="Harder gear">+</button></div>`;

/** Ride free before the start: the two devices and, if wanted, a workout (owner 27.12.: "bei diesem Pure Mode muss man auch die Workouts machen können") */
const freeReady = () => FREE && R.state === 'ready';
const needTrainer = () => freeReady() && !DEMO && !trainer.connected; // Ride free begins with the trainer: the main button connects it, then starts
function freeCtl() {
  const row = (id, name, d) => `<div class="psens"><div><b>${name}</b><small>${d.connected ? `${esc(id === 'fTr' ? trainerName(d.device?.name, name) : d.device?.name || name)} ✓` : d.busy ? 'Connecting …' : d.rejoining ? 'Reconnecting …' : id === 'fHr' ? 'Optional' : 'Not connected'}</small></div>${d.connected || d.busy ? '' : `<button class="btn ghost psm" id="${id}" ${Trainer.supported() ? '' : 'disabled'}>Connect</button>`}</div>`;
  const w = work();
  return row('fTr', 'Trainer', trainer) + row('fHr', 'Heart rate', hrStrap)
    + `<div class="psens"><div><b>Workout</b><small>${w ? `${esc(w.name)} · ${wMin(w)} min` : 'None, ride as you like'}</small></div><button class="btn ghost psm" id="fWork">${w ? 'Change' : 'Choose'}</button></div>`
    + (w ? `<div class="pwsvg" id="pWsvg">${workoutSVG(w, 0, 40, 0, ftp())}</div>${isTest() ? testCtl() : ''}` : '');
}
const wMin = w => TESTS[w.id]?.min || Math.round(workoutDuration(w) / 60);
/** another workout (or none) from its first step, with its own log */
function pickWorkout(id) {
  P.workout = id; R.wT = 0; R.run = runInit(); R.wDone = false; R.test = null; R.freeS0 = null; R.wLog = null; R.base = 0; R.stages = []; R.tOk = ''; saveSettings(); render(); applyTrainer(); holdTest();
}
/** every workout with its shape: your own, the coach's, the tests, the standard ones */
function workoutSheet() {
  const all = allWorkouts(), my = all.filter(x => x.mine || x.personal), co = all.filter(x => x.coach && !x.mine && !x.personal), te = Object.keys(TESTS).map(workoutById).filter(Boolean), std = all.filter(x => !x.mine && !x.personal && !x.coach && !TESTS[x.id]), cur = work()?.id;
  const grp = (t, l) => l.length ? `<div class="label">${t}</div><div class="pwlist">${l.map(w => `<button data-w="${esc(w.id)}" class="${w.id === cur ? 'on' : ''}"><b>${esc(w.name)}</b><small>${wMin(w)} min</small>${workoutSVG(w, null, 28, 0, ftp())}</button>`).join('')}</div>` : '';
  const s = sheet(`<div class="pedhead"><div class="label">Workout</div><button class="btn ghost small" id="wsNew">+ Build new</button></div>
    <div class="pwlist"><button data-w="" class="${cur ? '' : 'on'}"><b>No workout</b><small>Ride free</small></button></div>${grp('My workouts', my)}${grp('Coach', co)}${grp('Standard workouts', std)}${grp('Fitness test', te)}`);
  s.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { s.remove(); const id = b.dataset.w; P.mode = id ? 'work' : 'grade'; pickWorkout(id || P.workout); });
  $('#wsNew', s).onclick = () => { s.remove(); editWorkout('new'); };
}
function control() {
  if (freeReady() && !DEMO) return freeCtl();
  if (P.mode === 'erg') return `<div class="pctl"><button data-d="-25">−25</button><button data-d="-5">−5</button><button class="pval" id="pSet"><b>${P.erg}</b><small>W</small></button><button data-d="5">+5</button><button data-d="25">+25</button></div>`;
  if (P.mode === 'grade') return gradeCtl(P.grade, true);
  const w = work(), chart = w ? `<div class="pwsvg" id="pWsvg">${workoutSVG(w, R.wT, 40, isTest() ? 0 : R.wAdj, ftp())}</div><div class="pstep" id="pStep"></div>` : '';
  if (testOn() && R.state !== 'ready') return `${freeNow() ? gradeCtl(R.fGrade || 0, false) : ''}${chart}`;
  return `<div class="pwork"><select id="pWork" aria-label="Workout">${(() => { const all = allWorkouts(), opt = x => `<option value="${x.id}" ${x.id === P.workout ? 'selected' : ''}>${esc(x.name)} · ${TESTS[x.id]?.min || Math.round(workoutDuration(x) / 60)} min</option>`, my = all.filter(x => x.mine || x.personal), co = all.filter(x => x.coach && !x.mine && !x.personal); // your own first, under their own heading (owner 19.11.: easy to find), then the coach's
      return (my.length ? `<optgroup label="My workouts">${my.map(opt).join('')}</optgroup>` : '') + (co.length ? `<optgroup label="Coach">${co.map(opt).join('')}</optgroup>` : '') + `<optgroup label="Fitness test">${Object.keys(TESTS).map(workoutById).map(opt).join('')}</optgroup><optgroup label="Standard workouts">${all.filter(x => !x.mine && !x.personal && !x.coach && !TESTS[x.id]).map(opt).join('')}</optgroup>`; })()}</select>
    ${isTest() ? (R.state === 'ready' ? testCtl() : '') : `<div class="pctl small"><button data-i="-5" aria-label="Intensity −5 %">−5 %</button><span class="pint" id="pInt"><small>Intensity</small><b>${R.intensity} %</b></span><button data-i="5" aria-label="Intensity +5 %">+5 %</button></div>
    <div class="pctl small"><button data-wa="-5" aria-label="Intervals −5 W">−5 W</button><span class="pint${R.wAdj ? ' adj' : ''}" id="pAdj"><small>Intervals</small><b>${fmtAdj(R.wAdj)}</b></span><button data-wa="5" aria-label="Intervals +5 W">+5 W</button></div>`}
    ${R.state === 'ready' && !isTest() ? `<div class="pwed"><button class="btn ghost ksmall" id="pWAdapt">Adjust</button><button class="btn ghost ksmall" id="pWNew">+ Build new</button></div>` : ''}</div>
    ${chart}`;
}

/** what the main button does right now; without a heart rate a test offers the strap instead of a start */
const startLabel = () => noHeart() ? (hrStrap.connected ? (R.state === 'pause' ? 'Waiting …' : 'Waiting for heart rate …') : R.state === 'pause' ? 'Connect strap' : 'Connect heart rate strap') /* pause: three buttons in the row */ : testOn() && R.tOk !== P.workout ? 'Start test'
  : R.state === 'pause' ? 'Resume' : needTrainer() ? (trainer.busy ? 'Connecting …' : 'Connect trainer') : 'Start';
function render() {
  if (R.state === 'done') return;
  const bt = !trainer.connected && !DEMO, bleOk = Trainer.supported();
  el.innerHTML = `
  <header class="ptop">
    <a class="pback" href="${appHome()}" title="Back to app">‹</a><div class="pbrand"><b>RIDEFRAME </b><span>Indoor</span></div><time class="pclock" id="pClock">${M.clock.v()}</time>
    <button ${freeReady() && !DEMO ? 'hidden ' : ''}class="ppill ${trainer.connected || DEMO ? 'on' : ''}" id="pTr"><i></i><span class="pname">${DEMO ? 'Demo' : trainer.connected ? esc(trainerName(trainer.device?.name)) : trainer.busy ? 'Connecting …' : trainer.rejoining ? 'Reconnecting …' : 'Trainer'}</span></button>
    <button ${freeReady() && !DEMO ? 'hidden ' : ''}class="ppill ${sensOn() ? 'on' : ''}" id="pSens"><i></i>Sensors</button>
    <button class="pgear" id="pSetBtn" title="Settings" aria-label="Settings">${icon('gear', 'gico')}</button>
  </header>
  ${!bleOk && !DEMO ? `<div class="pnote">${BT_HELP}</div>` : ''}
  <div class="ppages" id="pPages">
  <section class="pbig${pg().big === 'pow' ? '' : ' alt'}" id="pBig">
    <div class="label" id="pBigL">${pg().big === 'pow' ? `Power ${P.smooth > 1 ? `· ${P.smooth} s` : ''}` : esc(M[pg().big]?.l || '')}</div>
    <div class="pbigv"><b id="pPow">–</b><small>${pg().big === 'pow' ? 'W' : M[pg().big]?.u || ''}</small></div>
    <div class="pbigs"><span id="pTarget"></span><span id="pZone"></span></div>
    <div class="pzbar"><i id="pZbar"></i></div>
  </section>
  <section class="ptiles n${pg().show}">${pg().tiles.slice(0, pg().show).map((k, i) => `<button class="ptile" data-t="${i}"><span class="label">${M[k]?.l || k}</span><b data-k="${k}">–</b><small>${M[k]?.u || ''}</small></button>`).join('')}</section>
  <nav class="pdots" id="pDots" aria-label="Screens"><button class="pzoom" data-z="-1" aria-label="Fewer, bigger fields" ${pg().show <= 0 ? 'disabled' : ''}>Fewer</button>
    <span class="pdotrow">${P.pages.map((_, i) => `<button class="pdot ${i === P.page ? 'on' : ''}" data-pg="${i}" aria-label="Screen ${i + 1}"></button>`).join('')}</span>
    <button class="pzoom" data-z="1" aria-label="More fields" ${pg().show >= pg().tiles.length ? 'disabled' : ''}>More</button><button class="pzoom pedit" id="pEdit" aria-label="Edit screens">Edit</button></nav>
  </div>
  <section class="pmode">
    <div class="pseg"${(testOn() && R.state !== 'ready') || (freeReady() && !DEMO) ? ' hidden' : ''}>${[['erg', 'ERG'], ['grade', 'Grade'], ['work', 'Workout']].map(([k, n]) => `<button class="${P.mode === k ? 'on' : ''}" data-m="${k}">${n}</button>`).join('')}</div>
    ${control()}
  </section>
  <footer class="pfoot">
    ${R.state === 'run' ? `<button class="btn ghost" id="pPause">Pause</button>${testOn() ? '<button class="btn" id="pTestEnd">End test</button>' : `<button class="btn ghost" id="pLap">Lap</button>${P.mode === 'work' && !R.wDone ? '<button class="btn ghost" id="pNext">Next step</button>' : ''}`}`
      : `<button class="btn" id="pStart"${needTrainer() && (trainer.busy || !bleOk) ? ' disabled' : ''}>${startLabel()}</button>${R.state === 'pause' && testOn() && R.tOk === P.workout ? '<button class="btn ghost" id="pTestEnd">End test</button>' : ''}${R.state === 'pause' ? '<button class="btn ghost" id="pEnd">Finish</button>' : ''}`}
  </footer>
  <div class="pflash" id="pflash"></div>`;
  wire(); paint(); fitRO.disconnect(); fitRO.observe($('.ptiles'));
}
// portrait: the tile rows fill the free height exactly; when not all fit, they shrink to whole rows that scroll (no half-cut row, no empty band)
const fitRO = new ResizeObserver(() => fitTiles());
function fitTiles() {
  const t = $('.ptiles'); if (!t) return; if (!matchMedia('(orientation: portrait)').matches) return void (t.style.gridAutoRows = '');
  const cs = getComputedStyle(t), g = parseFloat(cs.rowGap) || 8, n = Math.ceil(t.children.length / cs.gridTemplateColumns.split(' ').length), H = t.clientHeight, fit = Math.max(1, Math.min(n, Math.floor((H + g) / (58 + g))));
  t.style.gridAutoRows = Math.floor((H - (fit - 1) * g) / fit) + 'px';
}

function wire() {
  const on = (id, f) => { const x = $(id); if (x) x.onclick = f; };
  // the message comes AFTER render(): render rebuilds the page and would wipe it (Freddy 16.11.: "der Button reagiert gar nicht" on the iPhone)
  $('#pTr').onclick = () => trainer.connected ? sensorsSheet() : hookTrainer(); // connected: it no longer shows in the browser's list
  $('#pSens').onclick = sensorsSheet; on('#fTr', hookTrainer); on('#fWork', workoutSheet);
  const strap = async () => { let err = ''; try { hrStrap.closing = false; await hrStrap.connect(); } catch (e) { err = hrStrap.connected ? '' : chooserHint(e, 'strap'); } render(); if (err) flash(err, 9000); }; on('#fHr', strap);
  el.querySelectorAll('[data-sh]').forEach(b => b.onclick = () => shift(+b.dataset.sh));
  $('#pSetBtn').onclick = settingsSheet;
  el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => setMode(b.dataset.m));
  el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
    const d = +b.dataset.d;
    if (P.mode === 'erg') P.erg = Math.max(0, Math.min(2000, P.erg + d)); else { const g = Math.max(-10, Math.min(20, Math.round((gradeNow() + d) * 2) / 2)); if (P.mode === 'work') R.fGrade = g; else P.grade = g; }
    $('#pSet b').textContent = P.mode === 'erg' ? P.erg : fmtNum(gradeNow(), 1); applyTrainer(); saveSettings();
  });
  el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { R.intensity = Math.max(50, Math.min(150, R.intensity + +b.dataset.i)); $('#pInt b').textContent = R.intensity + ' %'; applyTrainer(); });
  on('#tMax', () => openNumbers({ onSaved: takeNumbers })); el.querySelectorAll('[data-tb]').forEach(b => b.onclick = () => { R.base = Math.max(60, Math.min(600, base() + +b.dataset.tb)); render(); }); guessBase();
  el.querySelectorAll('[data-wa]').forEach(b => b.onclick = () => tune(+b.dataset.wa));
  const set = $('#pSet'); if (set) set.onclick = () => numberSheet();
  const wa = $('#pWAdapt'); if (wa) wa.onclick = () => editWorkout(); const wn = $('#pWNew'); if (wn) wn.onclick = () => editWorkout('new');
  const ws = $('#pWork'); if (ws) ws.onchange = () => pickWorkout(ws.value);
  el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { if (Date.now() - swiped > 400) tileSheet(+b.dataset.t); });
  el.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => goPage(+b.dataset.pg - P.page));
  el.querySelectorAll('[data-z]').forEach(b => b.onclick = () => zoom(+b.dataset.z)); { const e = $('#pEdit'); if (e) e.onclick = () => bigSheet(); }
  const pp = $('#pPages'); if (pp) { let x0 = null, y0 = 0; // swipe left / right: next / previous screen
    pp.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    pp.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null; if (Math.abs(dx) > 55 && Math.abs(dx) > 1.6 * Math.abs(dy)) { swiped = Date.now(); goPage(dx < 0 ? 1 : -1); } }, { passive: true }); }
  $('#pBig').onclick = () => { if (Date.now() - swiped > 400 && R.state !== 'run') bigSheet(); }; // while riding only the Edit key opens the editor
  on('#pStart', () => noHeart() && !hrStrap.connected && !(easy() && !maxHrOf(S)) ? strap() : start()); on('#pPause', pause); on('#pLap', lap); on('#pNext', wNext); on('#pEnd', endSheet); on('#pTestEnd', askEndTest);
}

/** the workout editor: adjust the chosen one, or from = 'new' */
async function editWorkout(from) { const cur = work();
  if (!from && cur?.mine) { // a Training-tab workout (Pro mode, settings.myWorkouts) keeps its own editor
    const t = await import('./training.js'), own = (S.myWorkouts || []).find(d => d.id === cur.id); const res = own ? await t.editorModal(own, ftp()) : null;
    if (!res) return; const list = (S.myWorkouts || []).filter(d => d.id !== (res.del || res.id)); if (!res.del) list.unshift(res);
    S.myWorkouts = list; setMyWorkouts(list); P.workout = res.del ? allWorkouts()[0]?.id || '' : res.id; R.wT = 0; R.run = runInit(); R.wDone = false; R.test = null; R.freeS0 = null; R.wLog = null; R.base = 0; R.stages = []; await saveSettings(); render(); applyTrainer(); return; }
  // everything else in the workout builder (js/myworkouts-ui.js): your own to edit, a standard one as the start of a new one, or a new one
  const [ui, mw, store] = await Promise.all([import('./myworkouts-ui.js'), import('./myworkouts.js'), import('./myworkouts-store.js')]);
  const mine = !from && cur?.personal ? store.personalById(cur.id) : null;
  const res = await ui.openEditor({ draft: mine || (from !== 'new' && cur ? mw.fromBuiltin2(cur) : mw.newWorkout2()), saved: !!mine, ftp: ftp(), hrMax: S.hrMax || 0 });
  if (!res) return; P.mode = 'work'; P.workout = res.saved ? res.saved.id : allWorkouts()[0]?.id || ''; R.wT = 0; R.run = runInit(); R.wDone = false; R.test = null; R.freeS0 = null; R.wLog = null; R.base = 0; R.stages = []; await saveSettings(); render(); applyTrainer(); }

let swiped = 0;
function paint() {
  if (R.state === 'done' || !$('#pPow')) return;
  const w = shown(), z = zoneOf(w), t = targetW();
  const bigK = pg().big, bigV = bigK === 'pow' ? (noData() ? '–' : Math.round(w)) : M[bigK]?.v() ?? '–';
  if ($('#pPow').textContent !== String(bigV)) $('#pPow').textContent = bigV; $('#pPow').classList.toggle('nd', bigV === '–');
  $('#pTarget').textContent = (bigK === 'pow' || noData() ? '' : `${Math.round(w)} W · `) + (t != null ? `Target ${t} W` : P.mode === 'grade' || freeNow() ? `Grade ${fmtNum(gradeNow(), 1)} %` : ''); // power stays in sight on every screen
  { const c = $('#pClock'), t = M.clock.v(); if (c && c.textContent !== t) c.textContent = t; }
  $('#pZone').textContent = noData() ? '' : `${z[1]} · ${Math.round(w / ftp() * 100)} % FTP`;
  $('#pZbar').style.cssText = `width:${Math.min(100, w / ftp() / 1.5 * 100)}%;background:${z[2]}`;
  $('#pBig').style.setProperty('--z', z[2]);
  if (t !== paint.t) { paint.t = t; paint.at = performance.now(); } // red frame only once the trainer had time to reach a new target
  $('#pBig').classList.toggle('off', t != null && performance.now() - paint.at > 8000 && Math.abs(w - t) > Math.max(15, t * .08) && R.state === 'run');
  el.querySelectorAll('[data-k]').forEach(b => { const v = M[b.dataset.k]?.v(); if (b.textContent !== String(v)) b.textContent = v; });
  const a = wAt();
  if (a && $('#pStep')) {
    const ei = a.done ? null : endInfo(a.step, R.run, wSample()), ti = a.done ? null : tgtInfo(a.step.tgt, wSample(), { hrMax: S.hrMax }), t2 = a.done ? null : tgtInfo(a.step.tgt2, wSample(), { hrMax: S.hrMax });
    const band = t => t ? ` · <span class="ptgt ${t.state || ''}">${esc(t.text)}${t.val != null ? ` · ${t.val} ${esc(t.unit)}` : ''}</span>` : '';
    $('#pStep').innerHTML = a.done ? 'Workout done' : `<b>${esc(a.step.label || '')}</b> · ${ei ? (ei.kind === 'lap' ? 'press <b>Lap</b> or <b>Next step</b> when done' : `${esc(ei.text)} ${esc(ei.sub)}`) : `${fmtTime(a.left)} left`}${band(ti)}${band(t2)}${a.step.note ? `<br><small>${esc(a.step.note)}</small>` : ''}${a.next ? ` · then ${a.next.free ? 'your own pace' : `${isTest() ? a.nextTarget : tunedTarget(a.next, Math.round(a.nextTarget * R.intensity / 100), R.wAdj)} W`}` : ''}`;
    const w0 = work(); if (w0 && R.state === 'run') $('#pWsvg').innerHTML = workoutSVG(wView(), R.wT, 40, R.wAdj, ftp());
  }
  $('#pSens')?.classList.toggle('on', sensOn());
}

// ---------------- sheets ----------------
function sheet(html) {
  const s = document.createElement('div'); s.className = 'psheet'; s.innerHTML = `<div class="psheetin">${html}</div>`;
  s.onclick = e => { if (e.target === s) s.remove(); };
  document.body.append(s); return s;
}
function numberSheet() {
  const erg = P.mode === 'erg';
  const s = sheet(`<div class="label">${erg ? 'Target power' : 'Grade'}</div>
    <input id="pNum" type="number" inputmode="decimal" value="${erg ? P.erg : P.grade}" step="${erg ? 5 : 0.5}">
    ${erg ? `<div class="pquick">${[50, 65, 75, 90, 100, 105, 120].map(p => `<button data-p="${p}">${p} %<small>${Math.round(ftp() * p / 100)} W</small></button>`).join('')}</div>` : ''}
    <div class="pfoot"><button class="btn ghost" id="pNo">Cancel</button><button class="btn" id="pOk">OK</button></div>`);
  const inp = $('#pNum', s); setTimeout(() => { inp.focus(); inp.select(); }, 50);
  const ok = v => { if (Number.isFinite(v)) { if (erg) P.erg = Math.max(0, Math.min(2000, Math.round(v))); else P.grade = Math.max(-10, Math.min(20, v)); saveSettings(); applyTrainer(); } s.remove(); render(); };
  s.querySelectorAll('[data-p]').forEach(b => b.onclick = () => ok(ftp() * b.dataset.p / 100));
  $('#pOk', s).onclick = () => ok(parseFloat(inp.value.replace(',', '.')));
  inp.onkeydown = e => { if (e.key === 'Enter') $('#pOk', s).click(); };
  $('#pNo', s).onclick = () => s.remove();
}
function tileSheet(i) {
  const s = sheet(`<div class="label">Field ${i + 1}: choose value</div><div class="ppick">${Object.entries(M).map(([k, m]) => `<button data-k2="${k}" class="${P.tiles[i] === k ? 'on' : ''}">${m.l}</button>`).join('')}</div>`);
  s.querySelectorAll('[data-k2]').forEach(b => b.onclick = () => { pg().tiles[i] = b.dataset.k2; saveSettings(); s.remove(); render(); });
}
/** the screen editor: the big value, the fields in their order (first = stays longest when you zoom in), move, add and remove
 *  fields and screens. Everything a Wahoo's page setup does, but on the device itself. */
function bigSheet(pickFor = null) {
  const g = pg(), n = P.pages.length, name = k => M[k]?.l || k;
  const save = () => { g.show = Math.min(g.show, g.tiles.length); fixPages(); saveSettings(); render(); };
  const picker = (title, cur, cb) => { const s2 = sheet(`<div class="label">${title}</div><div class="ppick">${Object.entries(M).map(([k, m]) => `<button data-kp="${k}" class="${cur === k ? 'on' : ''}">${m.l}</button>`).join('')}</div>`);
    s2.querySelectorAll('[data-kp]').forEach(b => b.onclick = () => { s2.remove(); cb(b.dataset.kp); }); };
  const s = sheet(`<div class="pedhead"><button class="btn ghost ksmall" id="edL" ${P.page <= 0 ? 'disabled' : ''} aria-label="Move this screen left">◀</button><div class="label">Screen ${P.page + 1} of ${n}</div><button class="btn ghost ksmall" id="edR" ${P.page >= n - 1 ? 'disabled' : ''} aria-label="Move this screen right">▶</button></div>
    <button class="pedrow big" id="edBig"><small>Big value</small><b>${esc(name(g.big))}</b><i>Change</i></button>
    <div class="label" style="margin:12px 0 6px">Fields · in order of importance · ${g.show} of ${g.tiles.length} shown</div>
    <div class="pedlist">${g.tiles.map((k, i) => `<div class="pedrow${i >= g.show ? ' hid' : ''}" data-i="${i}"><small>${i + 1}</small><button class="pedname" data-ch="${i}">${esc(name(k))}</button>
      <button data-up="${i}" ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button data-dn="${i}" ${i < g.tiles.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button><button data-rm="${i}" aria-label="Remove">✕</button></div>`).join('')}</div>
    <div class="pfoot"><button class="btn ghost" id="edAdd" ${g.tiles.length >= 12 ? 'disabled' : ''}>+ Field</button><button class="btn ghost" id="bgAdd" ${n >= 6 ? 'disabled' : ''}>+ Screen</button><button class="btn ghost" id="bgDel" ${n <= 1 ? 'disabled' : ''}>Remove screen</button></div>
    <p class="phint">Swipe left or right on the numbers to change screens. − and + next to the dots zoom: fewer fields, bigger numbers. Fields further down hide first.</p>
    <div class="pfoot"><button class="btn" id="edOk">Done</button></div>`);
  const again = () => { save(); s.remove(); bigSheet(); };
  const swap = (i, j) => { [g.tiles[i], g.tiles[j]] = [g.tiles[j], g.tiles[i]]; again(); };
  s.querySelectorAll('[data-up]').forEach(b => b.onclick = () => swap(+b.dataset.up, +b.dataset.up - 1));
  s.querySelectorAll('[data-dn]').forEach(b => b.onclick = () => swap(+b.dataset.dn, +b.dataset.dn + 1));
  s.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { g.tiles.splice(+b.dataset.rm, 1); again(); });
  s.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => picker(`Field ${+b.dataset.ch + 1}`, g.tiles[+b.dataset.ch], k => { g.tiles[+b.dataset.ch] = k; again(); }));
  $('#edBig', s).onclick = () => picker('Big value', g.big, k => { g.big = k; again(); });
  $('#edAdd', s).onclick = () => picker('New field', null, k => { g.tiles.push(k); g.show = zoomFit(12, g.tiles.length); again(); });
  const move = d => { const i = P.page, j = i + d; [P.pages[i], P.pages[j]] = [P.pages[j], P.pages[i]]; P.page = j; again(); };
  $('#edL', s).onclick = () => move(-1); $('#edR', s).onclick = () => move(1);
  $('#bgAdd', s).onclick = () => { P.pages.splice(P.page + 1, 0, { big: 'cad', tiles: ['pow', 'hr', 'time', 'dist'], show: 4 }); P.page++; again(); };
  $('#bgDel', s).onclick = () => { P.pages.splice(P.page, 1); P.page = Math.max(0, P.page - 1); again(); };
  $('#edOk', s).onclick = () => { save(); s.remove(); };
}
function settingsSheet() {
  const s = sheet(`<div class="label">Settings</div>
    <button type="button" class="psens pnums" id="sNum"><div><b>My numbers</b><small>FTP ${S.ftp || '–'} W · max HR ${S.hrMax || '–'} · ${fmtNum(S.riderKg, 1)} kg</small></div><i>›</i></button>
    <label class="prow">Smooth power<select id="sSm">${[1, 3, 5, 10].map(n => `<option value="${n}" ${P.smooth === n ? 'selected' : ''}>${n} s</option>`).join('')}</select></label>
    <label class="prow">Auto-Pause<input id="sAp" type="checkbox" class="toggle" ${P.autoPause ? 'checked' : ''}></label>
    <label class="prow">Virtual gears<input id="sVg" type="checkbox" class="toggle" ${VG() ? 'checked' : ''}></label>
    <label class="prow pwide" id="sRgRow" ${VG() ? '' : 'hidden'}>Gear on the bike<select id="sRg">${bikeGears().map(([v, l]) => `<option value="${v}" ${v === curGear() ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <p class="phint">One sprocket (Zwift Cog: big ring × ${COG_TEETH}) or a bike left in one gear: − / + or a Zwift Click shift like real gears. Grade mode only, ERG holds the watts.</p>
    <button class="btn ghost small" id="sReset" style="margin-top:6px">Reset screens and fields</button>
    <div class="pfoot"><button class="btn" id="sOk">Done</button></div>`);
  $('#sNum', s).onclick = () => { s.remove(); openNumbers({ riding: R.state !== 'ready', onSaved: takeNumbers }); };
  $('#sVg', s).onchange = e => { $('#sRgRow', s).hidden = !e.target.checked; };
  $('#sReset', s).onclick = () => { P.tiles = ['cad', 'hr', 'time', 'dist', 'speed', 'avg', 'np', 'kj', 'lapTime', 'lapAvg', 'max', 'tss']; P.pages = null; P.page = 0; fixPages(); };
  $('#sOk', s).onclick = () => {
    P.smooth = +$('#sSm', s).value; P.autoPause = $('#sAp', s).checked;
    S.shiftMode = $('#sVg', s).checked ? 'virtual' : 'real';
    const rg = $('#sRg', s).value; if (rg !== curGear()) { S.realGear = rg; G = gearSet(S); }
    saveSettings(); s.remove(); render(); applyTrainer();
  };
}
/** the fixed gear on the bike for virtual shifting: every ring × cog (plus the Cog's 14), as "50x14" like the 3D ride stores it */
const curGear = () => { const g = parseGear(S.realGear); return `${g.f}x${g.r}`; };
function bikeGears() {
  const rings = (parseRings(S.chainrings) || [50, 34]).sort((a, b) => b - a), cass = CASSETTES[S.cassette] || CASSETTES['11-34'];
  const cogs = [...new Set([...cass, COG_TEETH])].sort((a, b) => a - b), out = rings.flatMap(f => cogs.map(r => [`${f}x${r}`, `${f}×${r}${r === COG_TEETH ? ' · Cog' : ''}`]));
  if (!out.some(o => o[0] === curGear())) out.unshift([curGear(), curGear().replace('x', '×')]);
  return out;
}

// ---------------- sensors: trainer, heart rate strap, Zwift Click (Bluetooth lives as long as this page) ----------------
const CLICK_ID = 'rf_click';
const sensOn = () => hrStrap.connected || click.connected;
async function connectTrainer() {
  try { await trainer.connect(); trainer.setSim({ riderKg: S.riderKg, bikeKg: S.bikeKg, crr: .004, cw: .51 }); applyTrainer(); return ''; }
  catch (e) { return trainer.connected ? '' : chooserHint(e); } // it may have come back by itself behind the list
}
async function hookTrainer() { if (DEMO || trainer.busy || trainer.connected) return; const err = await connectTrainer(); if (R.state !== 'done') render(); if (err) flash(err, 9000); }
function clickLine() {
  const c = click, s = c.status;
  if (s === 'on') return `${esc(c.name)} · connected${c.battery != null ? ` · battery ${c.battery}&nbsp;%` : ''}${c.locked ? ' · locked: open the Zwift app' : ''}`;
  return { connecting: 'Connecting …', reconnecting: 'Connection lost, reconnecting …', lost: 'Connection lost. Wake it up and connect again.' }[s] || 'Not connected';
}
let sensDraw = null;
function sensorsSheet() {
  const s = sheet(''), box = $('.psheetin', s), ok = Trainer.supported(); let err = '';
  const row = (id, name, st, on, busy) => `<div class="psens"><div><b>${name}</b><small>${st}</small></div><button class="btn ${on ? 'ghost ' : ''}psm" id="${id}" ${ok && !DEMO && !busy ? '' : 'disabled'}>${on ? 'Disconnect' : 'Connect'}</button></div>`;
  const go = async (f, kind) => { err = ''; try { await f(); } catch (e) { err = chooserHint(e, kind); } render(); sensDraw?.(); };
  (sensDraw = () => {
    if (!s.isConnected) return void (sensDraw = null);
    box.innerHTML = `<div class="label">Sensors</div>${ok ? '' : `<p class="phint">${BT_HELP}</p>`}
      ${row('sTr', 'Smart trainer', trainer.connected ? `${esc(trainerName(trainer.device?.name))} · connected` : trainer.busy ? 'Connecting …' : trainer.rejoining ? 'Reconnecting …' : 'Not connected', trainer.connected, trainer.busy)}
      ${row('sHr', 'Heart rate strap', hrStrap.connected ? `${esc(hrStrap.device?.name || 'Strap')} · connected${hrStrap.battery != null ? ` · battery ${hrStrap.battery}&nbsp;%` : ''}` : hrStrap.busy ? 'Connecting …' : 'Not connected', hrStrap.connected, hrStrap.busy)}
      ${row('sClk', 'Zwift Click', clickLine(), !!click.device)}
      ${err ? `<p class="phint perr">${esc(err)}</p>` : ''}
      <p class="phint">Zwift Click: + harder, − easier (virtual gears in Grade mode). Click v2: open it in the Zwift app once a day, or it drops after a minute.</p>
      <p class="phint">Connections belong to this page and end when you leave it.</p>
      <div class="pfoot"><button class="btn ghost" id="sDone">Done</button></div>`;
    $('#sTr', s).onclick = () => trainer.connected ? (trainer.disconnect(), render(), sensDraw?.()) : go(async () => { const e = await connectTrainer(); if (e) throw new Error(e); });
    $('#sHr', s).onclick = () => hrStrap.connected ? (hrStrap.disconnect(), render(), sensDraw?.()) : go(() => { hrStrap.closing = false; return hrStrap.connect(); }, 'strap');
    $('#sClk', s).onclick = () => { if (!click.device) return go(() => click.connect().catch(e => { if (e?.name !== 'NotFoundError') throw e; })); click.disconnect(); try { localStorage.removeItem(CLICK_ID); } catch {} };
    $('#sDone', s).onclick = () => { s.remove(); sensDraw = null; };
  })();
}
click.on('state', c => {
  if (c.status === 'on' && c.device?.id) try { localStorage.setItem(CLICK_ID, c.device.id); } catch {} // for the silent reconnect next time
  if (c.locked && !click._said) { click._said = true; flash('Zwift Click is locked: open it in the Zwift app once, then connect again.', 6000); }
  $('#pSens')?.classList.toggle('on', sensOn()); sensDraw?.();
});
click.on('shift', d => { if (R.state !== 'done') shift(d, 'click'); });
/** the Click from last time, without the chooser where the browser allows it (Chrome getDevices; not Bluefy): never throws */
async function clickResume() {
  try {
    const id = localStorage.getItem(CLICK_ID), bt = navigator.bluetooth;
    if (!id || click.device || typeof bt?.getDevices !== 'function') return;
    const d = (await bt.getDevices()).find(x => x.id === id);
    if (d && await click.resume(d)) flash(`${click.name} connected · + / − shift`, 2500);
  } catch {}
}
function endSheet() {
  const own = testOn() && testNow(), had = !!own?.w; if (had) R.test = { ...own, old: S.ftp || 0 }; // finished inside a test that is long enough: its result here
  const rec = record(), rows = [['Time', fmtTime(rec.duration)], ['Distance', fmtNum(rec.distance / 1000, 2) + ' km'], ['Avg power', rec.avgPower + ' W'], ['NP', rec.np + ' W'],
    ['Max', rec.maxPower + ' W'], ['Work', rec.kj + ' kJ'], ['TSS', M.tss.v()], ['IF', M.if.v()], ['Avg HR', avgHr() || '–'], ['Max HR', R.hrMax || '–']];
  const s = sheet(`<div class="label">Finish ride</div><h2 class="display" style="font-size:34px;margin:8px 0 14px">${esc(watchTitle(rec) || rec.workout)}</h2>
    ${R.test?.w ? `<div class="tbox">${testHTML()}</div>` : ''}<div class="psum">${rows.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div>
    ${rec.laps ? `<div class="label" style="margin:14px 0 6px">Laps</div><div class="plaps">${rec.laps.map((l, i) => `<div><span>${i + 1}</span><span>${fmtTime(l.t)}</span><span>${fmtNum(l.d / 1000, 2)} km</span><b>${l.w} W</b></div>`).join('')}</div>` : ''}
    <div id="eStv"></div><div class="pfoot col"><button class="btn" id="eSave">Save</button>
      <button class="btn ghost" id="eBack">Resume</button><button class="btn danger" id="eDrop">Discard</button></div>`);
  const save = async () => { R.state = 'done'; trainer.setPower(null); dropDraft(); await db.put('rides', rec).catch(() => {}); import('./account.js').then(a => a.pushRide?.(rec)).catch(() => {}); };
  if (R.test?.w) wireTest(s, { onDone: () => { Object.assign(rec, testRec()); $('.tbox', s).innerHTML = testHTML(); } });
  const resume = () => { s.remove(); if (had && !R.test?.applied) { R.test = null; render(); } }; s.onclick = e => { if (e.target === s) resume(); };
  $('#eBack', s).onclick = resume;
  $('#eDrop', s).onclick = async () => { if (!confirm('Really discard this ride?')) return; R.state = 'done'; trainer.setPower(null); await dropDraft(); location.href = './pure.html' + location.search; };
  const up = stravaChoice($('#eStv', s), S);
  $('#eSave', s).onclick = async e => { e.target.disabled = true; const go = up(); await save(); s.remove(); doneScreen(rec);
    if (go) uploadSaved(rec, watchTitle(rec) || rec.workout, null, t => { const l = $('#pStv', el); if (l) l.textContent = t; }); }; // without a workout: "Indoor ride · <avg> W", never an ERG target
}
const avgHr = () => { const h = R.samples.map(x => x[5]).filter(Boolean); return h.length ? Math.round(h.reduce((a, b) => a + b, 0) / h.length) : 0; };
function doneScreen(rec) {
  el.innerHTML = `<header class="ptop"><a class="pback" href="${appHome()}">‹</a><div class="pbrand">RIDEFRAME <span>Indoor</span></div></header>
    <section class="pdone"><div class="label">Saved</div><h1 class="display">${fmtTime(rec.duration)}</h1>
    ${R.test?.w ? `<div class="tbox">${testHTML()}</div>` : ''}<p>${fmtNum(rec.distance / 1000, 1)} km · avg ${rec.avgPower} W · NP ${rec.np} W · ${rec.kj} kJ</p><p class="phint" id="pStv" role="status"></p><div id="pGain"></div>
    <div class="pfoot col"><a class="btn" href="./pure.html${location.search}">New ride</a><a class="btn ghost" href="${appHome()}">Back to app</a></div></section>`;
  if (R.test?.w) wireTest(el, { rec });
  import('./ridegain.js').then(m => m.mountGain($('#pGain', el), rec, S)).catch(() => {}); // best watts, week, fitness
}

// ---------------- data ----------------
trainer.addEventListener('data', e => { live.power = e.detail.power || 0; live.cad = e.detail.cadence || 0; if (!hrStrap.connected && e.detail.hr) { live.hr = e.detail.hr; live.hrAt = performance.now(); } });
trainer.addEventListener('status', () => { if (R.state !== 'done') render(); sensDraw?.(); });
trainer.addEventListener('link', () => { if (R.state !== 'done') render(); }); // dropped: it keeps reconnecting by itself (js/rejoin.js), the pill says so
hrStrap.addEventListener('hr', e => { live.hr = e.detail; live.hrAt = performance.now(); });
hrStrap.addEventListener('change', () => { if (!hrStrap.connected) live.hr = 0; if (freeReady()) render(); sensDraw?.(); });

let last = performance.now(), lastWall = Date.now(), bufAt = 0;
setInterval(() => {
  const now = performance.now(), wallNow = Date.now(), gap = (wallNow - lastWall) / 1000, dt = Math.min(1, (now - last) / 1000); last = now; lastWall = wallNow;
  // in the background (another app, screen locked) the browser slows or stops this timer: the ride goes on, so the time is
  // caught up from the clock (owner 19.11.: "dass die Zeit weiterläuft"), second by second with the watts last seen; after
  // 10 minutes without a sign of life only the elapsed time counts on
  if (gap > 2.5 && R.state === 'run') { const n = Math.min(4 * 3600, Math.floor(gap - dt)), held = live.power, cad = live.cad;
    for (let i = 0; i < n; i++) { if (i >= 600) { R.wall += n - i; break; } live.power = held; live.cad = cad; tick(1); }
    if (n > 5) flash(`Back: ${fmtTime(n)} in the background counted`); }
  if (trainer.connected && trainer.lastData && now - trainer.lastData > 3000) { live.power = 0; live.cad = 0; }
  if (!DEMO && live.hr && now - live.hrAt > 10000) live.hr = 0; // a strap that went quiet: no frozen number on screen or in the ride
  tick(dt);
  if (now - bufAt >= 1000) { bufAt = now; live.buf.push(live.power); if (live.buf.length > 10) live.buf.shift(); }
  forgotTick(dt);
  if (R.state === 'run') applyTrainer(); else { const b = $('#pStart'), t = startLabel(); if (b && b.textContent !== t) b.textContent = t; }
  if ((R.state === 'run' || R.state === 'pause') && now - draftAt > 10000) saveDraft();
  paint();
}, 250);
document.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || $('.psheet')) return;
  if (e.code === 'Space') { e.preventDefault(); R.state === 'run' ? pause() : R.state !== 'done' && start(); }
  else if (e.key === 'l' || e.key === 'L') lap();
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); goPage(e.key === 'ArrowRight' ? 1 : -1); } // laptop: the screens you swipe on the phone
  else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && P.mode === 'work' && !freeNow()) { e.preventDefault(); tune((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 1 : 5)); } // workout: interval watts, Shift 1 W
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') el.querySelector(`[data-d="${e.key === 'ArrowUp' ? (P.mode === 'erg' ? 5 : 0.5) : (P.mode === 'erg' ? -5 : -0.5)}"]`)?.click();
  else if ('qQ,-'.includes(e.key) || e.key === 'PageDown') { e.preventDefault(); shift(-1); } // as in the 3D ride; PageUp/Down: presenters and media remotes
  else if ('eE.+='.includes(e.key) || e.key === 'PageUp') { e.preventDefault(); shift(1); }
});

await loadSettings();
render();
syncNumbers().then(st => { if (st && R.state === 'ready') takeNumbers(st); }).catch(() => {}); // FTP, heart rate and weight as last set on any device
const draft = await db.kvGet('pureDraft').catch(() => null);
if (draft?.samples?.length && Date.now() - draft.savedAt < 12 * 3600e3) {
  const s = sheet(`<div class="label">Unfinished ride</div><h2 class="display" style="font-size:26px;margin:8px 0">${fmtNum(draft.d / 1000, 2)} km · ${fmtTime(draft.moving)}</h2>
    <p class="hint">The last ride was not finished (page reloaded or closed).</p>
    <div class="pfoot col"><button class="btn" id="rGo">Resume ride</button><button class="btn danger" id="rDrop">Discard</button></div>`);
  $('#rGo', s).onclick = () => { const { savedAt, ...r } = draft; Object.assign(R, r, { state: 'pause' }); s.remove(); start(); };
  $('#rDrop', s).onclick = () => { dropDraft(); s.remove(); };
} else { if (draft) dropDraft(); if (DEMO && params.has('run')) start(); if (location.hash === '#sensors') sensorsSheet(); } // handy.html settings → Devices
// ---------------- gamepad (owner 18.11.: the pad must work here too, like in the 3D ride) ----------------
// L / R and D-pad ↑ ↓: ERG ±5 W, Grade: L / R shift, D-pad ±0.5 %, workout target ±1 W · L2 / R2: ±25 W, ±1 %, ±5 W
// A or Start: start / pause · B: lap · Select: next mode (ERG, Grade, Workout). Pair the pad in the computer's Bluetooth settings.
let padWas = [], padSeen = false;
function padTick() {
  requestAnimationFrame(padTick);
  const pad = [...(navigator.getGamepads?.() || [])].find(Boolean) || virtualPad(); if (!pad) { padWas = []; return; }
  const now = padButtons(pad).map(Boolean), was = padWas, hit = i => now[i] && !was[i]; padWas = now;
  if (F.s?.isConnected && was.length) { if (hit(0) || hit(9) || hit(16)) $('#fgGo', F.s).click(); else if (hit(1)) $('#fgNo', F.s).click(); return; } // forgotten start: A / Start = start, B = not now
  if (!was.length || $('.psheet') || !now.some((v, i) => v && !was[i])) return;
  if (!padSeen) { padSeen = true; flash('Controller ready', 1500); }
  const d = k => el.querySelector(`[data-d="${k}"]`)?.click(), up = hit(5) || hit(12), dn = hit(4) || hit(13), big = hit(7) ? 1 : hit(6) ? -1 : 0;
  if (hit(0) || hit(9) || hit(16)) R.state === 'run' ? pause() : R.state !== 'done' && start();
  else if (hit(1)) { if (R.state === 'run') lap(); }
  else if (hit(8)) setMode({ erg: 'grade', grade: 'work', work: 'erg' }[P.mode] || 'erg');
  else if (freeNow()) { if (hit(4) || hit(5)) shift(hit(5) ? 1 : -1); else if (up || dn) d(up ? 0.5 : -0.5); }
  else if (P.mode === 'work') { if (up || dn) tune(up ? 1 : -1); else if (big) tune(big * 5); }
  else if (P.mode === 'erg') { if (up || dn) d(up ? 5 : -5); else if (big) d(big * 25); }
  else if (P.mode === 'grade') { if (hit(4) || hit(5)) shift(hit(5) ? 1 : -1); else if (up || dn) d(up ? 0.5 : -0.5); else if (big) d(big); }
}
requestAnimationFrame(padTick);
if (params.has('pick') && !DEMO && R.state === 'ready' && !$('.psheet')) workoutSheet(); // "Ride a workout" on the start page
// ---------------- the phone next to the laptop (js/remote.js): its display and keys work here like in the 3D ride ----------------
remotePage({
  snap() {
    if (R.state === 'done') return { scr: 'finished' };
    const a = wAt(), wo = P.mode === 'work' && !R.wDone && !!a && !a.done, t = targetW();
    const d = Object.fromEntries(['pow', 'hr', 'cad', 'speed', 'dist', 'time', 'avg', 'kj'].map(k => [k, String(k === 'pow' ? M.pow.v() : M[k].v())])); if (P.mode === 'grade' || freeNow()) d.grade = fmtNum(gradeNow(), 1);
    const s = { scr: R.state === 'run' ? 'ride' : 'paused', pure: true, pow: d.pow, spd: d.speed, mode: P.mode === 'erg' ? 'erg' : 'pure', d };
    if (R.state !== 'run') Object.assign(s, { title: R.state === 'ready' ? 'Ready' : 'Paused', menu: [], start: R.state === 'ready' });
    if (t != null) s.tgt = String(t);
    if (wo) { const ei = endInfo(a.step, R.run, wSample()); Object.assign(s, { wo: true, step: a.step.label || 'Block', of: '', tgt: t != null ? String(t) : '–', left: ei ? ei.text : fmtTime(a.left), next: a.next ? a.next.label || (a.next.free ? 'Your own pace' : `${tunedTarget(a.next, Math.round(a.nextTarget * R.intensity / 100), R.wAdj)} W`) : 'Finish', adj: fmtAdj(R.wAdj) }); }
    return s;
  },
  cmd(n) { if (n === 'pause') { if (R.state === 'run') pause(); else if (R.state !== 'done') start(); } else if (n === 'lap') lap(); else if (n === 'wnext') wNext(); },
});
if (matchMedia('(pointer: fine)').matches && !globalThis.Capacitor) initRemote({ settings: S }); // the laptop only: a phone here is no computer to control
clickResume();
syncTrainers().then(ch => { if (ch && R.state !== 'done') render(); }); // the trainers' names of the account
/** trainer and strap of the last ride, without the chooser (Chrome getDevices), as on the start page */
(async () => { if (DEMO) return; const list = await knownDevices(), tr = rememberedDevice('trainer'), hr = rememberedDevice('hr');
  const td = tr && !tr.pm && !trainer.device && list.find(d => d.id === tr.id), hd = hr && !hrStrap.device && list.find(d => d.id === hr.id);
  if (td) trainer.use(td, 6).then(ok => { if (ok) { trainer.setSim({ riderKg: S.riderKg, bikeKg: S.bikeKg, crr: .004, cw: .51 }); if (R.state === 'run') applyTrainer(); } }).catch(() => {});
  if (hd) hrStrap.use(hd, 6).catch(() => {});
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
