// RIDEFRAME on a Garmin watch: the whole state machine, no DOM, no network (17.11. strength, 18.11. start menu, run / ride /
// other sports, workouts). The browser preview (watch.html, js/watchsim.js) draws it, and garmin/source/Flow.mc is the same
// machine in Monkey C, one function per function. Time is in seconds (Monkey C numbers are 32 bit, Unix ms would not fit).
// Outputs the drawing layer drains: F.cues = vibrations ('set', 'pr', 'rest', 'done', 'start', 'stop', 'lap', 'seg', 'error'),
// F.out = requests ('send', 'pair', 'setup', 'exit', 'saveAct', 'tpl', 'keep' = store the setup: a finished session changed last time's sets).
// 23.11. (after the first fenix 8 run): START steps kg -> reps -> logs, DONE logs, START held switches; BACK set / rest -> list ->
// END (Keep / Finish / Discard); one Strength list (Exercises + workouts); paged summary with heart rate; "Save as workout?".
// Screens: HOME (start menu) -> SMODE (Exercises or a saved workout; 24.11.: no START ready screen any more) -> PICK <-> SET <-> REST -> SUM -> SAVEQ -> HOME;
// 23.11. (Freddy on his fenix 8): BACK goes back (SET / REST -> PICK -> END with sets logged), touch everywhere, the summary, save as workout.
// HOME -> MORE (other sports) -> READY; HOME -> READY (run / ride) -> REC (data pages, route page) <-> PAUSE -> RSUM.
// 1.13.2 (the owner: "I cannot stop, I pressed every button"): one PAUSE screen in every mode (run, ride, more, the trainer, strength):
// START stops the recording and opens a list Resume / Save / Discard (Discard asks once: Keep / Discard); no hold to finish, no ride menu.
// 19.11.: READY (run / ride) -> RPICK (UP / DOWN or a tap on the route line): None or a route sent from the phone
// (GET /api/watch/routes; out 'routes' asks for the list, out 'route' for one route, setRoutes / setRoute answer).
// 23.11. (second priority after strength): HOME -> TSCAN (find / connect the indoor trainer, js/watchtrainer.js) -> TREC (ERG: target, + / -,
// power, cadence, heart rate; 28.11.: the pages of tPages, UP / DOWN page) <-> PAUSE (1.13.2: START; the ride menu TEND is gone) -> TSUM. Out 'trainer' keeps the trainer's
// name and the last target, 'saveAct' with sum.sp 'trainer' saves the ride (F.tbody = the upload).
// 1.12. DESIGN STEP (js twin first, garmin/source not yet): HOME's first row "Today" (F.today, the plan's workout, or F.sug, up to two
// suggestions; setToday) -> TODAY (START = the workout, the rows = a suggestion) -> its sport's start; a trainer workout goes TSCAN -> THR
// -> the ride, past the chooser. The outdoor ride: HOME -> PSCAN (the power meter, F.pm a second link of js/watchtrainer.js, SKIP) -> THR
// (F.hrTo 'ready') -> READY -> REC with the new pages (js/watchfields.js RIDE_PAGES: lap fields, gradient, batteries, the fuel reminder with
// its banner F.fuel, the lap page for LAP_SECS after a lap). TSCAN got a SKIP too (a ride without a trainer, F.tnone).
import { compact, defaults, FIELDS, TOP, FUEL_DEF, LAY_VER, labelOf } from './watchfields.js';
/** 1.12.2: the twin draws what the next watch app draws (6 fields, the map screen, swim): the config in that version's form */
export const NEXT_VER = LAY_VER.join('.');
import { newLink, scan as tScan, connect as tConnect, stop as tStop, setTarget, bleEv, linkTick, live, hasCad, shown, newRide, nextTarget, nextStep, newBlock, rideSec, rideSum, rideBody, W_START, W_MIN, W_MAX, W_PAUSE,
  newWk, wkAt, wkTarget, wkTune, nextBy, wkLeft, wkEasy, wkFallback, WK_FB_ID, wkRec, wkClose, rideReport, hrZones, wkSkip, wkDur, calOn, calStart } from './watchtrainer.js';
export const SCR = { HOME: 'home', START: 'start', SMODE: 'smode', PICK: 'pick', SET: 'set', REST: 'rest', MENU: 'menu', SUM: 'sum', PAIR: 'pair', GLANCE: 'glance',
  MORE: 'more', READY: 'ready', REC: 'rec', PAUSE: 'pause', RSUM: 'rsum', RPICK: 'rpick', END: 'end', SAVEQ: 'saveq', TSCAN: 'tscan', TREC: 'trec', TSUM: 'tsum', TPICK: 'tpick', THR: 'thr',
  TODAY: 'today', PSCAN: 'pscan', HIST: 'hist', HDET: 'hdet' };
export const KG_STEP = 2.5, KG_HOLD = 10, KG_MAX = 500, REPS_HOLD = 5, REPS_MAX = 100, SEC_STEP = 5, SEC_HOLD = 15, SEC_MAX = 600, REST_STEP = 15, PR_SECS = 3;
export const LAP_SECS = 5, SEG_SECS = 5, PAUSE_MS = .7; // the lap banner and the segment result seconds, auto pause below 0.7 m/s
/** 1.13.4 (the owner: auto pause resumed as soon as he moved his arm): it pauses below PAUSE_MS at once, but resumes only after RESUME_N samples
 *  in a row at RESUME_MS or more (hysteresis: a 1-2 s blip of the speed while standing does not resume; riding resumes within RESUME_N s).
 *  1.13.4: no auto lap any more (the owner: "die automatische Lap-Funktion soll raus"), laps only by BACK */
export const RESUME_MS = 1.5, RESUME_N = 3;
export const MENU = { EX: 'Change exercise', SKIP: 'Skip exercise', UNDO: 'Undo last set', FIN: 'Finish', PAUSE: 'Pause', SYNC: 'Sync now', PAIR: 'Pair with phone', HIST: 'History',
  CONN: 'Connected', REPAIR: 'Pair again' }; // 1.14.0: paired, the menu says so (CONN, the account's name as its sub line), Pair again below Sync now
export const HOME = { run: 'Run', ride: 'Ride', trainer: 'Indoor trainer', kraft: 'Strength', more: 'More' };
/** 1.13.2: the ride menu (TEND: Back to ride, +5 W, -5 W, Finish & save, Discard) is gone: START opens the pause screen (PAUSE_ROWS) like
 *  every other recording, the watts change on the target page only (its - / + zones, UP / DOWN held) */
/** 28.11.: the ride's pages: the target page (the overview) always first, then the ones switched on in the phone's editor (watch config
 *  "tp", js/watchfields.js TRAINER_PAGES; a config without it: TP_DEF), the workout page only while a workout runs */
export const TP_DEF = ['wk', 'body', 'stats'];
export function tPages(F) {
  const c = F.cfg && Array.isArray(F.cfg.tp) ? F.cfg.tp : TP_DEF, r = ['target'];
  for (const x of c) if (TP_DEF.includes(x) && !r.includes(x) && (x !== 'wk' || F.wk)) r.push(x);
  if (F.wk) r.splice(r.indexOf('wk') + 1 || 1, 0, 'skip'); // 1.13.1: the SKIP page while a workout runs, after the workout page (none: after the target page)
  return r;
}
/** the page of the ride on screen (R.pg counts in tPages) */
export function tPage(F) { const p = tPages(F); return F.tr ? p[F.tr.pg % p.length] : 'target'; }
/** 27.11.4: the summary's pages after a trainer ride (F.sel counts in them): 'ov' what did I do, 'iv' the intervals (a workout with one
 *  ridden), 'hr' heart rate, 'pw' power (the last: DONE) */
export function tsPages(F) { const s = F.tsum, r = ['ov']; if (s && s.iw && s.iw.length > 0) r.push('iv'); r.push('hr', 'pw'); return r; }
/** 27.11.4: the profile's cycling heart rate zones (the watch: UserProfile.getHeartRateZones; the preview: none or a demo), null = none */
export function setHrZones(F, z) { F.hrZ = hrZones(z); }
/** 23.11.: the strength list: the exercises (free), then the saved workouts (the phone's and those saved on the watch) */
export const FREE = 'Free';
/** shown in the menu title on the watch and in the preview, so the user can tell which file is on the watch; raise it with every watch file (garmin/source/Flow.mc VERSION) */
export const VERSION = '1.14.0';
/** BACK from the exercise list once sets are logged: nothing is lost without a second step */
export const END_ROWS = ['Keep training', 'Finish & save', 'Discard'];
/** 23.11.: every list in screen fractions (watchsim list / tapAt, garmin Draw.list / FlowDelegate.onTap): title, counter, rows [offset, y]
 *  (at least 0.17 S apart around the selected row = 44 px touch targets on the 260 px fenix 8), the selected row's sub line;
 *  menus (3 rows with a pill); a finger dragged over a list moves it one row per DRAG_ROW of the screen */
export const LIST_LAY = { title: .12, count: .19, rows: [[-1, .3], [0, .5], [1, .72], [2, .845]], sub: .585, menu: [[-1, .33], [0, .5], [1, .67]] };
/** 23.11.7 (Freddy: "scrolling works really badly"): the finger moves a list by the distance between two rows as drawn, so the rows
 *  track the finger 1:1 (lists 0.2 of the screen = 52 px on the 260 px fenix 8, menus 0.17, the start menu HOME_LAY.dy); the movement
 *  is summed over the drag events (nothing lost between them). A swipe without drag events moves SWIPE_ROWS rows. */
export const DRAG_ROW = .2, DRAG_MENU = .17, SWIPE_ROWS = 3;
/** 23.11.7 (Freddy: "like a rotary wheel: over the 9 I move my finger slowly and it shows 10, 11, 12"): a finger dragged up or down over
 *  the kg or reps number (the trainer's target) steps it once per WHEEL_STEP of the screen (20 px on the fenix 8), finger up = more
 *  (a picker wheel: the higher value sits below and comes up with the finger); WHEEL_SHOW s after the finger lifts the neighbours go.
 *  A drag is told from a tap / swipe after DRAG_MIN of the screen. */
export const WHEEL_STEP = .075, WHEEL_SHOW = .6, DRAG_MIN = .03;

export const e1rm = (kg, r) => kg > 0 && r > 0 ? (r === 1 ? kg : kg * (1 + r / 30)) : 0; // Epley, like kraftlib.js
const rid = () => Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 8);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** a fresh app: setup = GET /api/watch/strength/setup (or the cached copy), o = { paired, queue, id, cfg (GET /api/watch/config), last (sport key), scr,
 *  step (1.13.1: lists step by whole rows, no slide / coast / snap: a MIP watch, Flow.stepLists) } */
export function newFlow(setup, o = {}) {
  const F = { setup: { ex: [], rest: 90 }, list: [], cfg: o.cfg && o.cfg.run ? o.cfg : compact(defaults(), null, NEXT_VER), last: HOME[o.last] ? o.last : 'run', paired: o.paired !== false, queue: o.queue || [], newId: o.id || rid,
    scr: o.scr || SCR.HOME, back: SCR.HOME, sel: 0, menu: [], cur: 0, focus: 0, kg: 0, reps: 0, sets: [], start: 0, restEnd: 0, restLen: 0, plan: null, endConf: false, saveq: null,
    flash: null, sum: null, pz: null, pauseT: 0, hr: 0, hrAt: 0, thr: 0, hrN: 0, hrSum: 0, hrMax: 0, pair: { d: [0, 0, 0, 0, 0, 0], i: 0, st: 'enter' }, cues: [], out: [],
    sp: 'run', type: '', bsel: 0, rec: null, seg: null, route: null, rsum: null, routes: null, routeId: null, nav: null,
    link: newLink(o.trainer || ''), tr: null, tsum: null, tbody: null, tTgt: o.tgt >= W_MIN && o.tgt <= W_MAX ? o.tgt : W_START, ms: 0,
    rides: [], ftp: 0, wk: null, tw: -1, wkDone: 0, wkSum: null, hrZ: null,
    lpos: 0, lvel: 0, lmode: 0, lscr: '', ltgt: 0, lt: 0, lat: 0, l0: 0, lbtn: false, pr: null, tlev: 0, tcat: '',
    today: null, sug: [], twd: -1, tnone: false, hrTo: 'tpick', pm: newLink(o.pm || '', true), fuel: null, spw: -1, spwAt: -1e9,
    stepL: !!o.step, frameMs: 0, listMs: 0, hov: null, lc: null, err: '', hist: [], hi: 0, pcs: 0, pcal: '', acct: '' }; // 1.13.1: step mode (o.step: a MIP watch, or slow frames), the frame time (the menu title), the list model's cache // 1.12.: today, the power meter, the fuel banner; 1.12.1: the watch's own power (spw)
  setSetup(F, setup); setErr(F, o.err); setHist(F, o.hist); setAcct(F, o.acct); // 1.13.4: the crash guard's last error (Storage "err")
  if (!F.paired) F.scr = SCR.PAIR;
  return F;
}
export const curEx = F => F.setup.ex[F.cur] || { id: '', n: 'Exercise', t: 'w' };
/** the free picker's order (indices into setup.ex): done lately, then the 20 standard exercises, then everything else (own ones) */
export function order(setup) {
  const ex = setup.ex, at = id => ex.findIndex(e => e.id === id), out = [];
  for (const id of [...(setup.recent || []), ...(setup.top || [])]) { const i = at(id); if (i >= 0 && !out.includes(i)) out.push(i); }
  for (let i = 0; i < ex.length; i++) if (!out.includes(i)) out.push(i);
  return out;
}
/** the workouts from the phone (with the setup, else with the config), only those with exercises */
export const savedW = F => (F.setup.workouts || F.cfg.w || []).filter(w => w.it && w.it.length);
/** 23.11.7 (Freddy: "the workouts should be in too, standard workouts"): six workouts built into the watch, no account or phone needed
 *  (garmin/source/Flow.mc stdWorkouts). Items [ex, sets, reps, kg, rest, name, type] from the 20 standard exercises (watchfields TOP);
 *  kg 0 = last time's weight (else the start value), as in any workout without a weight. [id, name, [[ex, sets, reps, rest]]] */
const STD_DEF = [
  ['std-push', 'Push day', [['bench', 4, 6, 120], ['ohp', 3, 8, 120], ['incline', 3, 10, 90], ['dip', 3, 10, 90], ['lateral', 3, 12, 60], ['tri', 3, 12, 60]]],
  ['std-pull', 'Pull day', [['pull', 4, 6, 120], ['row', 4, 8, 120], ['lat', 3, 10, 90], ['cable', 3, 12, 90], ['curl', 3, 12, 60]]],
  ['std-legs', 'Leg day', [['squat', 4, 6, 120], ['rdl', 3, 8, 120], ['legpress', 3, 10, 90], ['legcurl', 3, 12, 60], ['calf', 3, 15, 60]]],
  ['std-upper', 'Upper body', [['bench', 3, 8, 120], ['row', 3, 8, 120], ['ohp', 3, 10, 90], ['lat', 3, 10, 90], ['curl', 3, 12, 60], ['tri', 3, 12, 60]]],
  ['std-lower', 'Lower body', [['frontsquat', 3, 8, 120], ['dead', 3, 5, 120], ['lunge', 3, 10, 90], ['legcurl', 3, 12, 60], ['calf', 3, 15, 60]]],
  ['std-full', 'Full body', [['squat', 3, 8, 120], ['bench', 3, 8, 120], ['row', 3, 8, 90], ['ohp', 3, 10, 90], ['plank', 3, 60, 60]]],
  // 25.11. (Freddy: one-arm pull-up and one-arm push-up as standard workouts, his own plan revised). One exercise per arm with the keys of
  // js/kraftguide.js (oap_neg_l …) so phone and watch share the history; holds and negatives are timed (seconds); a 5th / 6th value = name, type.
  ['std-oapull', 'One-arm pull-up', [['pull', 2, 6, 90], ['oap_90_l', 3, 10, 90, 'OA hold 90 left', 'time'], ['oap_90_r', 3, 10, 90, 'OA hold 90 right', 'time'],
    ['oap_neg_l', 3, 6, 120, 'OA negative left', 'time'], ['oap_neg_r', 3, 6, 120, 'OA negative right', 'time'],
    ['oap_asst_l', 3, 3, 120, 'OA assisted left', 'bw'], ['oap_asst_r', 3, 3, 120, 'OA assisted right', 'bw']]],
  ['std-oapush', 'One-arm push-up', [['push', 2, 10, 60, 'Push-ups', 'bw'], ['oapu_inc_l', 4, 4, 120, 'OA incline left', 'bw'], ['oapu_inc_r', 4, 4, 120, 'OA incline right', 'bw'],
    ['archer_pu', 3, 4, 90, 'Archer push-ups', 'bw'], ['oapu_neg_l', 3, 5, 90, 'OA negative left', 'time'], ['oapu_neg_r', 3, 5, 90, 'OA negative right', 'time']]]];
