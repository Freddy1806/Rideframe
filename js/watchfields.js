// What the watch shows and does, set up on the phone (18.11., step 1 of the watch concept): the data fields per sport with
// label, unit and a demo value, the default screens (1.12.2: v 2, screens { lay, f } for round and rectangular devices; v 1 is
// migrated on read), the 20 standard exercises, the "more" sports, the config's strict check and the compact form the watch caches
// (by the watch's version: an older one gets only what it can draw). Pure, no DOM: used by the server (tools/watch-api.mjs), the phone editor
// (js/watchcfg.js), the preview (js/watchsim.js, js/watchflow.js) and the Node tests. garmin/ will carry the same tables.
import { STRAVA, labelOf } from './sports.js';

/** field id -> [label, unit, demo value]; short labels, they sit above a number on a 260 px round screen */
const F = {
  pace: ['Pace', '/km', '5:12'], lapPace: ['Lap pace', '/km', '5:08'], avgPace: ['Avg pace', '/km', '5:15'], dist: ['Distance', 'km', '8.42'], lapDist: ['Lap dist', 'km', '0.62'],
  time: ['Time', '', '43:51'], lapTime: ['Lap time', '', '3:12'], hr: ['Heart rate', 'bpm', '148'], hrZone: ['HR zone', '', 'Z3'], cadence: ['Cadence', 'spm', '172'],
  kcal: ['Calories', 'kcal', '612'], clock: ['Clock', '', '18:42'], climb: ['Climb', 'm', '214'],
  power3s: ['Power 3s', 'W', '248'], power: ['Power', 'W', '252'], avgPower: ['Avg power', 'W', '221'], speed: ['Speed', 'km/h', '32.4'], avgSpeed: ['Avg speed', 'km/h', '29.8'], np: ['NP', 'W', '236'],
  // 1.12. (the outdoor ride's new pages): the lap's power and heart rate (VO2max intervals outdoors: BACK = lap), the lap's number (a
  // 5-field page's header), the gradient, the watch's and the power meter's battery, the fuel reminder; widgets (WIDGETS) draw no number
  lapPower: ['Lap power', 'W', '262'], lapHrMax: ['Lap max HR', 'bpm', '176'], lapHr: ['Lap HR', 'bpm', '168'], lapNo: ['Lap', '', '3'], grade: ['Grade', '%', '4.5'],
  batt: ['Battery', '%', '78'], pmBatt: ['PM battery', '%', '64'], fuel: ['Fuel', '', 'Drink in 6 min'],
  hrBar: ['HR zones', '', 'Z3'], elev: ['Elevation', 'm', '412'],
  // 1.12.2 (the configurator): the map page (a screen of its own: the track so far, with a route the line, the next turn, the km left),
  // the pool swim's values (lengths, metres, pace per 100 m, strokes a minute, the rest at the wall)
  map: ['Map', '', ''], lengths: ['Lengths', '', '42'], swDist: ['Distance', 'm', '1,050'], pace100: ['Pace', '/100m', '1:52'], strokeRate: ['Stroke rate', 'spm', '28'], restT: ['Rest', '', '0:25'],
};
/** 1.12.: the ids that are widgets, not numbers: hrBar (the heart rate zones as a coloured bar, the zone now marked), elev (the ride's
 *  elevation profile so far), 1.12.2 map (the whole screen: a screen with it has no other field). A screen holds at most one; on a round
 *  screen the first field (the narrow top; of 5 the header line) is never one, a 6-field screen (2 x 3 small cells) has none. */
