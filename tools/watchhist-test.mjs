// 1.13.5 (the owner: "that you can see your last activities on the watch"): the history (js/watchflow.js histAdd ... onHdet, mirrored by
// garmin/source/Flow.mc, drawn by js/watchscreens.js / Draw.mc drawHist, drawHdet). Usage: node --test tools/watchhist-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFlow, handle, SCR, MENU, listItems, homeItems, sent, setHist, histAdd, histEntry, histUp, histSub, histLab, histDay, histWhen, localStamp, HIST_MAX, HN,
  H_K, H_N, H_AT, H_LT, H_T, H_D, H_HR, H_HX, H_PW, H_NP, H_KC, H_LAPS, H_SETS, H_UP, H_ID } from '../js/watchflow.js';

const SETUP = { v: 1, unit: 'kg', rest: 90, ex: [{ id: 'bench', n: 'Bench press', t: 'w', s: [[80, 8]], b: 110 }] };
let n = 0;
const mk = (o = {}) => newFlow(structuredClone(SETUP), { id: () => 'id' + (++n), scr: SCR.HOME, last: 'run', ...o });
const go = (F, evs, t = 1000) => { for (const e of evs) Array.isArray(e) ? handle(F, e[0], t, e[1]) : handle(F, e, t); return F; };
const rd = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const LT = 12021405; // 2 Dec, 14:05
/** a run of 600 s at 3 m/s with a heart rate rising to 150, saved from the pause list */
function run(F, t0 = 1000) {
  go(F, ['start', 'start'], t0);
  for (let i = 1; i <= 600; i++) { handle(F, 'hr', t0 + i, 120 + Math.floor(i / 20)); handle(F, 'sample', t0 + i, { dt: 1, v: 3, dd: 3, hr: 120 + Math.floor(i / 20), kcal: i / 6 }); }
  go(F, ['start', 'down', 'start'], t0 + 601);
  return F;
}
const entry = (k, i, o = {}) => { const e = [k, '', 1000 + i, LT, 600, 1800, 130, 150, 0, 0, 100, 1, 0, 0, 'a' + i]; for (const [j, v] of Object.entries(o)) e[j] = v; return e; };

test('1.13.5 history: a saved run asks for its entry after the native save; the entry has its fixed shape', () => {
  const F = run(mk());
  assert.equal(F.scr, SCR.RSUM);
  assert.deepEqual(F.out.slice(-2).map(o => o.k), ['saveAct', 'hist'], 'saveAct first, then hist');
  assert.deepEqual(F.out.at(-1), { k: 'hist', w: 'rec' });
  assert.equal(histAdd(F, 'rec', 'act1', LT), true);
  const e = F.hist[0];
  assert.equal(e.length, HN); assert.equal(HN, 15);
  assert.deepEqual([e[H_K], e[H_N], e[H_AT], e[H_LT], e[H_T], e[H_ID], e[H_UP]], ['run', '', 1000, LT, 600, 'act1', 0]);
  assert.equal(e[H_D], 1800); assert.equal(e[H_HX], 150, 'the ride\'s max heart rate'); assert.ok(e[H_HR] > 120 && e[H_HR] < 150, 'its average');
  assert.equal(e[H_PW], 0); assert.equal(e[H_NP], 0); assert.equal(e[H_KC], Math.round(F.rsum.kcal));
  assert.ok(e.every((v, i) => i === H_K || i === H_N || i === H_ID ? typeof v === 'string' : Number.isInteger(v)), 'strings and whole numbers only (Storage)');
  assert.ok(JSON.stringify(F.hist).length < 120, 'one entry stays small: ' + JSON.stringify(F.hist).length + ' bytes');
});

test('1.13.5 history: newest first, at most HIST_MAX; an upload that went through shows SENT', () => {
  const F = mk();
  for (let i = 0; i < 13; i++) { F.rsum = { sp: 'ride', type: '', t: 3600, d: 30000 + i, laps: 2, kcal: 900, avgPw: 201.4, gain: 300, start: 1000 + i, hr: 140, hx: 170, np: 222 }; histAdd(F, 'rec', 'r' + i, LT); }
  assert.equal(F.hist.length, HIST_MAX); assert.equal(HIST_MAX, 10);
  assert.equal(F.hist[0][H_AT], 1012, 'the newest on top'); assert.equal(F.hist[9][H_AT], 1003);
  assert.deepEqual([F.hist[0][H_PW], F.hist[0][H_NP]], [201, 222], 'a ride keeps avg W and NP');
  assert.ok(JSON.stringify(F.hist).length < 1200, 'all ten < 1.2 KB: ' + JSON.stringify(F.hist).length);
  assert.equal(histUp(F, 'r12'), true); assert.equal(F.hist[0][H_UP], 1); assert.equal(histUp(F, 'r12'), false, 'once');
  assert.equal(histUp(F, 'gone'), false); assert.equal(histUp(F, ''), false);
  assert.equal(histAdd(mk(), 'rec', 'x', LT), false, 'nothing saved: no entry');
});