/** the standard workouts' exercises that are not in TOP: { k, n, t }, for the server's exercise table (tools/watch-api.mjs catalog) */
export const STD_EX = [...new Map(STD_DEF.flatMap(([, , l]) => l.filter(x => x[4] && !TOP.some(e => e.id === x[0])).map(x => [x[0], { k: x[0], n: x[4], t: x[5], g: /^oapu|archer/.test(x[0]) ? 'Chest' : 'Back' }]))).values()];
export const STD_W = STD_DEF.map(([id, n, l]) => ({ id, n, std: true, it: l.map(([ex, k, r, rest, nm, t]) => { const e = nm ? { n: nm, t } : TOP.find(x => x.id === ex); return [ex, k, r, 0, rest, e.n, e.t]; }) }));
/** the strength list's workouts: the saved ones (account / watch) first, then the standard ones; a saved one with a standard one's name hides it */
export const workouts = F => { const s = savedW(F), nm = new Set(s.map(w => String(w.n).toLowerCase())); return [...s, ...STD_W.filter(w => !nm.has(w.n.toLowerCase()))]; };
/** 23.11.: a workout in progress: plan = { w (index into workouts), i (the item now), on (false while a free exercise is done in between), skip: [items] };
 *  a set logged on a planned item carries its index (pi), so jumping between items and undo keep every count right */
const planIts = F => F.plan ? (workouts(F)[F.plan.w] || { it: [] }).it : [];
/** the planned item now, [ex, sets, reps, kg, rest, name?], or null (no workout, or a free exercise in between) */
export const planItem = F => F.plan && F.plan.on ? planIts(F)[F.plan.i] || null : null;
/** sets logged on planned item i */
export const doneOf = (F, i) => F.sets.filter(s => s.pi === i).length;
/** the number of the set being entered (1 = first set of this exercise in this session; in a workout: of this item) */
export const setNo = F => planItem(F) ? doneOf(F, F.plan.i) + 1 : F.sets.filter(s => s.ex === curEx(F).id).length + 1;
/** the next planned item with sets left (after the one now, wrapping; skipped ones not), -1 = all done */
function nextOpen(F) { const it = planIts(F), n = it.length; for (let k = 1; k <= n; k++) { const j = (F.plan.i + k) % n; if (!F.plan.skip.includes(j) && doneOf(F, j) < it[j][1]) return j; } return -1; }
/** the exercise list's rows, [setup index, planned item or -1]: in a workout its items first (in its order), then every other exercise in the free order */
export function pickRows(F) {
  const rows = planIts(F).map((x, j) => [F.setup.ex.findIndex(e => e.id === x[0]), j]).filter(r => r[0] >= 0), inPlan = new Set(rows.map(r => r[0]));
  return [...rows, ...F.list.filter(i => !inPlan.has(i)).map(i => [i, -1])];
}
/** start menu: the sport used last on top; 1.12.: above it "today" while the plan has a workout today or there are suggestions */
export const homeItems = F => [...(todayList(F).length ? ['today'] : []), F.last, ...Object.keys(HOME).filter(k => k !== F.last), ...HOME_END];
/** 1.13.6 (the owner: "I have no menu yet that shows what I rode"; BACK held / a swipe left were not found): the start list ends with
 *  History (its one home, no longer in the menu) and Menu (Sync now, Pair with phone, an error row), reachable without a hold */
export const HOME_END = ['hist', 'menu'], HOME_X = { hist: 'History', menu: 'Menu' };
/** the start list's label of key k */
export const homeLabel = (F, k) => k === 'today' ? (F.today ? 'Today' : 'Suggested') : HOME[k] || HOME_X[k];
/* ---- 1.12.: the training of today. F.today = { id, n, sp: 'trainer' | 'ride' | 'run' | 'kraft', min, s? } or null (the account's plan),
 *      F.sug = up to two suggestions { id, n, sp, min, why } (why: 2-3 words, "Fresh legs"); s = a ride workout's steps (js/watchtrainer.js
 *      newWk), else the trainer's list (rides) or the strength workouts (workouts) by id. ---- */
export const TODAY_SP = ['trainer', 'ride', 'run', 'kraft'], SUG_MAX = 2;
export const TODAY_SPN = { trainer: 'Trainer', ride: 'Ride', run: 'Run', kraft: 'Strength' };
const dayOk = (x, sug) => !!x && typeof x.id === 'string' && x.id.length > 0 && typeof x.n === 'string' && x.n.length > 0 && TODAY_SP.includes(x.sp) && x.min > 0 && (!sug || x.why == null || typeof x.why === 'string');
const dayOf = (x, sug) => ({ id: x.id, n: x.n.slice(0, 40), sp: x.sp, min: Math.round(x.min), ...(sug ? { why: String(x.why || '').slice(0, 24) } : {}), ...(Array.isArray(x.s) ? { s: x.s } : {}), ...(typeof x.c === 'string' ? { c: x.c } : {}) });
/** the plan's workout of today and the suggestions (the app: GET /api/watch/today, kept in Storage "today" for the day), next to setRides */
export function setToday(F, today, sug) {
  F.today = dayOk(today, false) ? dayOf(today, false) : null;
  F.sug = (Array.isArray(sug) ? sug : []).filter(x => dayOk(x, true)).slice(0, SUG_MAX).map(x => dayOf(x, true)); F.lc = null;
}
/** TODAY's entries: the planned workout (START), then the suggestions (the rows under it); without a plan the first suggestion takes START */
export const todayList = F => [...(F.today ? [F.today] : []), ...(F.sug || [])];
/** the steps of an entry (a ride or trainer workout): its own, else the trainer list's workout with its id; null = none (no block chart) */
export function todaySteps(F, e) { if (!e || (e.sp !== 'trainer' && e.sp !== 'ride')) return null; if (Array.isArray(e.s) && e.s.length) return e.s; const w = rides(F).find(x => x.id === e.id); return w ? w.s : null; }
/** start menu: HOME_FIT rows fit on the round screen at once (all four entries); the first row shown, so the selection stays visible
 *  if the list ever grows longer (then it scrolls page-wise and the scroll arc shows) */
export const HOME_FIT = 4;
/** its layout in screen fractions (watchsim DRAW / tapAt, garmin Draw.drawHome / FlowDelegate.onTap): logo y, first row y, row step
 *  (= the touch target: 64 px on the 416 px screen), selected pill width and height, week points y */
export const HOME_LAY = { logo: .12, y0: .27, dy: .155, w: .74, h: .13, pts: .87 };
export const homeTop = (sel, n) => sel < HOME_FIT ? 0 : Math.min(sel - HOME_FIT + 1, n - HOME_FIT);
export const restLeft = (F, now) => Math.max(0, Math.ceil(F.restEnd - now));
export const volume = sets => sets.reduce((a, s) => a + s.kg * s.reps, 0);
export const exCount = sets => sets.filter((s, i) => sets.findIndex(x => x.ex === s.ex) === i).length;
export const clock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

/** the values for the next set of exercise e, [kg, reps]: the last set of this session, else last session's set n (or its last), else a start value;
 *  a workout suggests its own kg and reps */
export function prefillOf(F, e) {
  const mine = F.sets.filter(s => s.ex === e.id), n = mine.length, s = e.s || [];
  if (n) return [mine[n - 1].kg, mine[n - 1].reps];
  const p = s[n] || s[s.length - 1]; let kg, reps;
  if (p) { kg = p[0]; reps = p[1]; } else { kg = e.t === 'w' ? 20 : 0; reps = e.t === 'time' ? 60 : e.t === 'bw' ? 10 : 8; }
  const it = planItem(F); if (it && it[0] === e.id) { if (it[3] > 0 || e.t !== 'w') kg = it[3]; reps = it[2]; }
  return [kg, reps];
}
export function prefill(F) { [F.kg, F.reps] = prefillOf(F, curEx(F)); }
/** 24.11. (Freddy on his fenix 8: "I want to see what I did last time"): last session's set for the set being entered, [kg, reps]
 *  (timed: [0, sec]); past last time's count its final set; null = first time. The set screen shows it small above the big numbers. */
export function lastSet(F, e = curEx(F)) { const s = Array.isArray(e.s) ? e.s : []; return s.length ? s[Math.min(setNo(F), s.length) - 1] : null; }
const kgS = kg => String(Math.round(kg * 10) / 10);
/** last session's sets, short, one string per set (the exercise list's sub line joins them with " · "): a weight is written only when it changes
 *  (80×8 · 8 · 75×10), bodyweight only reps (+kg when added), timed the clock */
export function lastParts(t, s) {
  return (Array.isArray(s) ? s : []).map(([kg, r], i) => t === 'time' ? clock(r) : t === 'bw' ? (kg ? `+${kgS(kg)}×${r}` : String(r)) : i && s[i - 1][0] === kg ? String(r) : `${kgS(kg)}×${r}`);
}
/** the sub line from the first k parts: "Last 80×8 · 8 · 6", "Last 10 · 9 reps"; fewer than all end with " …" */
export function lastTxt(t, s, k = Infinity) {
  const p = lastParts(t, s); if (!p.length) return ''; const n = Math.max(1, Math.min(k, p.length)), bw = t === 'bw' && s.slice(0, n).every(x => !x[0]);
  return 'Last ' + p.slice(0, n).join(' · ') + (n < p.length ? ' …' : bw ? ' reps' : '');
}
/** a finished session in the cached setup at once (the watch may have no phone for days, and the server's setup may come back before the
 *  session is uploaded): each exercise done gets these sets as its last (s, at most 6) and the best (b) raised, recent and last updated */
export function keepLast(setup, sess) {
  if (!setup || !Array.isArray(setup.ex) || !sess || !Array.isArray(sess.sets) || !sess.sets.length) return;
  const by = new Map(); for (const x of sess.sets) { if (!by.has(x.ex)) by.set(x.ex, []); by.get(x.ex).push(x); }
  for (const [id, l] of by) {
    const e = setup.ex.find(y => y.id === id); if (!e) continue; const tm = e.t === 'time';
    e.s = l.slice(0, 6).map(x => tm ? [0, x.reps] : [x.kg, x.reps]);
    const best = Math.max(...l.map(x => e.t === 'bw' || tm ? x.reps : e1rm(x.kg, x.reps))); if (best > (e.b || 0)) e.b = Math.round(best * 10) / 10;
  }
  const ids = [...by.keys()]; setup.recent = [...ids, ...(Array.isArray(setup.recent) ? setup.recent : []).filter(id => !by.has(id))].slice(0, 8);
  if (!setup.last || !(setup.last.at > sess.start)) setup.last = { at: sess.start, sets: sess.sets.length, n: '' };
}
/** column c (0 kg, 1 reps / seconds) one step on (d = +1 / -1, big = held), inside the limits; the value, F unchanged (the wheel's neighbours) */
export function stepOf(F, c, d, big) {
  if (c === 0) return clamp(Math.round((F.kg + d * (big ? KG_HOLD : KG_STEP)) * 100) / 100, 0, KG_MAX);
  if (curEx(F).t === 'time') return clamp(F.reps + d * (big ? SEC_HOLD : SEC_STEP), 0, SEC_MAX); // a timed exercise: seconds
  return clamp(F.reps + d * (big ? REPS_HOLD : 1), 0, REPS_MAX);
}
/** UP / DOWN on the focused value: d = +1 / -1, big = held */
export function stepValue(F, d, big) { const v = stepOf(F, F.focus, d, big); if (F.focus === 0) F.kg = v; else F.reps = v; }
/** 23.11.7: the wheel (a finger dragged over a number), arg = [column, steps] (+ = finger up = more). SET: column 0 kg, 1 reps (timed:
 *  the seconds), the column takes the focus, steps of UP / DOWN in their limits; TREC: the target, steps of the current step size (sent
 *  latest wins). A step that changed something: cue 'tick' (a very short vibration). */
function wheel(F, now, arg) {
  const a = Array.isArray(arg) ? arg : [0, 0], n = Math.trunc(+a[1] || 0), d = n < 0 ? -1 : 1;
  if (F.scr === SCR.SET) {
    F.focus = curEx(F).t === 'time' || a[0] ? 1 : 0; const was = F.kg + ':' + F.reps;
    for (let k = 0; k < Math.abs(n); k++) stepValue(F, d, false);
    if (F.kg + ':' + F.reps !== was) F.cues.push('tick');
  } else if (F.scr === SCR.TREC && F.tr && tPage(F) === 'target') {
    const R = F.tr, t0 = R.tgt; let w = t0;
    if (F.wk) { if (n !== 0) { wkStep(F, n * R.step, now); if (R.tgt !== t0) F.cues.push('tick'); } return; } // 27.11.: a workout: the offset
    for (let k = 0; k < Math.abs(n); k++) { R.tgt = w; w = nextTarget(R, d, false); } R.tgt = t0;
    if (w !== t0) { tTarget(F, w, now); F.cues.push('tick'); }
  }
}
/** the finger distance (screen fraction) that moves the list on screen s by one row: the rows as drawn (FlowDelegate.dragRow) */
/** 27.11.6: where the list on screen is drawn, in rows (Flow.listPos): the finger's position while it drags, coasts or snaps (lpos), else the selection */
export const listPos = F => F.lmode && F.lscr === F.scr ? F.lpos : F.sel;
/** 27.11.6: the list row a tap flashes right now (Flow.prRow), -1 none */
export const prRow = F => F.pr && F.pr.k === 'row' && F.pr.scr === F.scr ? F.pr.i : F.hov && F.hov.scr === F.scr ? F.hov.i : -1; // 1.13.6: also the row under the finger
/** 27.11.6: a tapped button (k: done, minus, plus, tgt, skip) flashes right now (Flow.prOn) */
export const prOn = (F, k) => !!F.pr && F.pr.k === k && F.pr.scr === F.scr;
export const dragRow = s => s === SCR.HOME ? HOME_LAY.dy : [SCR.MENU, SCR.END, SCR.SAVEQ, SCR.PAUSE].includes(s) ? DRAG_MENU : DRAG_ROW;
/* ---- 27.11.6 (the owner: "like the first touch phone, medieval"): lists follow the finger. Every list (the wheel, js/watchscreens.js
 *      wheelRows) is drawn at a position in rows, F.lpos, while F.lmode is 1 (a finger drags it: 'drag' [screen fraction, + = on down the
 *      list, ms]), 2 (it coasts after the lift: 'dragEnd' ms, the speed decays over COAST_TAU ms, at most COAST_MS) or 3 (it snaps onto
 *      a row in about four ANIM_MS frames); the selection is the row nearest the centre. UP / DOWN still move exactly one row, the list
 *      slides there (lbtn: the selection is already the new one). The time comes in as ms ('anim' ms from the app's timer), so it is
 *      deterministic. A tap on a row or a button flashes it PRESS_MS ('press'), a row's action runs after the flash. Flow.mc lDrag ... ---- */
