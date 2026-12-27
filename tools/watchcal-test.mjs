// 1.13.5 (the owner has a Stages left crank): the power meter's calibration on the outdoor ride's own link (js/watchtrainer.js calStart
// ... calAns, js/watchflow.js onPScan / onPCal, mirrored by garmin/source/Trainer.mc, Flow.mc, TrainerBle.mc, Draw.mc pscanScr) against
// the pretend meter of js/watchkickr.js. Usage: node --test tools/watchcal-test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFlow, handle, SCR, pcalShown } from '../js/watchflow.js';
import { compact, defaults } from '../js/watchfields.js';
import { shown, calOn, calStart, CAL_S, OP_S } from '../js/watchtrainer.js';
import { fakeKickr } from '../js/watchkickr.js';

let n = 0;
const fl = (o = {}) => newFlow({ v: 1, rest: 90, ex: [] }, { id: () => 'c' + (++n), cfg: compact(defaults()), last: 'ride', pm: 'Stages L', ...o });
function radio(F, M, now) { for (let i = 0; i < 100 && F.pm.act.length; i++) for (const a of F.pm.act.splice(0)) for (const e of M.handle(a)) handle(F, 'pble', now, e); }
const ev = (F, M, now, ...evs) => { for (const e of evs) { handle(F, e, now); radio(F, M, now); } return F; };
const stages = (o = {}) => fakeKickr({ name: 'Stages L', ftms: false, ...o });
/** the ride's power meter step, the Stages connected by itself */
function conn(o = {}) { const M = stages(o), F = fl(); ev(F, M, 996, 'start'); ev(F, M, 1000, 'tick'); assert.equal(F.scr, SCR.PSCAN); assert.equal(shown(F.pm), 'ready'); return [F, M]; }

test('1.13.5 calibrate: UP / DOWN turn the pill to CALIBRATE, START: crank down, START: 0x0C on the control point, OK with the offset, NEXT rides on', () => {
  const [F, M] = conn({ calOff: -23 });
  assert.equal(F.pm.cpc, true); assert.equal(calOn(F.pm), true); assert.equal(F.pcs, 0, 'NEXT first');
  ev(F, M, 1001, 'down'); assert.equal(F.pcs, 1, 'CALIBRATE'); ev(F, M, 1001, 'up'); assert.equal(F.pcs, 0); ev(F, M, 1001, 'up'); assert.equal(F.pcs, 1, 'UP too');
  assert.deepEqual(M.writes, [], 'nothing written yet');
  ev(F, M, 1001, 'start'); assert.equal(F.pcal, 'ask', 'the prompt: crank down, no weight'); assert.equal(F.scr, SCR.PSCAN); assert.equal(pcalShown(F, 1001), true); assert.deepEqual(M.writes, []);
  F.pm.act.length = 0; handle(F, 'start', 1002);
  assert.deepEqual(F.pm.act, [{ k: 'cccd', ch: 'cpc', v: [2, 0] }], 'one GATT operation at a time: the indication subscription first');
  radio(F, M, 1002);
  assert.equal(M.sub.cpc, 2, 'indications on the control point'); assert.deepEqual(M.writes, [['cpc', 0x0C]], 'then 0x0C: Request Offset Compensation');
  assert.equal(F.pcal, 'cal'); assert.equal(F.pm.cal, 'ok'); assert.equal(F.pm.calOff, -23, 'sint16 LE');
  assert.equal(shown(F.pm), 'ready', 'still connected');
  ev(F, M, 1003, 'start'); assert.equal(F.scr, SCR.THR, 'NEXT: the heart rate step'); assert.equal(F.pcal, '');
});

test('1.13.5 calibrate: the answer comes later (Calibrating), BACK keeps the link; a failure: RETRY asks again', () => {
  const [F, M] = conn({ calSilent: true });
  ev(F, M, 1001, 'down', 'start', 'start'); assert.equal(F.pm.cal, 'run', 'Calibrating: waiting for the indication'); assert.equal(F.pcal, 'cal');
  handle(F, 'start', 1002); assert.equal(F.pcal, 'cal', 'START does nothing while it runs');
  handle(F, 'pble', 1004, { k: 'ind', ch: 'cpc', v: [0x20, 0x0C, 0x01, 0x2c, 0x03] }); assert.equal(F.pm.cal, 'ok'); assert.equal(F.pm.calOff, 812);
  const [G, N] = conn({ calRes: 0x04 });
  ev(G, N, 1001, 'down', 'start', 'start'); assert.equal(G.pm.cal, 'fail', '0x04 operation failed'); assert.equal(G.pm.calOff, null);
  ev(G, N, 1002, 'start'); assert.equal(G.pcal, 'ask', 'RETRY: the prompt again'); ev(G, N, 1002, 'back'); assert.equal(G.pcal, ''); assert.equal(G.pcs, 1, 'BACK: connected, CALIBRATE still chosen');
  assert.equal(shown(G.pm), 'ready'); ev(G, N, 1003, 'down', 'start'); assert.equal(G.scr, SCR.THR, 'NEXT rides on');
  const [H, K] = conn({ calSilent: true }); ev(H, K, 1001, 'down', 'start', 'start'); ev(H, K, 1001, 'back'); assert.equal(H.pcal, ''); assert.equal(H.pm.cal, 'run', 'BACK leaves it running');
  handle(H, 'pble', 1003, { k: 'ind', ch: 'cpc', v: [0x20, 0x0C, 0x01] }); assert.equal(H.pm.cal, 'ok'); assert.equal(H.pm.calOff, null, 'no offset sent: none');
});