export const WIDGETS = ['hrBar', 'elev', 'map'];
export const isWidget = id => WIDGETS.includes(id);
const pick = (ids, over = {}) => Object.fromEntries(ids.map(k => { const [l, u, demo] = { ...F, ...over }[k]; return [k, isWidget(k) ? { l, u, demo, w: true } : { l, u, demo }]; }));
/** the fields each sport can show, in the order of the phone's picker (1.12.2: run and the other sports got the graphics, swim its own set) */
export const FIELDS = {
  run: pick(['pace', 'lapPace', 'avgPace', 'dist', 'lapDist', 'time', 'lapTime', 'hr', 'hrZone', 'cadence', 'kcal', 'clock', 'climb', 'hrBar', 'elev', 'map']),
  ride: pick(['power3s', 'power', 'avgPower', 'speed', 'avgSpeed', 'dist', 'time', 'hr', 'hrZone', 'cadence', 'climb', 'kcal', 'clock', 'np',
    'lapPower', 'lapTime', 'lapDist', 'lapHrMax', 'lapHr', 'lapNo', 'grade', 'batt', 'pmBatt', 'fuel', 'hrBar', 'elev', 'map'], { lapDist: ['Lap dist', 'km', '4.21'], lapTime: ['Lap time', '', '4:12'], cadence: ['Cadence', 'rpm', '88'], dist: ['Distance', 'km', '42.7'], time: ['Time', '', '1:24:10'], kcal: ['Calories', 'kcal', '1,048'] }),
  swim: pick(['lengths', 'swDist', 'time', 'pace100', 'strokeRate', 'hr', 'restT', 'clock', 'lapTime', 'kcal'], { time: ['Time', '', '32:40'], kcal: ['Calories', 'kcal', '402'], lapTime: ['Lap time', '', '1:54'] }),
  other: pick(['hr', 'hrZone', 'time', 'clock', 'kcal', 'dist', 'speed', 'avgSpeed', 'pace', 'climb', 'lapTime', 'lapDist', 'cadence', 'hrBar', 'elev', 'map'],
    { time: ['Time', '', '52:30'], kcal: ['Calories', 'kcal', '486'], dist: ['Distance', 'km', '3.10'], speed: ['Speed', 'km/h', '5.4'], avgSpeed: ['Avg speed', 'km/h', '4.9'] }),
};
export const SPORTS = ['run', 'ride', 'swim', 'other'];
/** 1.12.2: the value sheet's groups, in this order (a field in none: "Body & other") */
export const GROUPS = [['Power', ['power3s', 'power', 'avgPower', 'np']], ['Heart rate', ['hr', 'hrZone']],
  ['Speed & distance', ['speed', 'avgSpeed', 'pace', 'avgPace', 'pace100', 'dist', 'swDist', 'lengths']], ['Time', ['time', 'clock', 'restT']],
  ['Lap', ['lapTime', 'lapDist', 'lapPace', 'lapPower', 'lapHr', 'lapHrMax', 'lapNo']], ['Terrain', ['climb', 'grade']],
  ['Body & other', ['cadence', 'strokeRate', 'kcal', 'fuel', 'batt', 'pmBatt']], ['Graphics', ['hrBar', 'elev', 'map']]];
export const groupOf = id => (GROUPS.find(g => g[1].includes(id)) || GROUPS[6])[0];
/** 1.12.2: a screen = { lay: the layout (its number of fields), f: the field ids }; round devices (the watch) 1 to 6 fields, rectangular
 *  ones (an Edge) 1 to 10. Up to 8 screens an activity (the map screen counts) */
