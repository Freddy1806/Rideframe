// a workout together: js/groupwork.js (what goes over the wire) and js/group.js (lobby choice, start for everyone, late riders). node tools/groupwork-test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {} }; globalThis.sessionStorage = globalThis.localStorage;
const { Group } = await import('../js/group.js'), { cleanWorkout, packWorkout, mainSet, summary, groupChoices, wkState, LEAD } = await import('../js/groupwork.js');
const { workoutById, setFtp, WORKOUTS } = await import('../js/workouts.js');
const W55 = workoutById('vo2_5x5');
/** a host with two guests, wired straight to each other */
function trio() {
  const mk = (id, host) => Object.assign(Object.create(Group.prototype), { host, open: true, me: { id, name: id, d: 0, riding: false }, riders: new Map(), conns: [], lastD: new Map(), got: [], onWk(o) { this.got.push(o); } });
  const H = mk('Host', true), G = [mk('Jan', false), mk('Anna', false)];
  for (const g of G) { const a = { open: true, _rid: g.me.id }, b = { open: true }; a.send = m => g._recv(JSON.parse(JSON.stringify(m)), b); b.send = m => H._recv(JSON.parse(JSON.stringify(m)), a); H.conns.push(a); g.conns.push(b); H._recv({ t: 'hello', r: g.me }, a); }
  return [H, ...G];
}
const ride = (H, g, d = 100) => { Object.assign(g.me, { riding: true, d }); g.conns[0].send({ t: 'state', r: g.me }); };
test('same steps, own watts: Freddy 300 W, Jan 200 W', () => {
  const w = packWorkout(W55, 300), line = f => +/at (\d+) W/.exec(mainSet(w, f))[1];
  assert.match(mainSet(w, 300), /^5 × 5 min at \d+ W$/); assert.equal(line(200) / 200, line(300) / 300); assert.match(summary(w, 200), / · \d+ min$/);
  assert.ok(!JSON.stringify(w).includes('watts'));
});
test('coach steps in watts travel as the sender\'s percentages', () => {
  const c = WORKOUTS.find(w => w.steps.some(s => s.watts)); assert.ok(c); const s = c.steps.findIndex(x => x.watts >= 300), w = packWorkout(c, 300), k = c.steps[s].watts;
  assert.equal(w.steps[s].pct, Math.round(k / 300 * 1000) / 10); setFtp(200); assert.equal(w.steps[s].pct, Math.round(k / 300 * 1000) / 10, 'fixed, not the reader\'s');
});
test('what comes over the wire is checked', () => {
  for (const bad of [null, 1, {}, { steps: [] }, { steps: [{ pct: 90 }] }, { steps: [{ dur: 'x', pct: 5 }] }, { steps: Array(700).fill({ dur: 60, pct: 50 }) }, { steps: Array(20).fill({ dur: 14400, pct: 50 }) }]) assert.equal(cleanWorkout(bad), null);
  const w = cleanWorkout({ id: 'a'.repeat(99), name: 7, steps: [{ dur: 60, pct: 9999, label: 'x'.repeat(99), evil: 1 }, { dur: 1, pct: -4 }, { dur: 60, end: { kind: 'lap' } }] });
  assert.deepEqual(w.steps, [{ dur: 60, pct: 250, label: 'x'.repeat(40) }, { dur: 5, pct: 20, label: '' }, { dur: 60, pct: 60, label: '', free: true }]); assert.equal(w.id.length, 60); assert.equal(w.name, '7');
});
test('no fitness test in the list', () => assert.ok(!groupChoices(WORKOUTS).some(w => w.id === 'ramp' || w.id === 'ftp20') && groupChoices(WORKOUTS).length > 10));
test('lobby: a guest picks, everybody sees it and who; none clears it', () => {
  const [H, J, A] = trio(); J.setWorkout(packWorkout(W55, 200)); for (const g of [H, J, A]) { assert.equal(g.wk.id, 'vo2_5x5'); assert.equal(g.wkBy, 'Jan'); }
  H.setWorkout(null); assert.equal(A.wk, null);
});
test('lobby: starts for all once everybody rides, not before, once', () => {
  const [H, J, A] = trio(); H.setWorkout(packWorkout(W55, 300)); H.me.riding = true; H._relayAll(); assert.equal(H.got.length, 0, 'Jan and Anna still load');
  ride(H, J); H._relayAll(); assert.equal(H.got.length, 0); ride(H, A); H._relayAll(); H._relayAll();
  for (const g of [H, J, A]) { assert.equal(g.got.length, 1); assert.ok(g.got[0].auto && !g.got[0].mine && g.got[0].in > 0); }
});
test('lobby: a missing rider holds it up a minute at most, then is asked when he arrives, with the time already ridden', () => {
  const [H, J, A] = trio(); H.setWorkout(packWorkout(W55, 300)); H.me.riding = true; ride(H, J); H._relayAll(); assert.equal(H.got.length, 0);
  H._rodeAt -= 61e3; H._relayAll(); assert.equal(H.got.length, 1); A.got = []; H.run.at -= 100e3; ride(H, A); H._relayAll(); H._relayAll();
  assert.equal(A.got.length, 1); assert.equal(A.got[0].in, 0); assert.ok(A.got[0].into > 90 && A.got[0].into < 101); assert.ok(!A.got[0].auto, 'asked, not forced'); assert.equal(J.got.length, 1);
});
test('in the ride a guest starts it: his own card, the others are asked', () => {
  const [H, J, A] = trio(); for (const g of [J, A]) ride(H, g); J.startWorkout(packWorkout(W55, 200));
  assert.deepEqual([H, J, A].map(g => [g.got[0].mine, g.got[0].by, g.got[0].in, g.got[0].auto]), [[false, 'Jan', LEAD, false], [true, 'Jan', LEAD, false], [false, 'Jan', LEAD, false]]);
  assert.equal(new Set([H, J, A].map(g => g.got[0].id)).size, 1); H._relayAll(); assert.equal(A.got.length, 1, 'not asked twice');
});
test('nobody is asked for a workout that is over', () => { const [H, J] = trio(); ride(H, J); H.startWorkout(packWorkout(W55, 300)); H.run.at -= 9e6; H.run.offered.clear(); J.got = []; H._relayAll(); assert.equal(J.got.length, 0); });
test('what the others see: step and % of the own FTP', () => {
  const w = {}, r = { _gw: { id: 'x', w }, workout: w, wNow: { i: 3 }, power: 180, ftp: 200 }; assert.deepEqual(wkState(r), { id: 'x', i: 3, p: 90 }); r.workout = null; assert.equal(wkState(r), null); assert.equal(wkState({}), null);
  const [H] = trio(), c = H._clean({ id: 'q', wk: { id: 'x', i: '2', p: 1e9 } }); assert.deepEqual(c.wk, { id: 'x', i: 2, p: 999 }); assert.equal(H._clean({ id: 'q' }).wk, null);
});