export const PRESS_MS = 130, ANIM_MS = 50, L_OVER = .3, V_COAST = 3, V_STOP = 1.5, V_MAX = 25, COAST_TAU = 200, COAST_MS = 500, SNAP_TAU = 60, DRAG_IDLE_MS = 1500;
const LISTS = [SCR.PICK, SCR.MENU, SCR.HOME, SCR.MORE, SCR.SMODE, SCR.RPICK, SCR.END, SCR.SAVEQ, SCR.PAUSE, SCR.TPICK, SCR.HIST];
/** the screen shows a list that follows the finger (FlowDelegate / watchsim send 'drag' there, else 'scroll' rows) */
export const pxList = F => !F.flash && !F.stepL && (LISTS.includes(F.scr) || F.scr === SCR.TSCAN && ['scan', 'off'].includes(shown(F.link)) || F.scr === SCR.PSCAN && ['scan', 'off'].includes(shown(F.pm)));
const lCount = F => pxList(F) ? listItems(F).length : 0;
const lSel = (F, n) => clamp(Math.round(F.lpos), 0, n - 1);
function lDrag(F, d, ms) {
  const n = lCount(F), row = dragRow(F.scr); if (!n) return;
  if (!F.lmode || F.lscr !== F.scr) { F.lpos = F.sel; F.lvel = 0; F.lscr = F.scr; F.lat = ms; }
  else if (F.lmode !== 1) { F.lvel = 0; F.lat = ms; } // a moving list caught by the finger
  else { const dt = ms - F.lat; if (dt > 0) { const vi = d / row * 1000 / dt; F.lvel = dt > 200 ? vi : F.lvel * .3 + vi * .7; } }
  F.lvel = clamp(F.lvel, -V_MAX, V_MAX); F.lpos = clamp(F.lpos + d / row, -L_OVER, n - 1 + L_OVER);
  F.lmode = 1; F.lbtn = false; F.lat = ms; F.lt = ms; F.sel = lSel(F, n);
}
function lRelease(F, ms) {
  if (F.lmode !== 1) return; const n = lCount(F);
  if (!n || F.lscr !== F.scr) { F.lmode = 0; return; }
  if (ms - F.lat > 120) F.lvel = 0; // the finger rested before it lifted
  F.lt = ms; F.l0 = ms;
  if (Math.abs(F.lvel) >= V_COAST && F.lpos >= 0 && F.lpos <= n - 1) F.lmode = 2; else { F.lmode = 3; F.ltgt = lSel(F, n); }
}
function lStep(F, ms) {
  if (!F.lmode) return; const n = lCount(F);
  if (!n || F.lscr !== F.scr) { F.lmode = 0; F.lbtn = false; return; }
  if (F.lmode === 1) { if (ms - F.lat > DRAG_IDLE_MS) lRelease(F, ms); return; } // a drag whose end never came
  let dt = F.lt < 0 ? ANIM_MS : ms - F.lt; F.lt = ms; dt = dt < 0 ? 0 : (dt > 100 ? 100 : dt); // a late timer: no big jump
  if (F.lmode === 2) {
    F.lpos = clamp(F.lpos + F.lvel * dt / 1000, -L_OVER, n - 1 + L_OVER); F.lvel = F.lvel * COAST_TAU / (COAST_TAU + dt);
    if (F.lpos < 0 || F.lpos > n - 1 || Math.abs(F.lvel) < V_STOP || ms - F.l0 >= COAST_MS) { F.lmode = 3; F.ltgt = clamp(Math.round(F.lpos + F.lvel * .08), 0, n - 1); }
  } else {
    const k = dt / SNAP_TAU; F.lpos += (F.ltgt - F.lpos) * (k > 1 ? 1 : k);
    if (Math.abs(F.ltgt - F.lpos) < .02) { F.lpos = F.ltgt; F.lmode = 0; }
  }
  if (!F.lbtn) F.sel = lSel(F, n);
  if (!F.lmode) F.lbtn = false;
}
/** UP / DOWN moved the selection one row (d = +1 on down the list): the list slides there */
function lBtn(F, d) { if (!pxList(F)) return; F.lpos = F.sel - d; F.ltgt = F.sel; F.lmode = 3; F.lt = -1; F.lscr = F.scr; F.lbtn = true; }
function lStop(F) { F.lmode = 0; F.lbtn = false; }
/* ---- 1.13.6 (the owner: "touch works now, but it does not FEEL fluid"; a fresh simulator draws a frame in 8 to 21 ms, five times faster
 *      than the numbers step mode was made for): smooth or step is decided by the measured frame time, not by the display. Every frame
 *      (FlowView.onUpdate, Draw.screen timed) feeds frameMs (the smoothed time of all frames: the timer's floor, the menu title); the
 *      frames of the lists (LISTS) feed listMs, each frame counted at most FRAME_CAP (one slow frame, a GC or the radio, never decides
 *      alone). listMs over STEP_MS: step mode (whole rows, nothing slides); back to smooth at SMOOTH_MS or less (hysteresis); never while
 *      a list moves. A frame drawn also marks the lit / pressed row as seen (its action needs no more waiting). Flow.mc frameDone ---- */
export const STEP_MS = 60, SMOOTH_MS = 40, FRAME_CAP = 120;
export function frameDone(F, ms, auto = true) {
  if (F.pr) F.pr.seen = true; if (F.hov) F.hov.seen = true;
  if (!(ms >= 0)) return; ms = Math.round(ms); F.frameMs = F.frameMs ? Math.trunc((F.frameMs * 3 + ms + 2) / 4) : ms;
  if (!LISTS.includes(F.scr)) return;
  const c = ms > FRAME_CAP ? FRAME_CAP : ms; F.listMs = F.listMs ? Math.trunc((F.listMs * 3 + c + 2) / 4) : c;
  if (!auto || F.lmode) return;
  if (!F.stepL && F.listMs > STEP_MS) F.stepL = true; else if (F.stepL && F.listMs <= SMOOTH_MS) F.stepL = false;
}
/** the menu title's mode: 'S' smooth (lists follow the finger), 'ST' step (whole rows) */
export const modeTag = F => F.stepL ? 'ST' : 'S';
/** 1.13.1 (RideframeApp.retime): the timer's period p, never faster than about 1.5 frames (in steps of 50 ms) */
export const tickMs = (p, frameMs) => Math.max(p, Math.trunc((Math.trunc(frameMs * 3 / 2) + 49) / 50) * 50);
/** a tap on a row / button: a = [k ('row', 'done', 'minus', 'plus', 'tgt', 'skip'), row, ev, arg, ms, later (the action after the flash)] */
/** true: the action runs now (handle() steps it, a button that acts while it flashes); false: after the flash, or none */
function press(F, a) {
  const [k, i, ev, arg, ms] = a, h = F.hov; let later = a[5];
  if (k === 'row' && (F.lmode === 2 || F.lmode === 3) && !F.lbtn) { lStop(F); return false; } // a tap on a moving list stops it
  if (later && h && h.seen && h.scr === F.scr && h.i === i) { lStop(F); F.pr = null; F.cues.push('tap'); return true; } // 1.13.6: the row was lit since the finger went down: at once, no flash
  lStop(F); F.pr = { k, i, scr: F.scr, at: ms, ev: later ? ev : null, arg, seen: false }; F.cues.push('tap');
  return !later;
}
/** 1.13.6 'touch' (js/watchtouch.js tDown / tMove): the finger went down on row i (lit at once, drawn like a pressed row), -1 = none / the
 *  finger moved on; a finger on a coasting list stops it */
function touch(F, i) {
  if ((F.lmode === 2 || F.lmode === 3) && !F.lbtn) { lStop(F); F.hov = null; return; }
  F.hov = i >= 0 ? { i, scr: F.scr, seen: false } : null;
}
/** the app's timer runs at ANIM_MS while this is true (Flow.animating) */
export const animating = F => F.lmode === 2 || F.lmode === 3 || !!F.pr;
/** the app sends 'anim' now: an animation, or a drag whose end never came (Flow.stepDue) */
export const stepDue = (F, ms) => animating(F) || (F.lmode === 1 && ms - F.lat > DRAG_IDLE_MS);
/** a tapped row waits for its flash (a frame that shows it, at most PRESS_MS; js/watchtouch.js tapAt runs it before the next tap) */
export const prWait = F => !!F.pr && F.pr.ev != null;
function menuFor(F) {
  if (F.start) return [MENU.EX, ...(planItem(F) ? [MENU.SKIP] : []), ...(F.sets.length ? [MENU.UNDO] : []), MENU.FIN, MENU.PAUSE];
  return [...(F.err ? [ERR_ROW + F.err] : []), ...(F.paired ? [MENU.CONN, MENU.SYNC, MENU.REPAIR] : [MENU.PAIR])]; // 1.13.6: History is a row of the start list; 1.14.0: paired = Connected, Sync now, Pair again
}
/** 1.13.4: the crash guard's last error (garmin/source/RideframeApp.mc guard: "<entry>: <message>", set by setErr) as the start menu's
 *  first menu row; START on it clears it (out 'errClr': the app deletes it from Storage) */
export const ERR_ROW = 'Error: ';
export function setErr(F, e) { F.err = typeof e === 'string' ? e.slice(0, ERR_MAX) : ''; }
export const ERR_MAX = 60;
function openMenu(F) { F.back = F.scr; F.bsel = F.sel; F.menu = menuFor(F); F.sel = 0; F.scr = SCR.MENU; }
/** BACK on the menu: the screen it came from, its row as it was (1.13.6) */
function menuBack(F) { F.scr = F.back; F.sel = F.bsel | 0; }
/** to exercise i: weight first (bodyweight and timed: reps / seconds), prefilled */
function choose(F, i) { F.cur = clamp(i, 0, Math.max(0, F.setup.ex.length - 1)); F.focus = curEx(F).t === 'w' ? 0 : 1; prefill(F); F.scr = SCR.SET; }
/** 23.11.: the exercise list (BACK from a set or the rest, Change exercise): a workout stays on, its items come first; keep = on the exercise now */
function toPick(F, keep) {
  F.restEnd = 0; const pi = F.plan && F.plan.on ? F.plan.i : -1, k = keep ? pickRows(F).findIndex(r => r[0] === F.cur && r[1] === pi) : -1;
  F.sel = Math.max(0, k); F.scr = SCR.PICK;
}
/** the setup index of exercise id (added with its name when the setup does not know it) */
function ensureEx(F, id, n, t) { let i = F.setup.ex.findIndex(e => e.id === id); if (i < 0) { F.setup.ex.push({ id, n: n || id, t: t === 'bw' || t === 'time' ? t : 'w' }); i = F.setup.ex.length - 1; F.list.push(i); } return i; }
/** to the planned item now */
function goPlan(F) { const it = planIts(F)[F.plan.i]; F.plan.on = true; choose(F, ensureEx(F, it[0], it[5], it[6])); }
export function startPlan(F, w, now) { F.plan = { w, i: 0, on: true, skip: [] }; if (!F.start) F.start = now; for (const it of planIts(F)) ensureEx(F, it[0], it[5], it[6]); goPlan(F); }

/** set done: stored, record check, rest starts (a workout: on to the next item with sets left; none left = finished) */
export function completeSet(F, now) {
  if (!(F.reps > 0)) { F.cues.push('error'); return; }
  const e = curEx(F), val = s => e.t === 'w' ? e1rm(s.kg, s.reps) : s.reps, v = val(F), before = F.sets.filter(s => s.ex === e.id).map(val);
  const set = { ex: e.id, kg: F.kg, reps: F.reps, t: Math.max(0, Math.round(now - F.start - F.pauseT)) }, it = planItem(F);
  if (it) set.pi = F.plan.i;
  // a record beats the stored best (only when there is one) and every earlier set of this session, so it flashes once per new high
  if (e.b > 0 && v > e.b + .01 && v > Math.max(0, ...before) + .01) { set.pr = true; F.flash = { k: 'pr', until: now + PR_SECS, kg: F.kg, reps: F.reps, t: e.t }; F.cues.push('pr'); }
  else F.cues.push('set');
  F.sets.push(set);
  F.restLen = it && it[4] > 0 ? it[4] : F.setup.rest || 90;
  if (it && doneOf(F, F.plan.i) >= it[1]) { const j = nextOpen(F); if (j < 0) { finish(F, now); return; } F.plan.i = j; } // the last planned set ends the workout
  F.restEnd = now + F.restLen; F.scr = SCR.REST;
}
function endRest(F, cue) { F.restEnd = 0; if (planItem(F)) goPlan(F); else choose(F, F.cur); if (cue) F.cues.push('rest'); }
/** back on the last set with its values, to fix and tick again (a workout: back on its item) */
export function undo(F) {
  const s = F.sets.pop(); if (!s) return;
  const i = F.setup.ex.findIndex(e => e.id === s.ex); if (i >= 0) F.cur = i;
  if (F.plan) { if (s.pi != null) { F.plan.i = s.pi; F.plan.on = true; F.plan.skip = F.plan.skip.filter(x => x !== s.pi); } else F.plan.on = false; }
  F.focus = curEx(F).t === 'w' ? 0 : 1; F.kg = s.kg; F.reps = s.reps; F.restEnd = 0; F.scr = SCR.SET;
}
/** 23.11.: the session as a workout: one item per block (a planned item, else an exercise) in the order first done:
 *  [ex, sets, reps, kg, rest] with the last set's reps and kg, inside the phone editor's limits (js/watchfields.js LIM) */
export function tplOf(F) {
  const out = [], at = new Map(), its = planIts(F), r0 = F.setup.rest || 90;
  for (const s of F.sets) {
    const k = s.pi != null ? 'p' + s.pi : 'e' + s.ex; let b = at.get(k);
    if (!b) { const p = s.pi != null ? its[s.pi] : null; b = { ex: s.ex, n: 0, rest: p && p[4] > 0 ? p[4] : r0 }; at.set(k, b); out.push(b); }
    b.n++; b.last = s;
  }
  return out.slice(0, 20).map(b => [b.ex, clamp(b.n, 1, 10), clamp(b.last.reps, 1, 100), clamp(Math.round(b.last.kg * 4) / 4, 0, 500), clamp(Math.round(b.rest / 5) * 5, 0, 600)]);
}
/** what to ask after the summary: null (a saved or standard workout done as planned), else { it, n (name for a new one), w ({ id, n } of
 *  the saved workout done), rows }. A changed standard workout is saved as a new one under its name (it then hides the standard one);
 *  only saved workouts count against the 30. */
export function saveOffer(F) {
  const w = F.plan ? workouts(F)[F.plan.w] : null, its = planIts(F);
  if (w && !F.plan.skip.length && F.sets.every(s => s.pi != null) && its.every((x, j) => doneOf(F, j) === x[1])) return null;
  const it = tplOf(F), nm = it.map(x => (F.setup.ex.find(e => e.id === x[0]) || { n: x[0] }).n), room = savedW(F).length < 30, sv = w && !w.std ? w : null;
  const n = w && w.std ? w.n : (nm.slice(0, 2).join(' + ') + (nm.length > 2 ? ` +${nm.length - 2}` : '')).slice(0, 40);
  const rows = sv ? ['Update ' + sv.n, ...(room ? ['Save as new'] : []), 'No'] : room ? ['Save as workout', 'No'] : null;
  return rows ? { it, n, w: sv ? { id: sv.id, n: sv.n } : null, rows } : null;
}
/** the summary's exercises in the order first done: [{ id, n, t, s: [[kg, reps, pr]] }] */
function sumEx(F) {
  const out = [];
  for (const s of F.sets) { let x = out.find(y => y.id === s.ex); if (!x) { const e = F.setup.ex.find(y => y.id === s.ex) || { n: s.ex, t: 'w' }; x = { id: s.ex, n: e.n, t: e.t, s: [] }; out.push(x); } x.s.push([s.kg, s.reps, s.pr ? 1 : 0]); }
  return out;
}
/** finish: the session goes into the queue (sent and retried by the caller), the summary shows (then the question to save it as a workout) */
export function finish(F, now) {
  if (!F.sets.length) { reset(F); return; }
  const id = F.newId(), dur = Math.max(1, Math.round(now - F.start - F.pauseT)), sess = { id, start: Math.round(F.start), duration: dur, sets: F.sets.map(({ ex, kg, reps, t }) => ({ ex, kg, reps, t })) };
  const hr = F.hrN ? { avg: Math.round(F.hrSum / F.hrN), max: F.hrMax } : null; if (hr) sess.hr = hr;
  F.queue.push(sess); keepLast(F.setup, sess); F.list = order(F.setup); // 24.11.: the next session shows these sets as last time's, phone or not
  F.sum = { id, dur, sets: F.sets.length, vol: volume(F.sets), exs: exCount(F.sets), prs: F.sets.filter(s => s.pr).length, st: F.paired ? 'sending' : 'queued', hr, ex: sumEx(F), at: Math.round(F.start) };
  F.saveq = saveOffer(F);
  F.sets = []; F.start = 0; F.pauseT = 0; F.restEnd = 0; F.plan = null; F.hrN = F.hrSum = F.hrMax = 0;
  F.sel = 0; F.scr = SCR.SUM; F.cues.push('done'); F.out.push({ k: 'keep' }, { k: 'send' }, { k: 'hist', w: 'sum' }); // 1.13.5: then the history
}
/** 24.11.: a finished or discarded session (and BACK out of strength) ends on the start menu, Strength on top (there is no strength ready screen any more) */
function reset(F) { F.sets = []; F.start = 0; F.pauseT = 0; F.pz = null; F.restEnd = 0; F.plan = null; F.flash = null; F.sum = null; F.saveq = null; F.endConf = false; F.sel = 0; F.scr = SCR.HOME; }
/** 24.11. (Freddy: "that can come directly when you tap Strength"): Strength on the start menu opens the choice (Exercises + saved workouts)
 *  or, without saved workouts, the exercise list; the session clock starts here. No setup yet: asked for, the list says it is loading. */