export const LAYS = { round: [1, 2, 3, 4, 5, 6], rect: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
export const MAX_PAGES = 8, MAX_FIELDS = 6, MAX_RECT = 10, MAX_WORKOUTS = 30, MAX_ITEMS = 20, MAX_MORE = 40, MAX_BYTES = 48e3;
export const LIM = { sets: [1, 10], reps: [1, 100], kg: [0, 500], rest: [0, 600] };
/** the options of each activity (switches; ride's drink / eat and swim's pool in numbers) */
export const OPTS = { run: ['segWarn', 'autoPause', 'vibrate'], ride: ['segWarn', 'autoPause', 'vibrate'], swim: ['vibrate'], other: ['vibrate'] };
/** 1.13.4: the auto lap is gone (laps only by BACK on the watch); a stored or older phone's config may still carry "autoLap": accepted, dropped */
export const GONE = { run: ['autoLap'], ride: ['autoLap'] };
export const NUMS = { ride: { drink: [0, 120], eat: [0, 120] }, swim: { pool: [10, 100] } };

/** sports for "More" on the watch: every Strava type outside the four with their own screens (ride, run, strength, swim) */
export const MORE = Object.keys(STRAVA).filter(k => !['ride', 'trainer', 'run', 'kraft', 'swim'].includes(STRAVA[k][0]));
export { labelOf };

/** the standard exercises of the watch's free mode (20, front squat added 23.11.): [id in js/kraftlib.js, short name, w | bw | time] */
export const TOP = [['bench', 'Bench press', 'w'], ['incline', 'Incline bench press', 'w'], ['ohp', 'Overhead press', 'w'], ['dip', 'Dips', 'bw'], ['push', 'Push-ups', 'bw'],
  ['pull', 'Pull-ups', 'bw'], ['lat', 'Lat pulldown', 'w'], ['row', 'Barbell row', 'w'], ['cable', 'Cable row', 'w'], ['squat', 'Squat', 'w'], ['frontsquat', 'Front squat', 'w'], ['legpress', 'Leg press', 'w'],
  ['dead', 'Deadlift', 'w'], ['rdl', 'Romanian deadlift', 'w'], ['lunge', 'Lunges', 'w'], ['legcurl', 'Leg curl', 'w'], ['calf', 'Calf raise', 'w'], ['curl', 'Biceps curl', 'w'],
  ['tri', 'Triceps pushdown', 'w'], ['lateral', 'Lateral raise', 'w'], ['plank', 'Plank', 'time']].map(([id, n, t]) => ({ id, n, t }));

/** 28.11.: the indoor trainer's pages after the target page (always first, the overview: time left in the step, target and actual watts,
 *  cadence, heart rate): id -> [name, the rider's question it answers]. The config keeps the ones switched on, in their order
 *  ({ trainer: { pages: [...] } }, the watch's compact form "tp"); a config without it (an older phone or server) = all of them.
 *  1.15.2: 'dist'. v: 2 = saved since then. Without it the pages are from before: exactly the old three = never changed, so Distance comes
 *  on at the end; any other choice stays as it is (Distance can be added in the editor). */
export const TRAINER_PAGES = { wk: ['Workout', 'Where am I in the workout, what comes next, how long is left? (only while a workout runs)'],
  body: ['Body', 'How is my body doing: heart rate big, its average and max, cadence, average power, kJ, ride time'],
  stats: ['Stats', 'How did this block and the whole ride go: time and average at this target, ride averages, max, NP'],
  dist: ['Distance', 'How far have I ridden: kilometres big, speed, average power, ride time (on the flat, worked out from the power)'] };
export const TRAINER_DEF = ['wk', 'body', 'stats', 'dist'], TRAINER_V = 2;
const TRAINER_OLD = 'wk,body,stats';
const scr = l => l.map(f => ({ lay: f.length, f: f.slice() }));
const MAP = ['map'];
/** 1.12. (the owner: big numbers, at most 4-5 values a page): the outdoor ride's pages. 1 main: ride time in the header, 3 s power big,
 *  speed, heart rate, distance; 2 training: lap power big, the heart rate zone bar, lap time, cadence; 3 terrain: gradient big, the
 *  elevation profile, ascent, distance; 4 overview: the clock in the header, the fuel reminder, calories, watch and power meter battery;
 *  5 lap (opens for LAP_SECS after a lap): LAP n in the header, lap power big, lap time, the lap's max and average heart rate */
export const RIDE_PAGES = [['time', 'power3s', 'speed', 'hr', 'dist'], ['lapPower', 'hrBar', 'lapTime', 'cadence'], ['grade', 'elev', 'climb', 'dist'],
  ['clock', 'fuel', 'kcal', 'batt', 'pmBatt'], ['lapNo', 'lapPower', 'lapTime', 'lapHrMax', 'lapHr']];
/** 1.12.: the fuel reminder's default minutes (drink, eat; 0 = off), a ride's flags drink / eat; 1.12.2 the pool's length */
export const FUEL_DEF = { drink: 15, eat: 45 }, FUEL_MAX = 120, POOL_DEF = 25;
/** what the watch uses while nothing is stored (v 2, 1.12.2: screens { lay, f }; the map is a screen of its own, last) */
export function defaults() {
  const o = { segWarn: true, autoPause: false, vibrate: true };
  return { v: 2, sports: { run: { scr: scr([['pace', 'dist', 'time', 'hr'], ['lapPace', 'lapDist', 'avgPace', 'hrZone'], MAP]), ...o },
    ride: { scr: scr([...RIDE_PAGES, MAP]), ...o, autoPause: true, ...FUEL_DEF },
    swim: { scr: scr([['time', 'swDist', 'pace100', 'lengths'], ['restT', 'hr', 'strokeRate', 'clock']]), vibrate: true, pool: POOL_DEF },
    other: { scr: scr([['hr', 'time', 'clock', 'kcal']]), vibrate: true } },
    more: ['Walk', 'Hike', 'Yoga', 'Workout'], workouts: [], trainer: { pages: TRAINER_DEF.slice(), v: TRAINER_V } };
}

/* ---- the strict check: everything the phone may PUT, nothing else ---- */
const isObj = o => o && typeof o === 'object' && !Array.isArray(o);
const keysOk = (o, allowed, where) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) throw new Error(`${where}: unknown key "${k}".`); };
const int = (v, [lo, hi], where, step = 1) => { const n = +v; if (typeof v !== 'number' || !Number.isFinite(n) || n < lo || n > hi || Math.round(n / step) * step !== n) throw new Error(`${where}: ${lo} to ${hi}.`); return n; };
const bool = (v, where) => { if (typeof v !== 'boolean') throw new Error(`${where}: true or false.`); return v; };
const text = (v, max, where) => { if (typeof v !== 'string') throw new Error(`${where}: text.`); const s = v.replace(/[\u0000-\u001f<>]/g, '').trim().replace(/\s+/g, ' '); if (!s || s.length > max) throw new Error(`${where}: 1 to ${max} characters.`); return s; };
/** one screen's fields: known to the sport, none twice, at most one widget (a map alone, none on 6 round cells, never a 5's header line) */
function fieldsOk(f, sp, kind, w) {
  const max = kind === 'rect' ? MAX_RECT : MAX_FIELDS;
  if (!Array.isArray(f) || !f.length || f.length > max) throw new Error(`${w}: 1 to ${max} fields.`);
  for (const x of f) if (typeof x !== 'string' || !Object.hasOwn(FIELDS[sp], x)) throw new Error(`${w}: "${String(x).slice(0, 20)}" is not a ${sp} field.`);
  if (new Set(f).size !== f.length) throw new Error(`${w}: a field twice.`);
  if (f.filter(isWidget).length > 1) throw new Error(`${w}: one graphic a screen.`);
  if (f.includes('map') && f.length > 1) throw new Error(`${w}: the map is a screen of its own.`);
  if (kind === 'round' && f.length > 1 && isWidget(f[0])) throw new Error(`${w}: the top field is a number, not a graphic.`); // round: the narrow top (5: the header line)
  if (kind === 'round' && f.length === 6 && f.some(isWidget)) throw new Error(`${w}: no graphic on 6 fields.`);
  return f.slice();
}
function screens(v, sp, kind, where) {
  if (!Array.isArray(v) || !v.length || v.length > MAX_PAGES) throw new Error(`${where}: 1 to ${MAX_PAGES} screens.`);
  return v.map((p, i) => { const w = `${where}[${i}]`; if (!isObj(p)) throw new Error(`${w}: an object.`); keysOk(p, ['lay', 'f'], w);
    int(p.lay, [1, kind === 'rect' ? MAX_RECT : MAX_FIELDS], `${w}.lay`); const f = fieldsOk(p.f, sp, kind, `${w}.f`);
    if (f.length !== p.lay) throw new Error(`${w}: ${p.lay} fields for layout ${p.lay}.`);
    return { lay: p.lay, f }; });
}
/** v 1 (18.11. to 1.12.1: { pages: [{ fields }], map }) -> v 2: the pages as screens, the route page (map: true) as the map screen at the end */
function fromV1(c) {
  if (!isObj(c.sports)) throw new Error('sports: an object.'); keysOk(c.sports, ['run', 'ride', 'other'], 'sports');
  const s = {};
  for (const [sp, o] of Object.entries(c.sports)) {
    const w = 'sports.' + sp; if (!isObj(o)) throw new Error(`${w}: an object.`);
    keysOk(o, sp === 'other' ? ['pages'] : ['pages', 'map', 'segWarn', 'autoLap', 'autoPause', 'vibrate', ...(sp === 'ride' ? ['drink', 'eat'] : [])], w);
    const P = o.pages; if (!Array.isArray(P) || !P.length || P.length > 6) throw new Error(`${w}.pages: 1 to 6 pages.`);
    const sc = P.map((p, i) => { const pw = `${w}.pages[${i}]`; if (!isObj(p)) throw new Error(`${pw}: an object.`); keysOk(p, ['fields'], pw);
      if (!Array.isArray(p.fields) || !p.fields.length || p.fields.length > 5) throw new Error(`${pw}.fields: 1 to 5 fields.`);
      if (p.fields.includes('map')) throw new Error(`${pw}.fields: "map" is not a ${sp} field.`);
      const f = p.fields.slice(); if (f.length > 1 && isWidget(f[0])) [f[0], f[1]] = [f[1], f[0]]; // v 1 allowed a graphic on top of 2 to 4
      return { lay: f.length, f }; });
    const { pages, map, ...rest } = o, mp = map === undefined ? sp !== 'other' : map;
    if (map !== undefined) bool(map, `${w}.map`);
    s[sp] = { scr: mp && sc.length < MAX_PAGES ? [...sc, { lay: 1, f: MAP.slice() }] : sc, ...rest };
  }
  const { v, sports, ...top } = c; return { ...top, v: 2, sports: s };
}
/** checks a whole config from the phone (v 2, or a v 1 one of an older phone / a stored one: migrated); returns { cfg } (a clean v 2 copy) or { error } */
export function validate(c) {
  try {
    if (!isObj(c)) throw new Error('Config must be an object.');
    keysOk(c, ['v', 'sports', 'more', 'workouts', 'trainer'], 'config');
    if (c.v === 1) c = fromV1(c); else if (c.v !== 2) throw new Error('v: 2.');
    if (!isObj(c.sports)) throw new Error('sports: an object.'); keysOk(c.sports, SPORTS, 'sports');
    const out = { v: 2, sports: {}, more: [], workouts: [] }, D = defaults();
    for (const sp of SPORTS) {
      const s = c.sports[sp]; if (s === undefined) { out.sports[sp] = D.sports[sp]; continue; }
      const w = 'sports.' + sp; if (!isObj(s)) throw new Error(`${w}: an object.`);
      const flags = OPTS[sp], nums = NUMS[sp] || {};
      keysOk(s, ['scr', 'rect', ...flags, ...Object.keys(nums), ...(GONE[sp] || [])], w);
      const o = { scr: screens(s.scr, sp, 'round', w + '.scr') };
      if (s.rect !== undefined) o.rect = screens(s.rect, sp, 'rect', w + '.rect'); // an Edge's own screens; none = the watch's, laid out again
      for (const f of flags) o[f] = s[f] === undefined ? D.sports[sp][f] : bool(s[f], `${w}.${f}`);
      for (const [f, r] of Object.entries(nums)) if (s[f] !== undefined) o[f] = int(s[f], r, `${w}.${f}`); // 1.12.: minutes, 0 = off (an older config without them stays as it was)
      out.sports[sp] = o;
    }
    if (c.more !== undefined) { if (!Array.isArray(c.more) || c.more.length > MAX_MORE) throw new Error(`more: up to ${MAX_MORE} sports.`);
      for (const t of c.more) if (typeof t !== 'string' || !MORE.includes(t)) throw new Error(`more: "${String(t).slice(0, 30)}" is not a sport for the watch.`);
      out.more = [...new Set(c.more)]; }
    if (c.workouts !== undefined) {
      if (!Array.isArray(c.workouts) || c.workouts.length > MAX_WORKOUTS) throw new Error(`workouts: up to ${MAX_WORKOUTS}.`);
      const ids = new Set();
      out.workouts = c.workouts.map((x, i) => { const w = `workouts[${i}]`; if (!isObj(x)) throw new Error(`${w}: an object.`); keysOk(x, ['id', 'name', 'items'], w);
        if (typeof x.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(x.id) || ids.has(x.id)) throw new Error(`${w}.id: 1 to 40 letters, digits, _ or -, unique.`); ids.add(x.id);
        if (!Array.isArray(x.items) || x.items.length > MAX_ITEMS) throw new Error(`${w}.items: up to ${MAX_ITEMS} exercises.`);
        return { id: x.id, name: text(x.name, 40, w + '.name'), items: x.items.map((it, j) => { const v = `${w}.items[${j}]`; if (!isObj(it)) throw new Error(`${v}: an object.`);
          keysOk(it, ['ex', 'sets', 'reps', 'kg', 'rest'], v);
          if (typeof it.ex !== 'string' || !/^[\w-]{1,64}$/.test(it.ex)) throw new Error(`${v}.ex: an exercise id.`);
          return { ex: it.ex, sets: int(it.sets, LIM.sets, v + '.sets'), reps: int(it.reps, LIM.reps, v + '.reps'), kg: int(it.kg, LIM.kg, v + '.kg', .25), rest: int(it.rest, LIM.rest, v + '.rest', 5) }; }) }; });
    }
    if (c.trainer !== undefined) { // 28.11.: the trainer's pages, on and in order (none = only the target page)
      if (!isObj(c.trainer)) throw new Error('trainer: an object.'); keysOk(c.trainer, ['pages', 'v'], 'trainer');
      const tv = c.trainer.v; if (tv !== undefined && tv !== TRAINER_V) throw new Error(`trainer.v: ${TRAINER_V}.`);
      const p = c.trainer.pages; if (!Array.isArray(p) || p.length > TRAINER_DEF.length) throw new Error(`trainer.pages: up to ${TRAINER_DEF.length} pages.`);
      for (const x of p) if (typeof x !== 'string' || !TRAINER_DEF.includes(x)) throw new Error(`trainer.pages: "${String(x).slice(0, 20)}" is not a trainer page.`);
      if (new Set(p).size !== p.length) throw new Error('trainer.pages: a page twice.');
      out.trainer = { pages: tv === undefined && p.join() === TRAINER_OLD ? TRAINER_DEF.slice() : p.slice(), v: TRAINER_V }; // 1.15.2: never changed: with Distance
    }
    if (JSON.stringify(out).length > MAX_BYTES) throw new Error('Config too large.');
    return { cfg: out };
  } catch (e) { return { error: e.message }; }
}