test('1.13.5 history: the trainer (its workout name, avg W, NP, kJ) and strength (sets, exercises; SENT with its session)', () => {
  const F = mk();
  F.tsum = { t: 2700, avgPw: 190, maxPw: 400, np: 205, cad: 88, hr: 141, maxHr: 168, kj: 513, start: 5000, name: 'KICKR', wn: '4x8 Threshold', wt: 2700 };
  const t = histEntry(F, 'tr', 'tb1', LT);
  assert.deepEqual(t, ['trainer', '4x8 Threshold', 5000, LT, 2700, 0, 141, 168, 190, 205, 513, 0, 0, 0, 'tb1']);
  F.tsum.wn = ''; assert.equal(histEntry(F, 'tr', '', LT)[H_N], '', 'a free ride: no name');
  // strength through the real flow: one set, Finish
  const S = mk({ last: 'kraft' }); go(S, ['start', 'start', 'start', 'start'], 1000); handle(S, 'hr', 1010, 120); go(S, ['done'], 1060); go(S, ['menu'], 1100); go(S, [['item', S.menu.indexOf(MENU.FIN)]], 1200); // 1.14.3: Free, Chest, Bench press
  assert.equal(S.scr, SCR.SUM); assert.deepEqual(S.out.slice(-3), [{ k: 'keep' }, { k: 'send' }, { k: 'hist', w: 'sum' }]);
  histAdd(S, 'sum', 'ignored', LT);
  const e = S.hist[0];
  assert.deepEqual([e[H_K], e[H_AT], e[H_SETS], e[H_LAPS], e[H_HR], e[H_HX], e[H_ID]], ['kraft', 1000, 1, 1, 120, 120, S.sum.id], 'its session id');
  sent(S, S.sum.id, 'ok'); assert.equal(S.hist[0][H_UP], 1, 'the session went: SENT');
});

test('1.14.0 history: History & settings -> History (the list), START the entry, UP / DOWN the next one, BACK the list, BACK History & settings, BACK the start list', () => {
  const F = mk(); setHist(F, [entry('ride', 2, { [H_D]: 42195, [H_PW]: 210 }), entry('other', 1, { [H_N]: 'Hike', [H_D]: 0 }), entry('run', 0)]);
  const h = homeItems(F).indexOf('set'); assert.equal(listItems(F)[h], 'History & settings'); assert.equal(MENU.HIST, 'History');
  go(F, [['item', h]]); assert.equal(F.scr, SCR.MENU); assert.equal(F.menu[0], MENU.HIST, 'History first');
  go(F, ['start']); assert.equal(F.scr, SCR.HIST); assert.equal(F.sel, 0);
  assert.deepEqual(listItems(F), ['Ride', 'Hike', 'Run']);
  assert.equal(histSub(F.hist[0]), '2 Dec, 10:00, 42.2 km|2 Dec, 42.2 km|2 Dec');
  assert.equal(histSub(F.hist[1]), '2 Dec, 10:00|2 Dec', 'no distance: the day and the time');
  go(F, ['down', 'start']); assert.equal(F.scr, SCR.HDET); assert.equal(F.hi, 1);
  go(F, ['down']); assert.equal(F.hi, 2); go(F, ['down']); assert.equal(F.hi, 2, 'no wrapping'); go(F, ['up', 'up', 'up']); assert.equal(F.hi, 0);
  go(F, ['down', 'back']); assert.equal(F.scr, SCR.HIST); assert.equal(F.sel, 1, 'back on the entry shown');
  go(F, ['start', 'start']); assert.equal(F.scr, SCR.HIST, 'START on the entry: the list too');
  go(F, ['back']); assert.equal(F.scr, SCR.MENU); assert.equal(F.sel, 0, 'History & settings, History selected'); go(F, ['back']); assert.equal(F.scr, SCR.HOME); assert.equal(F.sel, h, 'the start list on its row');
  const T = mk(); go(T, [['item', homeItems(T).indexOf('set')], 'start']); assert.equal(T.scr, SCR.HIST);
  assert.deepEqual(listItems(T), [], 'empty: the list says Nothing yet');
  go(T, ['start', 'down', 'tap']); assert.equal(T.scr, SCR.HIST, 'nothing to open');
  go(T, ['back']); assert.equal(T.scr, SCR.MENU);
});