function strength(F, now) {
  F.start = now; F.sets = []; F.sum = null; F.plan = null; F.last = 'kraft'; F.sel = 0;
  if (!F.setup.ex.length) F.out.push({ k: 'setup' });
  if (workouts(F).length) F.scr = SCR.SMODE; else toPick(F, false);
}
/** the exercise list has no exercises because the setup has not come yet */
export const loading = F => !F.setup.ex.length;
/** 23.11.: saves the session as a workout: on the watch at once (the strength list), for the account through the queue (POST /api/watch/workout) */
function saveTpl(F, asNew) {
  const q = F.saveq, w = asNew || !q.w ? { id: 'w' + F.newId(), n: q.n, it: q.it } : { id: q.w.id, n: q.w.n, it: q.it };
  for (const l of [F.setup.workouts, F.cfg.w].filter((l, i, a) => Array.isArray(l) && a.indexOf(l) === i)) { const k = l.findIndex(x => x.id === w.id); if (k >= 0) l[k] = { ...w }; else l.push({ ...w }); }
  F.queue.push({ id: 't' + F.newId(), tpl: w }); F.out.push({ k: 'tpl' }, { k: 'send' }); F.cues.push('done');
}
/* ---- 1.13.5 (the owner: "that you can see your last activities on the watch"): the history. After a save the flow asks for it (out
 *      'hist' with w: 'rec' run / ride / more, 'tr' the trainer, 'sum' strength) after the native save ('saveAct' / 'keep'); the app makes
 *      the entry (histAdd) inside its crash guard's try and keeps F.hist in Storage "hist" (a failure there never touches the save). The
 *      newest first, at most HIST_MAX. An entry has a fixed shape (HN values, ~80 bytes in Storage, ~1 KB for all): [sport, name (more:
 *      its label, the trainer: the workout), start (Unix s), local time (MMDDhhmm, from the app), moving s, metres, avg HR, max HR, avg W,
 *      NP, kcal (the trainer: kJ), laps (strength: exercises), sets, 1 = uploaded to RIDEFRAME, the upload's id]. The start menu's MENU
 *      has History (HIST, a list: the sport, its sub line the day, time and distance / key number); START (a tap) opens the entry (HDET),
 *      UP / DOWN go to the one before / after, BACK (START) back to the list; BACK on the list = the menu. Flow.mc histAdd ... ---- */
export const HIST_MAX = 10, HN = 15;
export const H_K = 0, H_N = 1, H_AT = 2, H_LT = 3, H_T = 4, H_D = 5, H_HR = 6, H_HX = 7, H_PW = 8, H_NP = 9, H_KC = 10, H_LAPS = 11, H_SETS = 12, H_UP = 13, H_ID = 14;
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const HLAB = { run: 'Run', ride: 'Ride', trainer: 'Trainer', kraft: 'Strength' };
const hn = v => typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0;
/** a kept entry is used only in its exact shape (an older or broken one is dropped) */
function histOk(e) {
  if (!Array.isArray(e) || e.length !== HN || typeof e[H_K] !== 'string' || typeof e[H_N] !== 'string' || typeof e[H_ID] !== 'string') return false;
  for (let i = H_AT; i <= H_UP; i++) if (typeof e[i] !== 'number') return false;
  return true;
}
/** Storage "hist" at the start (the app) */
export function setHist(F, l) { F.hist = Array.isArray(l) ? l.filter(histOk).slice(0, HIST_MAX) : []; F.hi = 0; lInval(F); }
/** the entry of the summary just saved (w: 'rec', 'tr', 'sum'), null none; id = the upload's id ('' none), lt = the local MMDDhhmm */
export function histEntry(F, w, id, lt) {
  if (w === 'rec' && F.rsum) {
    const s = F.rsum, k = s.sp, ride = k === 'ride', m = (F.cfg.more || []).find(x => x[0] === s.type);
    return [k, k === 'other' ? (m ? String(m[1]) : labelOf(s.type)) : '', hn(s.start), hn(lt), hn(s.t), hn(s.d), hn(s.hr), hn(s.hx), ride ? hn(s.avgPw) : 0, ride ? hn(s.np) : 0, hn(s.kcal), hn(s.laps), 0, 0, String(id || '')];
  }
  if (w === 'tr' && F.tsum) { const s = F.tsum; return ['trainer', s.wn || '', hn(s.start), hn(lt), hn(s.t), 0, hn(s.hr), hn(s.maxHr), hn(s.avgPw), hn(s.np), hn(s.kj), 0, 0, 0, String(id || '')]; }
  if (w === 'sum' && F.sum) { const s = F.sum, h = s.hr; return ['kraft', '', hn(s.at), hn(lt), hn(s.dur), 0, h ? hn(h.avg) : 0, h ? hn(h.max) : 0, 0, 0, 0, hn(s.exs), hn(s.sets), 0, String(s.id)]; }
  return null;
}
/** adds it on top (at most HIST_MAX kept); false: nothing to add */
export function histAdd(F, w, id, lt) {
  const e = histEntry(F, w, id, lt); if (!e) return false;
  F.hist = [e, ...F.hist].slice(0, HIST_MAX); lInval(F);
  return true;
}
/** the upload with this id went through: its entry shows SENT; true when one changed (the app keeps "hist" again) */
export function histUp(F, id) {
  let r = false; if (!id) return r;
  for (const e of F.hist) if (e[H_ID] === id && e[H_UP] !== 1) { e[H_UP] = 1; r = true; }
  return r;
}
/** the list's row: the sport (more: its label) */
export const histLab = e => HLAB[e[H_K]] || e[H_N] || 'Other';
/** "2 Dec" and "2 Dec 14:05" of the local MMDDhhmm */
export function histDay(lt) { const m = Math.trunc(lt / 1000000), d = Math.trunc(lt / 10000) % 100; return d + ' ' + MON[m >= 1 && m <= 12 ? m - 1 : 0]; }
export function histWhen(lt) { const h = Math.trunc(lt / 100) % 100, m = lt % 100; return histDay(lt) + ' ' + h + ':' + String(m).padStart(2, '0'); }
/** the row's sub line ("long|shorter|short"): the day, the time, the distance or its key number */
export function histSub(e) {
  const day = histDay(e[H_LT]), t = clock(e[H_T]), k = e[H_K];
  const key = e[H_D] >= 100 ? (e[H_D] / 1000).toFixed(1) + ' km' : (k === 'trainer' && e[H_PW] > 0 ? e[H_PW] + ' W' : (k === 'kraft' ? e[H_SETS] + ' sets' : ''));
  return key.length > 0 ? day + ', ' + t + ', ' + key + '|' + day + ', ' + key + '|' + day : day + ', ' + t + '|' + day;
}
/** the local MMDDhhmm of a Date (the app: Gregorian.info of Time.now(), RideframeApp.localStamp) */
export const localStamp = d => (d.getMonth() + 1) * 1000000 + d.getDate() * 10000 + d.getHours() * 100 + d.getMinutes();
/** BACK on the list: the menu, History selected */
function histBack(F) { F.scr = SCR.HOME; F.sel = Math.max(0, homeItems(F).indexOf('hist')); } // 1.13.6: the start list, History selected
/** HDET: UP / DOWN the entry before / after (no wrapping), BACK, START or a tap the list on this entry */
function onHdet(F, ev) {
  const n = F.hist.length;
  if (ev === 'up' || ev === 'down') { if (n > 0) F.hi = clamp(F.hi + (ev === 'down' ? 1 : -1), 0, n - 1); }
  else if (ev === 'back' || ev === 'start' || ev === 'tap') { F.sel = clamp(F.hi, 0, Math.max(0, n - 1)); F.scr = SCR.HIST; }
}
/** BACK on the exercise list: with sets logged the end question, else back to the choice (nothing to lose) */
function pickBack(F) { if (F.sets.length) { F.endConf = false; F.sel = 0; F.scr = SCR.END; } else { const w = workouts(F).length; reset(F); if (w) F.scr = SCR.SMODE; } }
/** answer of one send: res = 'ok' (stored, also for a duplicate), 'drop' (the server refused it for good) or 'retry' (no phone / no server) */
export function sent(F, id, res) {
  if (res !== 'retry') F.queue = F.queue.filter(s => s.id !== id);
  if (F.sum && F.sum.id === id) F.sum.st = res === 'ok' ? 'saved' : res === 'drop' ? 'failed' : 'queued';
  if (res === 'ok') histUp(F, id); // 1.13.5: the history's entry is uploaded
}
export function paired(F, ok, setup, name) {
  F.lc = null; if (!ok) { F.pair.st = 'fail'; return; }
  if (typeof name === 'string') setAcct(F, name);
  F.paired = true; F.pair = { d: [0, 0, 0, 0, 0, 0], i: 0, st: 'enter' }; if (setup) setSetup(F, setup);
  F.sel = 0; F.scr = SCR.HOME; F.cues.push('done'); F.out.push({ k: 'setup' }, { k: 'send' });
}
/** 1.14.0: the paired account's name (POST /api/watch/pair and GET /api/watch/me answer { name }; the watch keeps it in Storage "name"),
 *  the menu's Connected row shows it; at most ACCT_MAX characters, '' none */
export const ACCT_MAX = 40;
export function setAcct(F, n) { F.lc = null; F.acct = typeof n === 'string' ? n.slice(0, ACCT_MAX) : ''; }
/** a setup from the server (or the cache); sessions still in the queue (not on the server yet) go over it, so last time stays the newest */
export function setSetup(F, setup) { F.lc = null; if (setup && Array.isArray(setup.ex)) { const id = curEx(F).id; for (const q of F.queue) if (!q.tpl) keepLast(setup, q);
  F.setup = setup; F.list = order(setup); const i = setup.ex.findIndex(e => e.id === id); F.cur = i < 0 ? 0 : i; } }
/** 27.11.: the ride workouts from the server (GET /api/watch/rides { ftp, rides }, tools/watch-api.mjs; the watch keeps them in Storage
 *  "rides") and the FTP they were made with; an answer without a list keeps the ones there are */
export function setRides(F, l, ftp) { F.lc = null; if (Array.isArray(l)) F.rides = l.filter(w => w && typeof w.id === 'string' && Array.isArray(w.s) && typeof w.n === 'string').slice(0, 30); if (ftp > 0) F.ftp = Math.round(ftp); }
/** the trainer's workout list: the built-in 30 / 15 first when the server has not sent it (yet), then the server's */
export const rides = F => F.rides.some(w => w.id === WK_FB_ID) ? F.rides.slice() : [wkFallback(F.ftp), ...F.rides];
export const FREE_RIDE = 'Free ride (ERG)';
/* ---- 27.11.6 (the owner): TPICK is a chooser in three steps: Free ride / Training (tlev 0), the training's categories that have
 *      workouts (tlev 1), the category's workouts with their length (tlev 2, F.tcat). The server sends each workout's category as "c"
 *      (tools/watch-api.mjs rideWorkouts, js/workouts.js rideCat); one without it (an older cache) is under Other. ---- */
export const TRAINING = 'Training';
export const CATS = [['e', 'Endurance'], ['t', 'Threshold'], ['v', 'VO2max'], ['a', 'Anaerobic'], ['f', 'FTP test'], ['o', 'Other']];
export const catOf = w => CATS.some(c => c[0] === w.c && c[0] !== 'o') ? w.c : 'o';
/** the categories with workouts, in CATS order (codes) */
export const tCats = F => { const l = rides(F); return CATS.filter(([k]) => l.some(w => catOf(w) === k)).map(c => c[0]); };
export const catName = k => (CATS.find(c => c[0] === k) || CATS[CATS.length - 1])[1];
/** the workouts of category F.tcat: indices into rides(F) */
export const tRows = F => { const r = []; rides(F).forEach((w, i) => { if (catOf(w) === F.tcat) r.push(i); }); return r; };
/** "Workout done" shows this long on the ERG page */
export const WK_DONE_S = 30;
/** a new config from the phone (GET /api/watch/config); a running recording keeps its pages */
export function setConfig(F, cfg) { F.lc = null; if (cfg && cfg.run && cfg.ride && cfg.other) F.cfg = cfg; }

/* ---- run, ride and the other sports: data pages, route page, laps, pause, segment popup ---- */
/** the sport's settings: { p: pages, map, seg, pause, vib } (1.13.4: an older config's "lap" is ignored) (other: pages only, no route, no segments) */
export const sportCfg = (F, sp = F.sp) => sp === 'other' ? { map: 0, seg: 0, pause: 0, vib: 1, ...F.cfg.other } : F.cfg[sp];
/** the pages while recording: the data pages (only known fields, none left: no page), 1.12.2 a map screen (["map"]) as 'map' (the route
 *  page with a route, else the track); an older config (no map screen, "map" on): the route page ('route') last while a route is loaded */
export const recPages = F => { const c = sportCfg(F), fs = FIELDS[F.sp] || FIELDS.other;
  const p = c.p.map(x => x[0] === 'map' ? 'map' : x.filter(f => fs[f] && f !== 'map')).filter(x => x === 'map' || x.length);
  return [...p, ...(c.map && F.route && !p.includes('map') ? ['route'] : [])]; };
export function newRec(now) { return { st: 'run', start: now, t: 0, d: 0, v: 0, hr: 0, hrMax: 190, cad: 0, pw: 0, p3: [], pwSum: 0, p30: [], np4: 0, npN: 0, gain: 0, kcal: 0, auto: false, mv: 0, pg: 0, lapT0: 0, lapD0: 0, laps: [],
  // 1.12.: heart rate sums (the lap's average), the lap's start sums and max, the finished lap shown (lv) and the page it opened (lpg); the
  // altitude, the gradient's points and value, the elevation profile (el, a point every elDm metres from elD on); the batteries; the fuel times
  hrS: 0, hrN: 0, hx: 0, lapP0: 0, lapH0: 0, lapN0: 0, lhMax: 0, lv: null, lpg: null, alt: null, gq: [], gr: null, el: [], elD: 0, elDm: EL_M, batt: -1, pmBatt: -1, drI: 0, drk: 0, eaI: 0, eak: 0,
  // 1.12.2: the track for the map screen (trk: [x east, y north] m from the start, a point every trDm metres from trD on); the pool swim
  trk: [], trD: 0, trDm: TRK_M, lens: 0, strk: 0, restS: -1 }; }
/** 1.12.2: the map screen's track: a point each TRK_M metres, at most TRK_MAX (then every other one goes and the step doubles) */
export const TRK_M = 25, TRK_MAX = 120;
function trackPt(R, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || R.d < R.trD && R.trk.length) return;
  R.trk.push([Math.round(x), Math.round(y)]); R.trD = R.d + R.trDm;
  if (R.trk.length > TRK_MAX) { const l = R.trk[R.trk.length - 1]; R.trk = R.trk.filter((p, i) => i % 2 === 0); if (R.trk[R.trk.length - 1] !== l) R.trk.push(l); R.trDm *= 2; }
}
/** 1.12.: the elevation profile: a point each EL_M metres, at most EL_MAX (then every other one goes and the step doubles); the gradient
 *  over the last GRADE_M metres (points at least GRADE_DM apart), shown from GRADE_MIN metres on; the fuel banner FUEL_S seconds */