/* ---- the watch's form ---- */
/** 1.12.2: the watch app version from which on it draws the 6-field screen, the map screen, swim and the new fields of run / other
 *  (GET /api/watch/config?v=<RF_VERSION>); an older one (no v, or the date versions 27.11.x) gets only what 1.12.1 knows */
export const LAY_VER = [1, 13, 0];
/** 1.15.1: from this version on the watch knows the trainers' names ("tn") and may send the trainer it used ("tr" of an activity) */
export const TN_VER = [1, 15, 1];
/** 1.15.2: from this version on the watch has the trainer's Distance page ("dist" in "tp") */
export const KM_VER = [1, 15, 2];
export function watchKnows(ver, min = LAY_VER) {
  const m = /^(\d{1,3})\.(\d{1,3})(?:\.(\d{1,3}))?$/.exec(String(ver ?? '').trim()); if (!m) return false;
  const v = [+m[1], +m[2], +(m[3] || 0)]; if (v[0] >= 20) return false; // 27.11.7 & co.: the date versions before 1.12
  for (let i = 0; i < 3; i++) if (v[i] !== min[i]) return v[i] > min[i];
  return true;
}
/** the fields of 1.12.1 (garmin/source/Fields.mc): what an older watch draws; it drops any other id, a page of none stays blank */
const OLD = { run: ['pace', 'lapPace', 'avgPace', 'dist', 'lapDist', 'time', 'lapTime', 'hr', 'hrZone', 'cadence', 'kcal', 'clock', 'climb'],
  ride: ['power3s', 'power', 'avgPower', 'speed', 'avgSpeed', 'dist', 'time', 'hr', 'hrZone', 'cadence', 'climb', 'kcal', 'clock', 'np',
    'lapPower', 'lapTime', 'lapDist', 'lapHrMax', 'lapHr', 'lapNo', 'grade', 'batt', 'pmBatt', 'fuel', 'hrBar', 'elev'], other: ['hr', 'hrZone', 'time', 'clock', 'kcal', 'dist'] };