test('1.13.5 history: Storage "hist" is checked (only the exact shape, at most HIST_MAX); labels, days', () => {
  const F = mk({ hist: [entry('run', 0), ['run', 'x'], null, 'x', entry('ride', 1, { [H_T]: '600' }), ...Array.from({ length: 12 }, (_, i) => entry('ride', 10 + i))] });
  assert.equal(F.hist.length, HIST_MAX); assert.equal(F.hist[0][H_K], 'run'); assert.equal(F.hist[1][H_AT], 1010, 'the broken ones dropped');
  setHist(F, 'nonsense'); assert.deepEqual(F.hist, []);
  assert.deepEqual(['run', 'ride', 'trainer', 'kraft'].map(k => histLab(entry(k, 0))), ['Run', 'Ride', 'Trainer', 'Strength']);
  assert.equal(histLab(entry('other', 0, { [H_N]: 'Stand up paddling' })), 'Stand up paddling'); assert.equal(histLab(entry('other', 0)), 'Other');
  assert.equal(histDay(1010700), '1 Jan'); assert.equal(histWhen(12312359), '31 Dec 23:59'); assert.equal(histWhen(LT), '2 Dec 14:05');
  assert.equal(localStamp(new Date(2026, 11, 2, 14, 5)), LT);
  assert.equal(histSub(entry('trainer', 0, { [H_D]: 0, [H_PW]: 190 })), '2 Dec, 10:00, 190 W|2 Dec, 190 W|2 Dec');
  assert.equal(histSub(entry('kraft', 0, { [H_D]: 0, [H_SETS]: 12 })), '2 Dec, 10:00, 12 sets|2 Dec, 12 sets|2 Dec');
});

test('1.13.5 history is mirrored in garmin/source (Flow.mc, Draw.mc, RideframeApp.mc: after the native save, in its own try)', () => {
  const fmc = rd('garmin/source/Flow.mc'), dmc = rd('garmin/source/Draw.mc'), app = rd('garmin/source/RideframeApp.mc'), del = rd('garmin/source/FlowDelegate.mc');
  for (const s of ['const S_HIST = 27;', 'const S_HDET = 28;', 'const O_HIST = 13;', 'const M_HIST = "History";', 'const HIST_MAX = 10;', 'const HN = 15;',
    'function setHist(', 'function histEntry(', 'function histAdd(', 'function histUp(', 'function histLab(', 'function histSub(', 'function histBack(', 'function onHdet(',
    'o.add("more"); o.add(SET_ROW);', 'var r = [M_HIST, M_CUES] as Array<String>;', 'else if (M_HIST.equals(item)) { hi = 0; sel = 0; scr = S_HIST; }', '"w" => HW_REC', '"w" => HW_TR', '"w" => HW_SUM', 'if (res == R_OK) { histUp(id); }', 'if (R.hr > R.hx) { R.hx = R.hr; }'])
    assert.ok(fmc.includes(s), 'Flow.mc ' + s);
  const H = { H_K, H_N, H_AT, H_LT, H_T, H_D, H_HR, H_HX, H_PW, H_NP, H_KC, H_LAPS, H_SETS, H_UP, H_ID };
  for (const [k, v] of Object.entries(H)) assert.ok(fmc.includes(`const ${k} = ${v};`), 'Flow.mc ' + k);
  assert.ok(fmc.indexOf('out.add({ "k" => O_SAVEACT } as Dictionary); out.add({ "k" => O_HIST, "w" => HW_REC }') > 0, 'the native save first');
  for (const s of ['function drawHist(', 'function drawHdet(', 'function sumBody(', 'else if (s == S_HIST) { drawHist(', 'else if (s == S_HDET) { drawHdet(']) assert.ok(dmc.includes(s), 'Draw.mc ' + s);
  assert.ok(/function isListScr\(s as Number\)[\s\S]{0,300}?s == S_HIST/.test(fmc), 'Flow.mc isListScr: the history is a list (Nav.mc: the firmware\'s menu)');
  const keep = app.slice(app.indexOf('function histKeep('), app.indexOf('function storeHist('));
  assert.match(keep, /try \{[\s\S]*flow\.histAdd\(w, histId, localStamp\(\)\)[\s\S]*Application\.Storage\.setValue\("hist", flow\.hist\)[\s\S]*\} catch \(ex\) \{ guard\("hist", ex\); \}/);
  assert.ok(app.includes('f.setHist(Application.Storage.getValue("hist"))') && app.includes('histId = strOf(b["id"])') && app.includes('flow.histUp(strOf(acts[0]["id"]))'));
  const dr = app.slice(app.indexOf('function drain()'), app.indexOf('function saveQueue()'));
  assert.ok(dr.indexOf('k == O_SAVEACT') < dr.indexOf('k == O_HIST'), 'drain: O_HIST after O_SAVEACT');
});