export const EL_M = 50, EL_MAX = 64, GRADE_M = 100, GRADE_DM = 10, GRADE_MIN = 20, FUEL_S = 10;
function elevPt(R) {
  if (R.alt == null) return;
  if (R.d >= R.elD) { R.el.push(Math.round(R.alt)); R.elD = R.d + R.elDm; if (R.el.length > EL_MAX) { R.el = R.el.filter((x, i) => i % 2 === 0); R.elDm *= 2; } }
  const q = R.gq; if (!q.length || R.d - q[q.length - 1][0] >= GRADE_DM) q.push([R.d, R.alt]);
  while (q.length > 2 && R.d - q[1][0] >= GRADE_M) q.shift();
  const dd = R.d - q[0][0]; R.gr = dd >= GRADE_MIN ? (R.alt - q[0][1]) / dd * 100 : null;
}
/** the ride time is on: a drink / eat reminder due = the banner (F.fuel, FUEL_S s, a tap or BACK closes it) and the cue 'fuel' */
function fuelChk(F, now) {
  const R = F.rec; let k = '';
  if (R.drI > 0 && R.t >= R.drk) { k = 'drink'; while (R.drk <= R.t) R.drk += R.drI; }
  if (R.eaI > 0 && R.t >= R.eak) { k = k ? 'both' : 'eat'; while (R.eak <= R.t) R.eak += R.eaI; }
  if (k) { F.fuel = { k, until: now + FUEL_S }; cue(F, 'fuel'); }
}
/** the index of the lap page in recPages (the page with "lapNo"), -1 none */
export const lapPage = F => recPages(F).findIndex(p => Array.isArray(p) && p.includes('lapNo'));
/** 1.12.: R as the lap page shows it: for LAP_SECS after a lap the lap just finished (its number, time, power, heart rate), else R */
export function lapView(R, now) {
  const v = R && R.lv; if (!v || now >= v.until) return R;
  return { ...R, t: R.lapT0, d: R.lapD0, pwSum: R.lapP0, hrS: R.lapH0, hrN: R.lapN0, lapT0: v.t0, lapD0: v.d0, lapP0: v.p0, lapH0: v.h0, lapN0: v.n0, lhMax: v.hrMax, laps: R.laps.slice(0, -1), done: true };
}
function cue(F, k) { if (!F.rec || sportCfg(F).vib) F.cues.push(k); }
function ready(F, sp, type) { F.sp = sp; F.type = type || ''; F.scr = SCR.READY; if (sp !== 'other' && F.routes == null) F.out.push({ k: 'routes' }); }
/* ---- 1.12.: the outdoor ride's power meter step (PSCAN), like the trainer's (TSCAN): the meter used last connects by itself
 *      (Connected, its watts, NEXT); else the meters found as rows and a last row Skip; nothing found yet: Searching and a SKIP pill
 *      (START). Then the heart rate step (THR, F.hrTo 'ready'), then READY. The meter stays connected for the ride (its power and
 *      battery go into the samples) and is let go when the ride is saved or discarded. ---- */
export const SKIP = 'Skip';
// 1.12.1 (the owner: prefer the meter paired in the watch's own Sensors menu): the app sends 'spw' once a second (Activity.Info.currentPower,
// null = none). While the watch has a power the step shows it (Connected, its watts, NEXT): the watch records it natively, the app's own
// link stays off (let go when the watch's power comes); only without it the app's own scan list (power from the own link goes into the FIT
// file through the app's own fields, Recorder.mc). SPW_S: a value older than this is gone (the app stopped sending)
export const SPW_S = 5;
export const spwOn = (F, now) => F.spw >= 0 && now - F.spwAt <= SPW_S;
function sysPw(F, now, w) {
  if (typeof w === 'number' && Number.isFinite(w) && w >= 0) { F.spw = Math.round(w); F.spwAt = now; if (F.scr === SCR.PSCAN && F.pm.st !== 'off') tStop(F.pm); }
  else { F.spw = -1; pScanIf(F, now); }
}
/** on PSCAN without the watch's power and without the own link: the own scan */
function pScanIf(F, now) { if (F.scr === SCR.PSCAN && !spwOn(F, now) && F.pm.st === 'off') tScan(F.pm, now); }
function pOpen(F, now) { F.sel = 0; F.pcs = 0; F.pcal = ''; F.sp = 'ride'; F.type = ''; F.scr = SCR.PSCAN; pScanIf(F, now); }
function pSkip(F, now) { tStop(F.pm); tHr(F, now, 'ready'); }
function onPScan(F, ev, now, arg) {
  if (spwOn(F, now)) { F.pcal = ''; if (ev === 'start' || ev === 'tap') tHr(F, now, 'ready'); else if (ev === 'back') { F.sel = 0; F.scr = SCR.HOME; } return; } // 1.12.1: the watch's meter, NEXT
  const L = F.pm, v = shown(L), n = L.list.length;
  if (v === 'scan' || v === 'off') {
    F.pcal = ''; F.pcs = 0;
    if (ev === 'back') { tStop(L); F.sel = 0; F.scr = SCR.HOME; return; }
    if (!n) { if (ev === 'start' || ev === 'tap') pSkip(F, now); return; } // nothing found yet: the SKIP pill
    if (ev === 'scroll') { F.sel = clamp(F.sel + Math.round(+arg || 0), 0, n); return; }
    if (ev === 'up') { F.sel = (F.sel + n) % (n + 1); lBtn(F, -1); } else if (ev === 'down') { F.sel = (F.sel + 1) % (n + 1); lBtn(F, 1); }
    else if (ev === 'start' || ev === 'tap' || ev === 'item') { const i = clamp(ev === 'item' ? arg | 0 : F.sel, 0, n); if (i >= n) pSkip(F, now); else tConnect(L, L.list[i].name, now); }
    return;
  }
  if (F.pcal && !pcalShown(F, now)) F.pcal = ''; // the link went meanwhile: its own screen
  if (F.pcal) { onPCal(F, ev, now); return; } // 1.13.5: the calibration's steps
  const cal = v === 'ready' && calOn(L);
  if ((ev === 'up' || ev === 'down') && cal) F.pcs = 1 - F.pcs; // 1.13.5: UP / DOWN: the pill NEXT <-> CALIBRATE
  else if (ev === 'start' || ev === 'tap') { if (v === 'ready' && cal && F.pcs === 1) F.pcal = 'ask'; else if (v === 'ready') tHr(F, now, 'ready'); else if (v === 'conn' || v === 'lost') pSkip(F, now); } // NEXT; connecting: SKIP
  else if (ev === 'back') { tStop(L); L.want = ''; tScan(L, now); F.sel = 0; F.pcs = 0; } // cancel: the list, no automatic connect this time
}
/* ---- 1.13.5 (the owner: a Stages left crank): the power meter's calibration on PSCAN, connected on the app's own link (not with the
 *      watch's own meter: spwOn shows NEXT only). UP / DOWN turn the pill between NEXT and CALIBRATE (one pill where START acts, the
 *      side arc shows the two); START on CALIBRATE: "Crank down" (F.pcal 'ask'), START (CALIBRATE) sends it (js/watchtrainer.js
 *      calStart): Calibrating, then OK with the offset (NEXT rides on) or Failed (RETRY: the prompt again; not supported: NEXT). BACK
 *      on any of them: the connected screen. ---- */
export const pcalShown = (F, now) => !!F.pcal && !spwOn(F, now) && (F.pcal === 'ask' ? shown(F.pm) === 'ready' : shown(F.pm) !== 'scan' && shown(F.pm) !== 'off');
function onPCal(F, ev, now) {
  const L = F.pm, go = ev === 'start' || ev === 'tap';
  if (ev === 'back') { F.pcal = ''; F.pcs = 1; return; }
  if (!go) return;
  if (F.pcal === 'ask') { F.pcal = calStart(L, now) ? 'cal' : ''; return; }
  if (L.cal === 'ok' || L.cal === 'none') { F.pcal = ''; F.pcs = 0; tHr(F, now, 'ready'); } // NEXT
  else if (L.cal === 'fail' || L.cal === 'lost') F.pcal = 'ask'; // RETRY
}
/** the routes from the phone (GET /api/watch/routes: [{ id, name, dist, climb }]), at most 20 */
export function setRoutes(F, list) { F.lc = null; F.routes = (Array.isArray(list) ? list : []).filter(r => r && r.id && r.name).slice(0, 20); }
function openRoutes(F) { const i = F.routeId && F.routes ? F.routes.findIndex(r => r.id === F.routeId) : -1; F.sel = i + 1; F.scr = SCR.RPICK; if (F.routes == null) F.out.push({ k: 'routes' }); }
/** RPICK row i: 0 = no route, else that route (loaded with out 'route', the app answers with setRoute) */
function chooseRoute(F, i) {
  const r = i > 0 && F.routes ? F.routes[i - 1] : null;
  if (!r) { F.routeId = null; setRoute(F, null); }
  else if (F.routeId !== r.id || !F.route) { F.routeId = r.id; F.route = null; F.out.push({ k: 'route', id: r.id }); }
  F.sel = 0; F.scr = SCR.READY;
}
export function lap(F, now) {
  const R = F.rec, l = { t: R.t - R.lapT0, d: R.d - R.lapD0 }; R.laps.push(l);
  R.lv = { t0: R.lapT0, d0: R.lapD0, p0: R.lapP0, h0: R.lapH0, n0: R.lapN0, hrMax: R.lhMax, until: now + LAP_SECS }; // 1.12.: the lap just finished, for the lap page
  R.lapT0 = R.t; R.lapD0 = R.d; R.lapP0 = R.pwSum; R.lapH0 = R.hrS; R.lapN0 = R.hrN; R.lhMax = 0;
  const lp = lapPage(F); // 1.12.: a lap page: it opens for LAP_SECS (then the page before), instead of the orange lap flash
  if (lp >= 0) { R.lpg = { back: R.pg, until: now + LAP_SECS }; R.pg = lp; F.fuel = null; }
  else F.flash = { k: 'lap', n: R.laps.length, t: l.t, d: l.d, until: now + LAP_SECS };
  cue(F, 'lap');
}
/** one second of movement (GPS, sensors): arg = { dt, v (m/s), hr, pw (W), cad, up (m climbed), x / y (1.12.2: m east / north of the start) } */
function sample(F, now, a) {
  const R = F.rec; if (!R || R.st !== 'run') return; const dt = a.dt > 0 ? a.dt : 1, v = Math.max(0, +a.v || 0), c = sportCfg(F);
  const pm = F.sp === 'ride' && shown(F.pm) === 'ready' ? live(F.pm, now) : null; // 1.12.: the power meter's power and cadence over the sample's
  R.v = v; R.hr = a.hr | 0; R.cad = pm && hasCad(F.pm, now) ? pm.cad : +a.cad || 0; R.pw = Math.max(0, pm ? pm.pw : +a.pw || 0); R.p3.push(R.pw); if (R.p3.length > 3) R.p3.shift();
  if (R.hr > 0) F.hr = R.hr;
  if (a.batt >= 0) R.batt = Math.round(a.batt); R.pmBatt = pm ? F.pm.batt : -1; if (Number.isFinite(a.alt)) R.alt = +a.alt; // 1.12.: the batteries, the altitude
  autoPause(R, !!c.pause && F.sp !== 'other', v); if (R.auto) return; // auto pause: the clock stops while standing
  R.t += dt; R.d += v * dt; R.pwSum += R.pw * dt; R.gain += Math.max(0, +a.up || 0);
  if (R.hr > 0) { R.hrS += R.hr * dt; R.hrN += dt; if (R.hr > R.lhMax) R.lhMax = R.hr; if (R.hr > R.hx) R.hx = R.hr; } // 1.13.5: hx the ride's max (history)
  elevPt(R); trackPt(R, +a.x, +a.y); fuelChk(F, now);
  R.kcal += F.sp === 'ride' ? R.pw * dt / 1000 : F.sp === 'run' ? v * dt / 1000 * 70 : dt / 60 * (R.hr > 0 ? Math.max(3, (R.hr - 60) / 10) : 5); // ride: kJ ≈ kcal; run: ~70 kcal/km; else from the heart rate
  if (F.sp === 'ride') { R.p30.push(R.pw); if (R.p30.length > 30) R.p30.shift(); if (R.p30.length === 30) { const m = R.p30.reduce((x, y) => x + y, 0) / 30; R.np4 += m * m * m * m; R.npN++; } }
}
/** 1.13.4: auto pause with hysteresis: below PAUSE_MS it pauses at once; paused, it resumes after RESUME_N samples in a row at RESUME_MS or
 *  more (R.mv counts them; a slower sample starts again). on = the switch (and not a "more" sport) */
export function autoPause(R, on, v) {
  if (!on) { R.auto = false; R.mv = 0; return; }
  if (!R.auto) { if (v < PAUSE_MS) { R.auto = true; R.mv = 0; } return; }
  if (v >= RESUME_MS) { R.mv++; if (R.mv >= RESUME_N) { R.auto = false; R.mv = 0; } } else R.mv = 0;
}
/** the segment popup (the watch's own tracker, js/watchfeed.js = garmin/source/Feed.mc): arg = { k: 'warn' | 'live' | 'end' | 'none', name, len (m), eta (s),
 *  done (m), delta (s, minus = ahead), need (m/s to beat the reference, 0 = out of reach), time (s), pr (warn: PR seconds; end: a new PR), ref ('PR' | 'KOM' | '' = none) } */
function segment(F, now, a) {
  if (a && a.k === 'none') { if (F.seg && F.seg.k !== 'end') F.seg = null; return; } // the watch's tracker: warning over or segment lost (a result stays its 5 s)
  if (!F.rec || !sportCfg(F).seg || !a || !['warn', 'live', 'end'].includes(a.k)) return;
  const was = F.seg; F.seg = { ...a, hide: !!(was && was.k === a.k && was.hide), until: a.k === 'end' ? now + SEG_SECS : 0 };
  if (!was || was.k !== a.k) cue(F, a.k === 'end' && a.pr ? 'pr' : 'seg');
}
/** the route page: where on the route (0..1), metres left, the next turn { dir: 'L' | 'R', in (m), txt } or null */
export function routeInfo(F) {
  const r = F.route, d = F.nav ? F.nav.along : F.rec ? F.rec.d : 0; if (!r || !(r.len > 0)) return null;
  const pos = Math.min(1, d / r.len), t = (r.turns || []).find(x => x.at > d), off = F.nav ? F.nav.off : 0;
  return { pos, left: Math.max(0, r.len - d), turn: t && !off ? { dir: t.dir, in: t.at - d, txt: t.txt || '' } : null, off };
}
/** where on the route the watch is (its own tracking of the GPS against the route): metres along, metres off (0 = on the route) */
export function routeNav(F, along, off) { F.nav = { along: Math.max(0, +along || 0), off: Math.max(0, Math.round(+off || 0)) }; }
/** a route from GET /api/watch/route ({ id, name, dist, p: [[lat, lon]], turns: [[at, L | R | U]] }) -> the route page's form:
 *  points as fractions of the drawing box (0.6 x 0.38 of the screen), one scale for both axes (north up), so a part of the
 *  length is the same part of the drawn line. garmin/source/Feed.mc does the same with flat arrays. */
export const BOX = [.6, .38];
export function routeFace(r) {
  const p = r && Array.isArray(r.p) ? r.p.filter(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])) : []; if (p.length < 2) return null;
  const R = 6371008.8, rad = Math.PI / 180, k = Math.cos(p[0][0] * rad), xy = p.map(([la, lo]) => [(lo - p[0][1]) * rad * k * R, (la - p[0][0]) * rad * R]);
  let len = 0; for (let i = 1; i < xy.length; i++) len += Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
  const xs = xy.map(q => q[0]), ys = xy.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sc = Math.min(BOX[0] / Math.max(1, x1 - x0), BOX[1] / Math.max(1, y1 - y0)), ox = (BOX[0] - (x1 - x0) * sc) / 2, oy = (BOX[1] - (y1 - y0) * sc) / 2;
  const pts = xy.map(([x, y]) => [(ox + (x - x0) * sc) / BOX[0], (oy + (y1 - y) * sc) / BOX[1]]);
  const turns = (Array.isArray(r.turns) ? r.turns : []).filter(t => Array.isArray(t) && t[0] > 0).map(([at, d]) => ({ at, dir: d === 'R' ? 'R' : 'L', txt: d === 'U' ? 'U-turn' : d === 'R' ? 'Turn right' : 'Turn left' }));
  return { id: r.id, name: r.name || 'Route', len: r.dist > 0 ? r.dist : len, pts, turns };
}
export function setRoute(F, r) { F.route = r && r.len > 0 && Array.isArray(r.pts) && r.pts.length > 1 ? r : null; }
function begin(F, now) {
  F.rec = newRec(now); F.seg = null; F.nav = null; F.flash = null; F.fuel = null; F.scr = SCR.REC; F.last = F.sp === 'other' ? 'more' : F.sp;
  if (F.sp === 'ride') { const c = sportCfg(F), dr = c.dr ?? FUEL_DEF.drink, ea = c.ea ?? FUEL_DEF.eat; F.rec.drI = dr * 60; F.rec.drk = dr * 60; F.rec.eaI = ea * 60; F.rec.eak = ea * 60; } // 1.12.: the fuel reminder (an older config: the defaults)
  cue(F, 'start');
}
function saveRec(F, now) {
  const R = F.rec; F.rsum = { sp: F.sp, type: F.type, t: R.t, d: R.d, laps: R.laps.length + (R.d - R.lapD0 > 10 ? 1 : 0), kcal: R.kcal, avgPw: R.t ? R.pwSum / R.t : 0, gain: R.gain, start: R.start,
    hr: R.hrN > 0 ? Math.round(R.hrS / R.hrN) : 0, hx: R.hx, np: R.npN > 0 ? Math.round(Math.pow(R.np4 / R.npN, .25)) : 0 }; // 1.13.5: for the history
  F.out.push({ k: 'saveAct', sum: F.rsum }, { k: 'hist', w: 'rec' }); F.rec = null; F.seg = null; F.flash = null; F.fuel = null; tStop(F.pm); F.scr = SCR.RSUM; F.cues.push('done'); // 1.13.5: the native save first, then the history
}