/** an older watch's pages: no map screen (its route page comes with "map"), a 6-field screen as two of 3, only the fields it knows,
 *  no empty page (none left: the default ones) */
function oldPages(scr, sp) {
  const out = [];
  for (const s of scr) { if (s.f[0] === 'map') continue; const f = s.f.filter(x => OLD[sp].includes(x));
    if (f.length === 6) out.push(f.slice(0, 3), f.slice(3)); else if (f.length) out.push(f.length === 5 && isWidget(f[0]) ? f.slice(1) : f); }
  return out.length ? out : oldPages(defaults().sports[sp].scr, sp);
}
/** the form the watch caches (GET /api/watch/config): short keys, flags as 0 / 1, pages as plain id lists, sport labels resolved.
 *  names = exercise id -> short name, for the workouts (the watch also gets them with the strength setup); ver = the watch app's
 *  version (watchKnows: the screens as they are, a map screen as ["map"]; else oldPages). "map" = there is a map screen. tn (1.15.1) = the
 *  account's trainer names { Bluetooth name: name } (js/trainernames.js nickMap), only for a watch from TN_VER on. */
export function compact(cfg, names = null, ver = null, tn = null) {
  const c = validate(cfg).cfg || defaults(), b = v => v ? 1 : 0, nw = watchKnows(ver), S = c.sports;
  const pg = sp => nw ? S[sp].scr.map(s => s.f.slice()) : oldPages(S[sp].scr, sp), mp = sp => b(S[sp].scr.some(s => s.f[0] === 'map'));
  const sp = k => { const s = S[k]; return { p: pg(k), map: mp(k), seg: b(s.segWarn), pause: b(s.autoPause), vib: b(s.vibrate) }; }; // 1.13.4: no "lap" (no auto lap)
  return { v: 1, run: sp('run'), ride: { ...sp('ride'), dr: S.ride.drink ?? FUEL_DEF.drink, ea: S.ride.eat ?? FUEL_DEF.eat }, other: { p: pg('other'), ...(nw ? { map: mp('other'), vib: b(S.other.vibrate) } : {}) },
    ...(nw ? { swim: { p: pg('swim'), vib: b(S.swim.vibrate), pool: S.swim.pool ?? POOL_DEF } } : {}),
    more: c.more.map(t => [t, labelOf(t)]), tp: (c.trainer ? c.trainer.pages : TRAINER_DEF).filter(x => x !== 'dist' || watchKnows(ver, KM_VER)), ...(tn && watchKnows(ver, TN_VER) ? { tn } : {}),
    w: c.workouts.filter(w => w.items.length).map(w => ({ id: w.id, n: w.name, it: w.items.map(i => names ? [i.ex, i.sets, i.reps, i.kg, i.rest, names(i.ex)] : [i.ex, i.sets, i.reps, i.kg, i.rest]) })) };
}
/** 1.12.2: the screens of a rectangular device (an Edge): its own, else the watch's laid out again (a 6 stays 6, the map stays a map) */
export const rectOf = s => s.rect || s.scr.map(x => ({ lay: x.lay, f: x.f.slice() }));