test('1.13.5 calibrate: no answer in CAL_S s = failed; a refused write = failed; the link lost = failed (Connection lost)', () => {
  const [F, M] = conn({ calSilent: true });
  ev(F, M, 1001, 'down', 'start', 'start'); assert.equal(F.pm.cal, 'run');
  handle(F, 'tick', 1001 + CAL_S); assert.equal(F.pm.cal, 'run'); handle(F, 'tick', 1002 + CAL_S); assert.equal(F.pm.cal, 'fail', 'timeout'); assert.equal(CAL_S, 10);
  handle(F, 'pble', 1013, { k: 'ind', ch: 'cpc', v: [0x20, 0x0C, 0x01, 1, 0] }); assert.equal(F.pm.cal, 'fail', 'a late answer changes nothing');
  const [G] = conn(); ev(G, stages(), 1001, 'down', 'start'); G.pm.act.length = 0; handle(G, 'start', 1002); // the subscription goes out, nobody answers it
  handle(G, 'tick', 1003 + OP_S); assert.equal(G.pm.cal, 'fail', 'the subscription timed out (OP_S)'); assert.equal(G.pm.q.filter(x => x.ch === 'cpc').length, 0, 'its write never goes');
  const [R, Q] = conn(); ev(R, Q, 1001, 'down', 'start'); R.pm.act.length = 0; handle(R, 'start', 1002); handle(R, 'pble', 1002, { k: 'done', ok: false }); assert.equal(R.pm.cal, 'fail', 'refused');
  const [L, K] = conn({ calSilent: true }); ev(L, K, 1001, 'down', 'start', 'start');
  handle(L, 'pble', 1003, { k: 'drop' }); assert.equal(L.pm.cal, 'lost'); assert.equal(shown(L.pm), 'lost'); assert.equal(L.pcal, 'cal'); assert.equal(pcalShown(L, 1003), true, 'Failed, Connection lost');
  handle(L, 'start', 1004); assert.equal(L.pcal, 'ask', 'RETRY'); assert.equal(pcalShown(L, 1004), false, 'no prompt while lost: the Lost screen');
  handle(L, 'start', 1004); assert.equal(L.pcal, ''); assert.equal(L.scr, SCR.THR, 'the screen said Lost / SKIP: START skips the meter');
});

test('1.13.5 calibrate: not supported (no control point, or 0x02) and the watch\'s own meter: no option', () => {
  const [F, M] = conn({ cpc: false });
  assert.equal(F.pm.cpc, false); assert.equal(calOn(F.pm), false); ev(F, M, 1001, 'down'); assert.equal(F.pcs, 0, 'UP / DOWN do nothing: NEXT only');
  assert.equal(calStart(F.pm, 1001), true); assert.equal(F.pm.cal, 'none', 'asked anyway: not supported, nothing written'); assert.deepEqual(M.writes, []);
  const [G, N] = conn({ calRes: 0x02 }); ev(G, N, 1001, 'down', 'start', 'start'); assert.equal(G.pm.cal, 'none'); assert.equal(G.pm.cpc, false, 'the option goes');
  ev(G, N, 1002, 'start'); assert.equal(G.scr, SCR.THR, 'NEXT rides on');
  const S = fl({ pm: '' }); handle(S, 'start', 1000); handle(S, 'spw', 1000, 240); assert.equal(S.scr, SCR.PSCAN);
  handle(S, 'down', 1000); assert.equal(S.pcs, 0, 'the watch\'s own meter: NEXT only'); handle(S, 'start', 1000); assert.equal(S.scr, SCR.THR);
  const T = fl({ pm: '' }); assert.equal(calStart(T.pm, 1000), false, 'not connected: nothing');
});

test('1.13.5 calibrate is mirrored in garmin/source (Trainer.mc, TrainerBle.mc 0x2A66 + CCCD, Flow.mc, Draw.mc)', () => {
  const rd = f => readFileSync(new URL('../garmin/source/' + f, import.meta.url), 'utf8');
  const tmc = rd('Trainer.mc'), ble = rd('TrainerBle.mc'), fmc = rd('Flow.mc'), dmc = rd('Draw.mc');
  for (const s of ['const CAL_S = 10;', 'function calOn()', 'function calStart(', 'function calEnd(', 'function calAns(', 'q.add(step("cccd", "cpc", [2, 0])); q.add(step("write", "cpc", [0x0C]));',
    'cpc = e["cpc"] == true;', 'if (cal == CAL_RUN) { cal = CAL_LOST; }', 'if (!ok && "cpc".equals(o["ch"])) { calEnd(CAL_FAIL); }', 'if (cal == CAL_RUN && now - calAt > CAL_S) { calEnd(CAL_FAIL); }'])
    assert.ok(tmc.includes(s), 'Trainer.mc ' + s);
  assert.ok(ble.includes('uCpc = B.stringToUuid("00002a66-0000-1000-8000-00805f9b34fb")'));
  assert.ok(ble.includes('{ :uuid => uCpc, :descriptors => c }'), 'the control point registered with its CCCD');
  assert.ok(ble.includes('else if (ch.equals("cpc")) { s = d.getService(uCps); u = uCpc; }') && ble.includes('else if (u.equals(uCpc)) { ch = "cpc"; }') && ble.includes('"cpc" => cp'));
  for (const s of ['function onPCal(', 'function pcalShown(', 'pcs = 1 - pcs;', 'pcal = pm.calStart(now) ? PC_CAL : PC_OFF;']) assert.ok(fmc.includes(s), 'Flow.mc ' + s);
  for (const s of ['function calLines(', '"CALIBRATE"', '"Crank down"', '"Calibrating"', '"RETRY"', 'scrollArc(dc, S, P, F.pcs, 2)']) assert.ok(dmc.includes(s), 'Draw.mc ' + s);
});