/* ---- 1.13.2 (the owner on the fenix 8: "I cannot stop. I pressed every button. I want: when I pause, press top right once, and then
 *      choose Save or Discard or continue"): one pause screen in every mode (run, ride, more, the trainer's ride, strength free and guided).
 *      START (top right) stops the recording (the clock, the trainer down to W_PAUSE) and opens it: a list in menu style, Resume
 *      (selected) / Save / Discard, its title the sport and the time. UP / DOWN move, START or a tap does the row, BACK = Resume. Save
 *      saves at once (the summary); Discard asks once on the same screen: Keep (selected) / Discard, BACK = Keep. No hold to finish any
 *      more. Taps within CONF_MS of the screen opening or changing step are dropped (a finger already on the glass). Flow.mc pause ... ---- */
export const PAUSE_ROWS = ['Resume', 'Save', 'Discard'], PAUSE_CONF = ['Keep', 'Discard'], CONF_MS = 600;
/** pauses the recording (run / ride / more / the trainer: START; strength: the menu's Pause, START on the rest). Strength: the clock and a running rest stop. */
export function pause(F, now) {
  const from = F.scr === SCR.MENU ? F.back : F.scr;
  F.pz = { from, sel0: F.sel, at: now, conf: false, ms: F.ms || 0 };
  if (F.rec) { F.rec.st = 'pause'; cue(F, 'stop'); } else if (F.tr) tPause(F, now); else cue(F, 'stop');
  F.flash = null; F.sel = 0; F.scr = SCR.PAUSE;
}
function resume(F, now) {
  const P = F.pz; F.pz = null;
  if (F.rec) { F.rec.st = 'run'; F.scr = SCR.REC; cue(F, 'start'); }
  else if (F.tr) { tResume(F, now); F.scr = SCR.TREC; }
  else { const d = Math.max(0, now - P.at); F.pauseT += d; if (F.restEnd) F.restEnd += d; F.scr = P.from; F.sel = P.sel0; cue(F, 'start'); }
}
/** Save: run / ride / more: the activity; the trainer: the ride (tFinish); strength: the session, its time without the pauses */
function savePaused(F, now) {
  const P = F.pz; F.pz = null;
  if (F.rec) saveRec(F, now); else if (F.tr) tFinish(F, now); else { F.pauseT += Math.max(0, now - P.at); finish(F, now); }
}
function discardPaused(F) {
  F.pz = null;
  if (F.rec) { F.rec = null; F.seg = null; F.flash = null; F.fuel = null; tStop(F.pm); F.sel = 0; F.scr = SCR.HOME; } else if (F.tr) tDiscard(F); else reset(F);
}
/** the pause list's row i (START, a tap): Resume / Save / Discard (asks), on the confirm step Keep / Discard */
function pzItem(F, i, now) {
  const P = F.pz;
  if (P.conf) { if (i === 1) discardPaused(F); else { P.conf = false; F.sel = 0; P.ms = F.ms || 0; } }
  else if (i === 0) resume(F, now); else if (i === 1) savePaused(F, now); else { P.conf = true; F.sel = 0; P.ms = F.ms || 0; }
}
/** BACK on the pause list: Resume; on the confirm step: Keep */
function pzBack(F, now) { const P = F.pz; if (P.conf) { P.conf = false; F.sel = 0; P.ms = F.ms || 0; } else resume(F, now); }
/** a tap on the pause screen within CONF_MS of it opening or changing step (ms = the tap's System.getTimer()): dropped */
export const pzGuard = (F, ms) => F.scr === SCR.PAUSE && !!F.pz && ms >= F.pz.ms && ms - F.pz.ms < CONF_MS;
/** the elapsed time shown on the pause screen: the moving time, the trainer's ride time, strength: the session time without pauses */
export const pausedTime = F => F.rec ? F.rec.t : F.tr ? F.tr.t : F.pz ? Math.max(0, F.pz.at - F.start - F.pauseT) : 0;

/* ---- 1.13.2: the buttons, pressed and released (garmin/source/FlowDelegate.mc KeyPad, js/watchsim.js kDown / kUp). The owner's
 *      fenix 8: a short START came out as "START held" (it acts only on the set screen) and was lost: the app acted on the release, a hold
 *      timer marked the key held, and a slow watch handled the release after the timer. Now a key with no hold meaning on the screen acts
 *      when it goes down (keyNow: START everywhere but the set screen, BACK while recording, on the trainer's ride and the pause screen);
 *      the others wait: a hold is only taken by a timer that runs on time (at most KEY_LATE ms after it was due), a late one checks again
 *      KEY_RECHECK later, so a release queued behind it comes first and is a short press. Every press is delivered exactly once. ---- */
export const K_UP = 0, K_DOWN = 1, K_START = 2, K_BACK = 3;
export const KEY_HOLD = [500, 500, 700, 700], KEY_REP = 350, KEY_LATE = 150, KEY_RECHECK = 50;
const KEY_EV = ['up', 'down', 'start', 'back'], KEY_HELD = ['upHold', 'downHold', 'startHold', 'menu'];
/** the key acts when it goes down on screen scr (it has no hold meaning there) */
export const keyNow = (scr, k) => k === K_START ? scr !== SCR.SET : k === K_BACK && (scr === SCR.REC || scr === SCR.TREC || scr === SCR.PAUSE);
/** the buttons' state: the key down (-1 none), since when (ms), held (its hold event went), sent (it acted on the press), due (the hold timer's next check, 0 none) */
export const newKeys = () => ({ k: -1, at: 0, held: false, sent: false, due: 0 });
/** key k went down at ms; at = it acts now (keyNow). The event to send now, or null; K.due: arm the timer for then */
export function keyDown(K, k, ms, at) {
  if (K.k === k) return null; // the same key again before its release (a repeat, or the key and its behaviour): once
  K.k = k; K.at = ms; K.held = false; K.sent = !!at; K.due = at ? 0 : ms + KEY_HOLD[k];
  return at ? KEY_EV[k] : null;
}
/** the hold timer ran at ms: the hold event, or null (early, or late: checked again at K.due) */
export function keyTimer(K, ms) {
  if (K.k < 0 || !K.due) return null;
  if (ms - K.at < KEY_HOLD[K.k]) { K.due = K.at + KEY_HOLD[K.k]; return null; } // early: armed again for the hold
  if (ms - K.due > KEY_LATE) { K.due = ms + KEY_RECHECK; return null; }           // late: a release may be queued behind it
  K.held = true; K.due = K.k === K_UP || K.k === K_DOWN ? ms + KEY_REP : 0; // UP / DOWN repeat while held, START / BACK once
  return KEY_HELD[K.k];
}
/** key k came up at ms: the short press (null: it acted on the press, or was held, or is not the key down) */
export function keyUp(K, k, ms) {
  if (k !== K.k) return null;
  const short = !K.sent && !K.held; K.k = -1; K.due = 0;
  return short ? KEY_EV[k] : null;
}

/* ---- 23.11.: the indoor trainer (ERG). The link (js/watchtrainer.js) finds, connects and controls the trainer; the ride counts one
 *      second at a time on the tick (not while paused) and keeps the series for the upload. ---- */
function tOpen(F, now) { F.sel = 0; F.tw = -1; F.twd = -1; F.tnone = false; F.scr = SCR.TSCAN; if (F.link.st === 'off') tScan(F.link, now); }
/** 1.12.: SKIP on the trainer's list: a ride without a trainer (no ERG, no power; time and heart rate), the heart rate step next */
function tSkip(F, now) { tStop(F.link); F.tnone = true; tHr(F, now, 'tpick'); }
/** the ride starts: free ERG at the last target, or the workout chosen on TPICK (F.tw: 0 = free, k = rides(F)[k - 1]) at its first target */
function tBegin(F, now) {
  const k = F.tw, l = rides(F), W = k > 0 && k <= l.length ? newWk(l[k - 1]) : null; F.tw = -1; F.wk = W; F.wkSum = W; F.wkDone = 0;
  F.tr = newRide(now, W ? clamp(wkTarget(W, 0), W_MIN, W_MAX) : F.tTgt); F.tr.zb = F.hrZ; F.tsum = null; F.tbody = null; setTarget(F.link, F.tr.tgt, now); F.last = 'trainer'; F.scr = SCR.TREC; F.cues.push('start');
}
/* ---- 27.11.: a workout on the trainer (js/watchtrainer.js newWk ...): the watch steps through it by the ride's clock (R.t, so a pause keeps
 *      the place), each new target goes to the trainer at once (a ramp once a second), 3-2-1 before a hard step ('set'), one at its end
 *      ('stop'); + / - move the hard or the easy offset; at the end free ERG at an easy target and "Workout done". ---- */
function wkApply(F, now) { const W = F.wk, R = F.tr; const w = clamp(wkTarget(W, R.t), W_MIN, W_MAX); if (w !== R.tgt) { R.tgt = w; if (R.st === 'run') setTarget(F.link, w, now); } }
function wkEnd(F, now) { const W = F.wk, R = F.tr, w = wkEasy(W); F.wk = null; F.wkDone = now + WK_DONE_S; R.tgt = w; R.pg = 0; newBlock(R); if (R.st === 'run') setTarget(F.link, w, now); F.cues.push('done'); } // the target page says "Workout done" (the workout page is gone)
/** one second of the workout (after the ride counted it) */
function wkSec(F, now) {
  const W = F.wk, R = F.tr; if (!W || !R) return;
  const i0 = W.i; wkAt(W, R.t);
  if (W.i >= W.dur.length) { wkEnd(F, now); return; }
  if (W.i !== i0) { newBlock(R); if (W.hard[i0] && !W.hard[W.i]) F.cues.push('stop'); }
  const left = wkLeft(W, R.t);
  if (W.i + 1 < W.dur.length && W.hard[W.i + 1] && !W.hard[W.i] && left >= 1 && left <= 3) F.cues.push('set');
  wkApply(F, now);
}
/** + / - in a workout: d W on the offset of the step now (hard or easy), sent at once (paused: on the resume) */
function wkStep(F, d, now) { wkTune(F.wk, d); wkApply(F, now); }
/** 1.13.1: the SKIP page's pill: the step now ends, the next one starts at once (its target to the trainer, a tap felt); the page stays,
 *  so more steps can be skipped; on the last step nothing (js/watchtrainer.js wkSkip: ended early, not done) */
function wkSkipNow(F, now) { const W = F.wk, R = F.tr; if (!W || !R || !wkSkip(W, R.t, F.hr)) return; newBlock(R); F.cues.push('tap'); wkApply(F, now); }
/** + / - d W (the target page's + / -, UP / DOWN held): a workout the offset of the step now (27.11.), a free ride the target on
 *  the grid of |d| */
function tPlus(F, d, now) { const R = F.tr; if (F.wk) wkStep(F, d, now); else tTarget(F, nextBy(R.tgt, d > 0 ? 1 : -1, d > 0 ? d : -d), now); }
/** a new target: shown at once, sent when the line is free (latest wins); while paused it waits for the resume */
function tTarget(F, w, now) { const R = F.tr; if (w === R.tgt) return; R.tgt = w; F.tTgt = w; newBlock(R); if (R.st === 'run') setTarget(F.link, w, now); }
/** pause: the clock stops and the trainer goes down to W_PAUSE (easy to spin, no ERG spiral when the legs start again); resume: the target again */
function tPause(F, now) { F.tr.st = 'pause'; setTarget(F.link, W_PAUSE, now); F.cues.push('stop'); }
function tResume(F, now) { F.tr.st = 'run'; setTarget(F.link, F.tr.tgt, now); F.cues.push('start'); }
function tFinish(F, now) {
  const R = F.tr; if (!R.t) { tDiscard(F); return; }
  const W = F.wkSum; if (W) wkClose(W); // 27.11.4: the workout's numbers stay for the summary (also once it is over: wkEnd)
  F.wk = null; F.wkSum = null; F.wkDone = 0; const sum = rideSum(R); F.tbody = rideBody(R, sum, F.newId(), now); F.tsum = rideReport({ ...sum, name: F.link.name }, R, W);
  F.out.push({ k: 'saveAct', sum: { sp: 'trainer', ...sum } }, { k: 'trainer' }, { k: 'hist', w: 'tr' }); tStop(F.link); F.tr = null; F.sel = 0; F.scr = SCR.TSUM; F.cues.push('done');
}
function tDiscard(F) { tStop(F.link); F.tr = null; F.wk = null; F.wkSum = null; F.wkDone = 0; F.tnone = false; F.sel = 0; F.scr = SCR.HOME; }
/** the ride's seconds up to now (at most 5 at once, a longer gap is not made up) */
function tSecs(F, now) {
  const R = F.tr; if (!R) return; if (now - R.ts > 5) R.ts = Math.floor(now) - 5;
  while (R.ts + 1 <= now) { R.ts++; if (R.st === 'run') { const d = live(F.link, now); rideSec(R, d.pw, d.cad, F.hr); if (F.wkSum) wkRec(F.wkSum, R.t, d.pw, F.hr, R.tgt); wkSec(F, now); } }
}
/** TSCAN: the list while searching (UP / DOWN, drag, START or a tap connects), else the state with START to ride */
function onTScan(F, ev, now, arg) {
  const L = F.link, v = shown(L), n = L.list.length;
  if (v === 'scan' || v === 'off') { // 1.12.: the last row Skip (a ride without a trainer); nothing found yet: the SKIP pill (START)
    if (ev === 'scroll') { F.sel = clamp(F.sel + Math.round(+arg || 0), 0, n); return; }
    if (ev === 'back') { tStop(L); F.twd = -1; F.sel = 0; F.scr = SCR.HOME; return; }
    if (!n) { if (ev === 'start' || ev === 'tap') tSkip(F, now); return; }
    if (ev === 'up') { F.sel = (F.sel + n) % (n + 1); lBtn(F, -1); } else if (ev === 'down') { F.sel = (F.sel + 1) % (n + 1); lBtn(F, 1); }
    else if (ev === 'start' || ev === 'tap' || ev === 'item') { const i = clamp(ev === 'item' ? arg | 0 : F.sel, 0, n); if (i >= n) tSkip(F, now); else tConnect(L, L.list[i].name, now); }
    return;
  }
  // 27.11.7 (the owner's order): connected, START (a tap, UP / DOWN) = the heart rate step, then the choice (TPICK), then the ride
  // (refused: ride anyway, the power is recorded). A choice made while the link was lost (F.tw) rides at once once it is back
  const go = v === 'ready' || v === 'refused';
  if (ev === 'start' || ev === 'tap' || ev === 'up' || ev === 'down') { if (go && F.tw >= 0 && (ev === 'start' || ev === 'tap')) tBegin(F, now); else if (go) tHr(F, now, 'tpick'); }
  else if (ev === 'back') { tStop(L); L.want = ''; F.tw = -1; tScan(L, now); F.sel = 0; } // cancel: back to the list, no automatic connect this time
}
/* ---- 27.11.2: the heart rate step (THR), 27.11.7: between the connected trainer and the choice (TPICK). A watch app cannot pair a strap (the watch's own Sensors menu
 *      does), so the step only waits for a heart rate: one that came in the last HR_LIVE_S seconds is shown HR_SHOW_S seconds, then
 *      the choice opens by itself; START (a tap) opens it at once, with or without one; BACK = the trainer's state.
 *      BACK on the choice's first step = the trainer's state too (not this step: it would move on again by itself). ---- */