/* ---- what a field shows during a recording: R = the flow's recording state (js/watchflow.js), now = Unix seconds ---- */
const two = n => String(n).padStart(2, '0');
export const hms = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + two(m) : m) + ':' + two(s % 60); };
const pace = (sec, m) => !(m > 5) || !(sec > 0) || sec / m * 1000 > 3600 ? '--:--' : (x => Math.floor(x / 60) + ':' + two(x % 60))(Math.round(sec / m * 1000));
export const km = m => (m / 1000).toFixed(m < 100000 ? 2 : 1);
export const ZONES = [.6, .7, .8, .9]; // of the max heart rate: below 60 % zone 1 … above 90 % zone 5
export const zoneOf = (hr, max = 190) => hr > 0 ? 1 + ZONES.filter(z => hr >= z * max).length : 0;
/** 1.12.: the next fuel reminder, "Drink in 6 min" / "Eat in 21 min" (the sooner one; both at once: eat), "--" when both are off.
 *  R.drI / R.eaI = the intervals (s of ride time, 0 = off), R.drk / R.eak = the ride time they are due next (js/watchflow.js fuelChk) */
export function fuelTxt(R) {
  const a = R.drI > 0 ? R.drk - R.t : -1, b = R.eaI > 0 ? R.eak - R.t : -1; if (a < 0 && b < 0) return '--';
  const eat = b >= 0 && (a < 0 || b <= a), m = Math.max(1, Math.ceil((eat ? b : a) / 60));
  return (eat ? 'Eat' : 'Drink') + ' in ' + m + ' min';
}
/** the text for field id (no unit; the unit comes from FIELDS) */
export function fieldText(id, R, now) {
  const lapT = R.t - R.lapT0, lapD = R.d - R.lapD0;
  switch (id) {
    case 'pace': return R.v > .5 ? pace(1000 / R.v, 1000) : '--:--';
    case 'lapPace': return pace(lapT, lapD);
    case 'avgPace': return pace(R.t, R.d);
    case 'dist': return km(R.d);
    case 'lapDist': return km(lapD);
    case 'time': return hms(R.t);
    case 'lapTime': return hms(lapT);
    case 'hr': return R.hr > 0 ? String(R.hr) : '--';
    case 'hrZone': return R.hr > 0 ? 'Z' + zoneOf(R.hr, R.hrMax) : '--';
    case 'cadence': return R.cad > 0 ? String(Math.round(R.cad)) : '--';
    case 'kcal': return String(Math.round(R.kcal)).replace(/\B(?=(\d{3})+$)/g, ',');
    case 'clock': { const d = new Date(now * 1000); return d.getHours() + ':' + two(d.getMinutes()); }
    case 'climb': return String(Math.round(R.gain));
    case 'power3s': return R.p3.length ? String(Math.round(R.p3.reduce((a, x) => a + x, 0) / R.p3.length)) : '--';
    case 'power': return String(Math.round(R.pw));
    case 'avgPower': return R.t > 0 ? String(Math.round(R.pwSum / R.t)) : '--';
    case 'speed': return (R.v * 3.6).toFixed(1);
    case 'avgSpeed': return R.t > 0 ? (R.d / R.t * 3.6).toFixed(1) : '0.0';
    case 'np': return R.npN ? String(Math.round(Math.pow(R.np4 / R.npN, .25))) : '--';
    // 1.12.: the lap's power and heart rate (R.lapP0 / lapH0 / lapN0 = the sums at its start), the gradient, the batteries, the fuel reminder
    case 'lapPower': return lapT > 0 ? String(Math.round((R.pwSum - R.lapP0) / lapT)) : '--';
    case 'lapHrMax': return R.lhMax > 0 ? String(R.lhMax) : '--';
    case 'lapHr': return R.hrN - R.lapN0 > 0 ? String(Math.round((R.hrS - R.lapH0) / (R.hrN - R.lapN0))) : '--';
    case 'lapNo': return String(R.laps.length + 1);
    case 'grade': return R.gr == null ? '--' : (Math.round(R.gr * 10) / 10).toFixed(1);
    case 'batt': return R.batt >= 0 ? String(R.batt) : '--';
    case 'pmBatt': return R.pmBatt >= 0 ? String(R.pmBatt) : '--';
    case 'fuel': return fuelTxt(R);
    case 'elev': return R.alt == null ? '--' : String(Math.round(R.alt));
    // 1.12.2, the pool swim: R.lens = lengths, R.d = metres (lengths x pool), R.strk = strokes a minute, R.restS = seconds at the wall now (-1 = swimming)
    case 'lengths': return String(R.lens | 0);
    case 'swDist': return String(Math.round(R.d)).replace(/\B(?=(\d{3})+$)/g, ',');
    case 'pace100': return pace(R.t, R.d * 10); // pace() is per km: the time of 100 m is that of 1000 m at a tenth of the speed
    case 'strokeRate': return R.strk > 0 ? String(Math.round(R.strk)) : '--';
    case 'restT': return R.restS >= 0 ? hms(R.restS) : '--';
  }
  return '--';
}