export const HR_LIVE_S = 15, HR_SHOW_S = 2;
export const hrOn = (F, now) => F.hr > 0 && now - F.hrAt <= HR_LIVE_S;
/** to = what follows the step: 'tpick' (the trainer: the choice) or 'ready' (1.12.: the outdoor ride after the power meter) */
function tHr(F, now, to) { F.sel = 0; F.hrTo = to; F.thr = hrOn(F, now) ? now : 0; F.scr = SCR.THR; }
function hrNext(F, now) { if (F.hrTo === 'ready') ready(F, 'ride', ''); else tPick(F, now); }
function onTHr(F, ev, now) {
  if (ev === 'start' || ev === 'tap') hrNext(F, now);
  else if (ev === 'back') { // the step before: the power meter's / the trainer's state (skipped: its list again)
    const pmS = F.hrTo === 'ready'; F.sel = 0; F.tnone = false; F.scr = pmS ? SCR.PSCAN : SCR.TSCAN; if (pmS) pScanIf(F, now); else if (F.link.st === 'off') tScan(F.link, now);
  }
}
function tPick(F, now) {
  if (F.twd >= 0) { const k = F.twd; F.twd = -1; tChoose(F, k, now); return; } // 1.12.: today's workout: no chooser, it starts
  const l = rides(F), w = F.tw > 0 ? l[F.tw - 1] : null; // the choice made before: its category's list with it selected
  if (w) { F.tcat = catOf(w); F.tlev = 2; F.sel = Math.max(0, tRows(F).indexOf(F.tw - 1)); } else { F.tlev = 0; F.sel = 0; }
  F.scr = SCR.TPICK;
}
/** TPICK row i on its step: Free ride (chosen at once) or Training, a category, a workout (chosen) */
function tSel(F, i, now) {
  if (F.tlev === 0) { if (i === 0) tChoose(F, 0, now); else { F.tlev = 1; F.sel = 0; } }
  else if (F.tlev === 1) { const c = tCats(F); F.tcat = c[i] || 'o'; F.tlev = 2; F.sel = 0; }
  else { const r = tRows(F); if (i < r.length) tChoose(F, r[i] + 1, now); }
}
/** BACK on TPICK: one step up (the category / Training selected), from the first step the trainer's state */
function tUp(F) {
  if (F.tlev === 2) { F.tlev = 1; F.sel = Math.max(0, tCats(F).indexOf(F.tcat)); }
  else if (F.tlev === 1) { F.tlev = 0; F.sel = 1; }
  else { F.sel = 0; F.scr = SCR.TSCAN; } // the trainer's state, still connected
}
/** TPICK row i: 0 = free ride, else that workout; connected: the ride starts, else back to the trainer's state until it is */
function tChoose(F, i, now) { F.tw = i; const v = shown(F.link); if (v === 'ready' || v === 'refused' || F.tnone) tBegin(F, now); else { F.sel = 0; F.scr = SCR.TSCAN; } }
/** TREC (28.11., the owner's first ride: "UP / DOWN must page like Garmin's own activity screens"): UP / DOWN = the previous / next page
 *  (wrapping; swipe down / up the same), UP / DOWN held = + / - one step of the current size (repeating while held, 'tick' each), the - / +
 *  touch zones of the target page (item 0 / 1) = one step, a tap on its target (item 2) = step size 5 / 10 / 25; a tap on another page =
 *  back to the target page; 1.13.2: START = the pause screen (Resume / Save / Discard); BACK, swipes left / right, MENU: nothing (the ride
 *  has no laps; the menu TEND is gone, a stray BACK changes nothing) */
function onTRec(F, ev, now, arg) {
  const R = F.tr; if (!R) { F.scr = SCR.HOME; return; }
  const n = tPages(F).length, plus = ev === 'upHold' || (ev === 'item' && arg === 1), minus = ev === 'downHold' || (ev === 'item' && arg === 0);
  if (plus || minus) {
    const t0 = R.tgt;
    tPlus(F, plus ? R.step : -R.step, now);
    if (ev !== 'item' && R.tgt !== t0) F.cues.push('tick'); // held on any page: felt, not only seen
  }
  else if (ev === 'item' && arg === 3) { if (tPage(F) === 'skip') wkSkipNow(F, now); } // 1.13.1: the SKIP pill (touch only, no button skips)
  else if (ev === 'item') R.step = nextStep(R.step);
  else if (ev === 'up' || ev === 'swipeDown') R.pg = (R.pg % n + n - 1) % n;
  else if (ev === 'down' || ev === 'swipeUp') R.pg = (R.pg % n + 1) % n;
  else if (ev === 'start') pause(F, now); // 1.13.2: the pause screen (a paused ride is never on this screen)
  // 1.13.6: a tap on another page does nothing (a sleeve or rain while riding; js/watchtouch.js tapAt sends none there)
}

/** 27.11.4: the summary after a trainer ride (tsPages): UP / DOWN (swipe down / up) = the previous / next page, wrapping, a tap = the next
 *  page; START, BACK (swipe right) or the last page's DONE (FlowDelegate / watchsim: 'done') = done, the start menu */
function onTSum(F, ev) {
  const n = tsPages(F).length;
  if (ev === 'up' || ev === 'swipeDown') F.sel = (F.sel % n + n - 1) % n;
  else if (ev === 'down' || ev === 'swipeUp' || ev === 'tap') F.sel = (F.sel % n + 1) % n;
  else if (ev === 'start' || ev === 'back' || ev === 'done') { F.sel = 0; F.scr = SCR.HOME; }
}

/** every input: ev = up, down, upHold, downHold, start, startHold (START held: weight <-> reps), done (the set screen's DONE pill), back, menu,
 *  swipeUp, swipeDown, swipeLeft, swipeRight, scroll (a finger dragged over a list or the summary, arg = rows, + = on down the list), tap, item (arg = index),
 *  wheel (23.11.7: a finger dragged over the set screen's kg / reps or the trainer's target, arg = [column 0 kg / 1 reps, steps, + = finger up = more]),
 *  focus (arg = 0 kg / 1 reps / digit), hr (arg = bpm), tick, sample (arg = one second of movement), seg (arg = segment state).
 *  F.ms (1.13.2): the app's System.getTimer() at this input (the watch sets it before every input; the pause screen's tap guard) */
export function handle(F, ev, now, arg) { depth++; if (depth > maxDepth) maxDepth = depth; try { input(F, ev, now, arg); } finally { depth--; } }
/** 27.11.7: how deep handle() was ever entered (1 = never from inside itself; tools/watchtouch-test.mjs) */
let depth = 0, maxDepth = 0;
export const handleDepth = () => maxDepth;
function input(F, ev, now, arg) {
  // 27.11.7 (the Mac build: "Stack Overflow Error" through handle -> flushPress -> handle): flat. A tapped row's pending action and then
  // this input are each one call of step() from here; nothing calls handle() from inside handle() (Connect IQ's stack is small)
  if (ev === 'anim') { // the app's ANIM_MS timer: a row's action once its flash is over, the moving list's next frame
    const p = F.pr; if (p && (p.seen || arg - p.at >= PRESS_MS || arg < p.at)) { F.pr = null; if (p.ev != null) { step(F, p.ev, now, p.arg); lInval(F); } } // 1.13.6: once a frame showed it
    lStep(F, arg); return;
  }
  if (prWait(F) && !QUIET.includes(ev)) { const p = F.pr; F.pr = null; step(F, p.ev, now, p.arg); lInval(F); } // a tapped row's action comes before the next input
  if (ev === 'touch') { touch(F, arg | 0); return; }
  if (ev === 'press') { if (pzGuard(F, arg[4])) { F.hov = null; return; } if (press(F, arg)) step(F, arg[2], now, arg[3]); F.hov = null; lInval(F); return; } // 1.13.2: a tap right after the pause screen opened / changed step: dropped
  if (!QUIET.includes(ev)) F.hov = null;
  const o0 = F.out.length;
  step(F, ev, now, arg);
  if (ev === 'swipeRight') F.out = F.out.filter((o, j) => j < o0 || o.k !== 'exit'); // 1.13.6: a swipe never leaves the app (only the BACK key)
  if (!MOVES.includes(ev) && !((ev === 'ble' || ev === 'pble') && arg && arg.k === 'ind')) lInval(F); // 1.13.1: anything but a movement or the
  // radio's data (several a second on S_TPICK with the trainer connected) may change the list's rows (the screen / step change is in its key)
}
/** 1.13.1: the inputs that only move the selection (or count the clock), never change a list's rows (Flow.mc motion) */
const MOVES = ['drag', 'dragEnd', 'scroll', 'up', 'down', 'upHold', 'downHold', 'tick', 'hr', 'sample'];
/** 1.13.6: the inputs that change a recording's page (UP / DOWN, every swipe) */
const PAGE_EVS = ['up', 'down', 'swipeUp', 'swipeDown', 'swipeLeft', 'swipeRight'];
/** the inputs that do not run a pending row action first (they are no input of the rider's) */
const QUIET = ['tick', 'hr', 'sample', 'seg', 'ble', 'pble', 'spw'];
/** one input (handle() calls it, nothing else does) */
function step(F, ev, now, arg) {
  const ev0 = ev;
  if (ev === 'hr') { F.hr = arg || 0; if (arg > 0) F.hrAt = now; if (F.start && arg > 0) { F.hrN++; F.hrSum += arg; F.hrMax = Math.max(F.hrMax, arg); } return; }
  if (ev === 'sample') { sample(F, now, arg || {}); return; }
  if (ev === 'seg') { segment(F, now, arg); return; }
  if (ev === 'ble') { const w = F.link.want; bleEv(F.link, now, arg); if (F.link.want && F.link.want !== w) F.out.push({ k: 'trainer' }); return; } // the trainer's radio (js/watchtrainer.js)
  if (ev === 'spw') { sysPw(F, now, arg); return; } // 1.12.1: the watch's own power (Activity.Info.currentPower), null = none
  if (ev === 'pble') { const w = F.pm.want; bleEv(F.pm, now, arg); if (F.pm.want && F.pm.want !== w) F.out.push({ k: 'pm' }); return; } // 1.12.: the power meter's radio; out 'pm' keeps its name
  if (ev === 'tick') {
    linkTick(F.link, now); linkTick(F.pm, now); tSecs(F, now); pScanIf(F, now); // 1.12.1: the watch's power gone: the own scan
    if (F.scr === SCR.THR) { const on = hrOn(F, now); if (!on) F.thr = 0; else if (!F.thr) F.thr = now; if (F.thr && now - F.thr >= HR_SHOW_S) { hrNext(F, now); return; } }
    const R = F.rec; // 1.12.: the lap page goes back to the page before, the fuel banner goes
    if (R && R.lpg && now >= R.lpg.until) { if (R.pg === lapPage(F)) R.pg = R.lpg.back; R.lpg = null; }
    if (R && R.lv && now >= R.lv.until) R.lv = null;
    if (F.fuel && now >= F.fuel.until) F.fuel = null;
    if (F.flash && now >= F.flash.until) F.flash = null;
    if (F.seg && F.seg.k === 'end' && now >= F.seg.until) F.seg = null;
    if (F.scr === SCR.REST && now >= F.restEnd) endRest(F, true);
    return;
  }
  if (ev === 'drag') { if (!F.flash) lDrag(F, +arg[0] || 0, arg[1]); return; }
  if (ev === 'dragEnd') { lRelease(F, arg); return; }
  lStop(F); // any other input stops a moving list where it is
  if (F.flash) { F.flash = null; if (ev !== 'menu' && !(ev === 'start' && (F.scr === SCR.REC || F.scr === SCR.TREC || F.scr === SCR.REST)) && !(PAGE_EVS.includes(ev) && (F.scr === SCR.REC || F.scr === SCR.TREC))) return; }
  // 1.13.6: on a recording a page change goes through the lap / PR flash too (the first swipe after a lap only cleared the flash) // the first touch after a record only clears the flash
  // 1.13.4: also on the rest (a PR's flash swallowed the START that pauses: garmin/tests/ZzPauseTest.mc "START: the pause list", strength)
  // 1.13.2: START on a recording always stops it (the lap banner after BACK swallowed the next START: "nothing stops")
  if (ev === 'wheel') { wheel(F, now, arg); return; }
  // 1.13.6: sideways swipes (js/watchtouch.js: SWIPE_X of the screen, from anywhere): on a recording's pages (REC, TREC) left = the next
  // page, right = the page before (never a lap, never a stop); on the paged summaries (SUM, TSUM) left = the next page; elsewhere left =
  // the menu (where there is one), right = BACK (on the start screen nothing: the app is left with the BACK key only, input())
  if ((ev === 'swipeLeft' || ev === 'swipeRight') && (F.scr === SCR.REC || F.scr === SCR.TREC)) ev = ev === 'swipeLeft' ? 'down' : 'up';
  else if (ev === 'swipeLeft' && (F.scr === SCR.SUM || F.scr === SCR.TSUM)) ev = 'down';
  if (ev === 'swipeLeft') ev = 'menu';
  if (ev === 'swipeRight') ev = 'back';
  const s = F.scr, list = LISTS.includes(s), paged = list || s === SCR.REC || s === SCR.SUM || s === SCR.TSCAN;
  if (s === SCR.THR) { onTHr(F, ev, now); return; }
  if (s === SCR.TREC) { onTRec(F, ev, now, arg); return; } // before the swipe mapping: swipe up / down pages there like UP / DOWN
  if (s === SCR.TSUM) { onTSum(F, ev); return; }
  // 23.11.7: a swipe on a list (only when no drag events came: FlowDelegate / watchsim swallow the swipe that ends a drag) moves it
  // SWIPE_ROWS rows with the finger, no wrapping; the data pages and the summary a page; a number counts up
  if ((ev === 'swipeUp' || ev === 'swipeDown') && (list || s === SCR.TSCAN || s === SCR.PSCAN)) { ev = 'scroll'; arg = ev0 === 'swipeUp' ? SWIPE_ROWS : -SWIPE_ROWS; }
  if (ev === 'swipeUp') ev = paged || s === SCR.TODAY ? 'down' : 'up';
  if (ev === 'swipeDown') ev = paged || s === SCR.TODAY ? 'up' : 'down';
  if (s === SCR.TSCAN) { onTScan(F, ev, now, arg); return; }
  if (s === SCR.PSCAN) { onPScan(F, ev, now, arg); return; }
  if (s === SCR.TODAY) { onToday(F, ev, now, arg); return; }
  if (s === SCR.HDET) { onHdet(F, ev); return; }
  if (ev === 'scroll') { // the finger dragged: the list follows it row by row (no wrapping)
    const d = Math.round(+arg || 0); if (list) F.sel = clamp(F.sel + d, 0, Math.max(0, listItems(F).length - 1)); else if (s === SCR.SUM && F.sum) F.sel = clamp(F.sel + d, 0, F.sum.ex.length);
    return;
  }
  if (ev === 'menu') { if (s === SCR.HOME || s === SCR.PICK || s === SCR.SET || s === SCR.REST) openMenu(F); return; }
  if (s === SCR.PAUSE && !F.pz) { F.scr = F.rec ? SCR.REC : F.tr ? SCR.TREC : SCR.HOME; return; }
  if (s === SCR.GLANCE) { if (ev === 'start' || ev === 'tap') { F.sel = 0; F.scr = F.paired ? SCR.HOME : SCR.PAIR; } return; }
  if (s === SCR.READY) {
    if (ev === 'start' || ev === 'tap') begin(F, now);
    else if ((ev === 'up' || ev === 'down') && F.sp !== 'other') openRoutes(F);
    else if (ev === 'back') { F.sel = 0; if (F.sp === 'ride') { F.scr = SCR.PSCAN; pScanIf(F, now); } else F.scr = F.sp === 'other' ? SCR.MORE : SCR.HOME; } // 1.12.: a ride: its power meter step
    return;
  }
  if (s === SCR.REC) {
    const n = recPages(F).length, R = F.rec;
    if (ev === 'up' || ev === 'down') { R.pg = (R.pg + (ev === 'down' ? 1 : n - 1)) % n; R.lpg = null; }
    else if (ev === 'start') pause(F, now);
    else if ((ev === 'back' || ev === 'tap') && F.fuel) F.fuel = null; // 1.12.: BACK or a tap closes the fuel banner (no lap)
    else if (ev === 'back' || ev === 'tap') { if (F.seg && !F.seg.hide) F.seg.hide = true; else if (ev === 'back') lap(F, now); } // BACK = lap (like Garmin); first it closes the segment popup
    return;
  }
  if (list && (ev === 'upHold' || ev === 'downHold')) ev = ev === 'upHold' ? 'up' : 'down'; // 1.13.1: held UP / DOWN on a list: a row per repeat (a release the watch takes late is a hold)
  if (list) {
    const items = listItems(F), n = items.length;
    if (!n) { if (ev === 'back') { if (s === SCR.HIST) histBack(F); else if (s === SCR.MENU) menuBack(F); else if (s === SCR.MORE) F.scr = SCR.HOME; else if (s === SCR.HOME) F.out.push({ k: 'exit' }); else if (s === SCR.RPICK) F.scr = SCR.READY; else if (s === SCR.PICK) pickBack(F); else reset(F); } return; }
    if (ev === 'up') { F.sel = (F.sel + n - 1) % n; lBtn(F, -1); }
    else if (ev === 'down') { F.sel = (F.sel + 1) % n; lBtn(F, 1); }
    else if (ev === 'start' || ev === 'item' || (ev === 'tap' && s !== SCR.PICK && s !== SCR.MENU && s !== SCR.PAUSE)) pickItem(F, ev === 'item' ? clamp(arg | 0, 0, n - 1) : F.sel, now);
    else if (ev === 'back') {
      if (s === SCR.MENU) menuBack(F);
      else if (s === SCR.HOME) F.out.push({ k: 'exit' });
      else if (s === SCR.MORE) { F.sel = 0; F.scr = SCR.HOME; }
      else if (s === SCR.RPICK) { F.sel = 0; F.scr = SCR.READY; }
      else if (s === SCR.PICK) pickBack(F);
      else if (s === SCR.END) { if (F.endConf) { F.endConf = false; F.sel = 2; } else toPick(F, true); } // BACK = keep training
      else if (s === SCR.SAVEQ) reset(F); // = No
      else if (s === SCR.PAUSE) pzBack(F, now); // 1.13.2: BACK = Resume (the confirm step: Keep)
      else if (s === SCR.TPICK) tUp(F);
      else if (s === SCR.HIST) histBack(F); // 1.13.6: the start list, History selected
      else reset(F); // SMODE: the strength screen
    }
    return;
  }
  if (s === SCR.RSUM) { if (ev === 'start' || ev === 'back' || ev === 'tap') { F.rsum = null; F.sel = 0; F.scr = SCR.HOME; } return; }
  if (s === SCR.SET) {
    const timed = curEx(F).t === 'time';
    if (ev === 'up' || ev === 'down') stepValue(F, ev === 'up' ? 1 : -1, false);
    else if (ev === 'upHold' || ev === 'downHold') stepValue(F, ev === 'upHold' ? 1 : -1, true);
    else if (ev === 'focus') F.focus = arg ? 1 : 0; // touch: a tap on the weight or the reps
    else if (ev === 'startHold') { if (!timed) F.focus = 1 - F.focus; } // buttons: START held moves between weight and reps
    else if (ev === 'start') { if (!timed && F.focus === 0) F.focus = 1; else completeSet(F, now); } // START: weight, then reps, then the set is logged
    else if (ev === 'done') completeSet(F, now); // the DONE pill logs at once; a stray tap elsewhere never logs a set
    else if (ev === 'back') toPick(F, true); // 23.11.: BACK goes back: to the exercise list (nothing logged is lost)
    return;
  }
  if (s === SCR.REST) {
    if (ev === 'start') pause(F, now); // 1.13.2: START stops the session (the pause screen); a tap still ends the rest
    else if (ev === 'tap') endRest(F, false);
    else if (ev === 'back') toPick(F, true);
    else if (ev === 'up') { F.restEnd += REST_STEP; F.restLen += REST_STEP; }
    else if (ev === 'down') F.restEnd = Math.max(now + 1, F.restEnd - REST_STEP);
    return;
  }
  if (s === SCR.SUM) { // 23.11.: page 0 the totals, then one page per exercise; done: the question to save it as a workout (when there is one)
    const n = F.sum ? F.sum.ex.length + 1 : 1;
    if (ev === 'up' || ev === 'down') F.sel = (F.sel + (ev === 'down' ? 1 : n - 1)) % n;
    else if (ev === 'start' || ev === 'back' || ev === 'tap') { if (F.saveq) { F.sel = 0; F.scr = SCR.SAVEQ; } else reset(F); }
    return;
  }
  if (s === SCR.PAIR) {
    const P = F.pair; if (P.st === 'sending') return;
    if (P.st === 'fail' && ev !== 'back') P.st = 'enter';
    if (ev === 'up') P.d[P.i] = (P.d[P.i] + 1) % 10;
    else if (ev === 'down') P.d[P.i] = (P.d[P.i] + 9) % 10;
    else if (ev === 'focus') P.i = clamp(arg | 0, 0, 5);
    else if (ev === 'start' || ev === 'tap') { if (P.i < 5) P.i++; else { P.st = 'sending'; F.out.push({ k: 'pair', code: P.d.join('') }); } }
    else if (ev === 'back') { if (P.i > 0) P.i--; else if (F.paired) { F.sel = 0; F.scr = SCR.HOME; } else F.out.push({ k: 'exit' }); }
  }
}
/** 1.12.: TODAY: F.sel 0 = START (the planned workout, else the first suggestion), 1.. = the rows (suggestions); UP / DOWN (swipes)
 *  move, wrapping; START, a tap (the selection) or 'item' i (a tap on the pill / a row) starts that one; BACK = the start menu */
function onToday(F, ev, now, arg) {
  const l = todayList(F), n = l.length;
  if (ev === 'back') { F.sel = 0; F.scr = SCR.HOME; return; }
  if (!n) return;
  if (ev === 'up') F.sel = (F.sel + n - 1) % n; else if (ev === 'down') F.sel = (F.sel + 1) % n;
  else if (ev === 'start' || ev === 'tap' || ev === 'item') todayGo(F, l[clamp(ev === 'item' ? arg | 0 : F.sel, 0, n - 1)], now);
}
/** starts entry e the way its sport starts: trainer = TSCAN -> THR -> the ride with this workout (no chooser: F.twd); ride = the power
 *  meter step; run = READY; strength = its saved / standard workout by id (else the strength choice) */
function todayGo(F, e, now) {
  F.sel = 0;
  if (e.sp === 'trainer') {
    let k = rides(F).findIndex(w => w.id === e.id); const st = todaySteps(F, e);
    if (k < 0 && st) { F.lc = null; F.rides = [...F.rides, { id: e.id, n: e.n, s: st, ...(e.c ? { c: e.c } : {}) }]; k = rides(F).findIndex(w => w.id === e.id); } // its steps came with it
    tOpen(F, now); F.twd = k + 1; // no steps anywhere: 0 = a free ride
  } else if (e.sp === 'ride') pOpen(F, now);
  else if (e.sp === 'run') ready(F, 'run', '');
  else { const w = workouts(F).findIndex(x => x.id === e.id); strength(F, now); if (w >= 0) startPlan(F, w, now); }
}
/* ---- 1.13.1 (the owner's first ride with 1.13.0: "in the workout chooser the touchscreen does not work at all, not even the buttons
 *      scroll"): the list model is made once and kept (F.lc) while the screen, its step (tlev / tcat) and the data stay; every frame and
 *      every drag / timer / button event used to make it again (the chooser: all ride workouts walked several times per frame). Made
 *      again after any input that is not a pure movement (lInval in input()) and when new data comes (setRides, setSetup, setConfig,
 *      setRoutes, setToday, paired). The trainer's / power meter's scan lists (BLE) are never kept. Flow.mc listItems / lInval ---- */
/** the rows of the list on screen (kept: lInval) */
export function listItems(F) {
  const c = F.lc, s = F.scr;
  if (c && c.scr === s && c.lev === F.tlev && c.cat === F.tcat && s !== SCR.TSCAN && s !== SCR.PSCAN) return c.items;
  const items = listBuild(F); F.lc = { scr: s, lev: F.tlev, cat: F.tcat, items, subs: null };
  return items;
}
/** the kept list model is made again on its next use */
export function lInval(F) { F.lc = null; }
/** TPICK's sub line of row i (kept with the list model): Free ride: what it is; Training: its workouts; a category: its workouts; a
 *  workout: its length (js/watchtrainer.js wkDur); null none */
export function tSub(F, i) {
  listItems(F); const c = F.lc;
  if (!c.subs) {
    const l = rides(F), r = c.subs = [];
    if (F.tlev === 0) r.push(T_FREE_SUB, l.length + (l.length === 1 ? ' workout' : ' workouts'));
    else if (F.tlev === 1) for (const k of tCats(F)) { let n = 0; for (const w of l) if (catOf(w) === k) n++; r.push(n + (n === 1 ? ' workout' : ' workouts')); }
    else for (const j of tRows(F)) r.push(Math.trunc((wkDur(l[j].s) + 30) / 60) + ' min');
  }
  return i >= 0 && i < c.subs.length ? c.subs[i] : (F.tlev === 0 ? T_FREE_SUB : (F.tlev === 1 ? '0 workouts' : null));
}
export const T_FREE_SUB = 'One target, + / - change it|One target';
function listBuild(F) {
  const s = F.scr;
  if (s === SCR.MENU) return F.menu;
  if (s === SCR.PICK) return pickRows(F).map(([i]) => F.setup.ex[i].n);
  if (s === SCR.HOME) return homeItems(F).map(k => homeLabel(F, k));
  if (s === SCR.MORE) return F.cfg.more.map(m => m[1]);
  if (s === SCR.SMODE) return [FREE, ...workouts(F).map(w => w.n)];
  if (s === SCR.RPICK) return ['None', ...(F.routes || []).map(r => r.name)];
  if (s === SCR.END) return F.endConf ? ['Keep', `Discard ${F.sets.length} ${F.sets.length === 1 ? 'set' : 'sets'}`] : END_ROWS;
  if (s === SCR.SAVEQ) return F.saveq ? F.saveq.rows : [];
  if (s === SCR.PAUSE) return F.pz && F.pz.conf ? PAUSE_CONF : PAUSE_ROWS;
  if (s === SCR.TSCAN) return F.link.list.length ? [...F.link.list.map(x => x.name), SKIP] : []; // 1.12.: Skip last
  if (s === SCR.PSCAN) return F.pm.list.length ? [...F.pm.list.map(x => x.name), SKIP] : [];
  if (s === SCR.HIST) return F.hist.map(histLab);
  if (s === SCR.TPICK) { const l = rides(F); return F.tlev === 0 ? [FREE_RIDE, TRAINING] : F.tlev === 1 ? tCats(F).map(catName) : tRows(F).map(i => l[i].n); }
  return [];
}
function pickItem(F, i, now) {
  const s = F.scr;
  if (s === SCR.PICK) { const [x, j] = pickRows(F)[i]; if (j >= 0) { F.plan.i = j; F.plan.skip = F.plan.skip.filter(k => k !== j); goPlan(F); } else { if (F.plan) F.plan.on = false; choose(F, x); } }
  else if (s === SCR.MENU) act(F, F.menu[i], now);
  else if (s === SCR.HOME) { const k = homeItems(F)[i]; F.sel = 0; if (k === 'kraft') strength(F, now); else if (k === 'more') F.scr = SCR.MORE; else if (k === 'trainer') tOpen(F, now); else if (k === 'today') F.scr = SCR.TODAY; else if (k === 'ride') pOpen(F, now); else if (k === 'hist') { F.hi = 0; F.scr = SCR.HIST; } else if (k === 'menu') { F.sel = i; openMenu(F); } else ready(F, k, ''); }
  else if (s === SCR.MORE) ready(F, 'other', F.cfg.more[i][0]);
  else if (s === SCR.SMODE) { if (!F.start) F.start = now; if (i === 0) toPick(F, false); else startPlan(F, i - 1, now); }
  else if (s === SCR.RPICK) chooseRoute(F, i);
  else if (s === SCR.END) {
    if (F.endConf) { if (i === 1) reset(F); else { F.endConf = false; F.sel = 2; } } // the second step: Discard for real, or keep
    else if (i === 0) toPick(F, true); else if (i === 1) finish(F, now); else { F.endConf = true; F.sel = 0; }
  }
  else if (s === SCR.PAUSE) pzItem(F, i, now);
  else if (s === SCR.TPICK) tSel(F, i, now);
  else if (s === SCR.HIST) { F.hi = i; F.scr = SCR.HDET; } // 1.13.5: the entry's numbers
  else if (s === SCR.SAVEQ) { const q = F.saveq, k = q.rows.length - 1; if (i < k) saveTpl(F, !q.w || i === 1); reset(F); } // the last row is No
}
function act(F, item, now) {
  if (item === MENU.EX) toPick(F, true);
  else if (item === MENU.SKIP) { F.plan.skip.push(F.plan.i); F.restEnd = 0; const j = nextOpen(F); if (j < 0) finish(F, now); else { F.plan.i = j; goPlan(F); } }
  else if (item === MENU.UNDO) undo(F);
  else if (item === MENU.FIN) finish(F, now);
  else if (item === MENU.PAUSE) pause(F, now);
  else if (item === MENU.SYNC) { F.out.push({ k: 'setup' }, { k: 'send' }); menuBack(F); } // 1.14.0: back on the row it came from (menuBack)
  else if (item === MENU.PAIR || item === MENU.REPAIR) { F.pair = { d: [0, 0, 0, 0, 0, 0], i: 0, st: 'enter' }; F.scr = SCR.PAIR; }
  else if (item.startsWith(ERR_ROW)) { F.err = ''; F.out.push({ k: 'errClr' }); menuBack(F); } // 1.13.4: read: gone
  // MENU.CONN: only says so (nothing happens)
}

/* ---- 25.11.: Garmin's own recovery values (garmin/source/Health.mc healthSnapshot, the server: tools/health-api.mjs) ----
 * The watch reads them once per app start and before each upload and sends POST /api/watch/health { day, t, ss?, bb?, … }.
 * raw = what the watch's APIs gave (null / missing = the device does not have it): { sleepScore, bodyBattery, recoveryMin, stress,
 * restingHr, vo2Run, vo2Bike, trainingStatus, respiration, pulseOx, steps }. Only real values go out: numbers that are finite and
 * in range (rounded like the watch's toNumber), the training status as text; the local day as the watch sees it. */
export const HEALTH_KEYS = [['ss', 'sleepScore', 0, 100], ['bb', 'bodyBattery', 0, 100], ['rt', 'recoveryMin', 0, 10080], ['st', 'stress', 0, 100], ['rhr', 'restingHr', 25, 150],
  ['v2r', 'vo2Run', 10, 100], ['v2b', 'vo2Bike', 10, 100], ['rr', 'respiration', 3, 60], ['spo2', 'pulseOx', 50, 100], ['steps', 'steps', 0, 200000]];
const p2 = n => String(n).padStart(2, '0');
/** now = Unix seconds; returns the upload body, or null when the watch has none of the values */
export function healthBody(raw, now) {
  const d = new Date(now * 1000), o = { day: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, t: now }; let n = 0;
  for (const [k, f, lo, hi] of HEALTH_KEYS) { const v = raw ? raw[f] : null; if (typeof v === 'number' && Number.isFinite(v)) { const x = k === 'rr' ? Math.round(v * 10) / 10 : Math.round(v); if (x >= lo && x <= hi) { o[k] = x; n++; } } }
  const ts = raw ? raw.trainingStatus : null; if (typeof ts === 'string' && ts.trim()) { o.ts = ts.trim().slice(0, 40); n++; }
  return n ? o : null;
}
/** the preview's watch (demo data): a morning after a good night; the demo never sends it */
export const DEMO_HEALTH = { sleepScore: 84, bodyBattery: 78, recoveryMin: 540, stress: 22, restingHr: 47, vo2Run: 53, vo2Bike: 55, trainingStatus: 'Productive', respiration: 13.4, pulseOx: 97, steps: 2310 };
