// Sleep from the phone on the Today page (8.12.): the readiness rule for a night without a score (js/readiness.js sleepPart: 100 at 8 h,
// 0 at 4 h, linear), which inputs js/today.js takes (only the night that ended today; Garmin's score first), and the hero's Sleep chip
// with and without last night, in a browser and inside the app. The Body page's tile is checked in a browser: tools/sleep-ui.cjs.
// Usage: node --test tools/sleepview-test.mjs   (the page modules need a few browser globals: stubbed below, no DOM is rendered)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readiness, parts, sleepPart, hm } from '../js/readiness.js';

globalThis.matchMedia ||= () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.document ||= { documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } }, addEventListener() {}, getElementById() { return null },
  querySelector() { return null }, querySelectorAll() { return [] }, createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; }, head: { appendChild() {} }, body: { appendChild() {} } };
globalThis.localStorage ||= { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.addEventListener ||= () => {}; globalThis.location ||= { href: 'http://x/', search: '', hash: '' };
const { heroHTML, inputsOf } = await import('../js/today.js');

const pad = n => String(n).padStart(2, '0'), dk = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const NOW = new Date(2026, 11, 8, 8, 15).getTime(), DAY = 864e5;

test('the duration rule: 100 at 8 h or more, 0 at 4 h or less, linear between; its chip is h:mm, never a score', () => {
  assert.deepEqual([sleepPart(480), sleepPart(600), sleepPart(240), sleepPart(120), sleepPart(360), sleepPart(420)], [100, 100, 0, 0, 50, 75]);
  assert.equal(hm(452), '7:32'); assert.equal(hm(59.6), '1:00');
  const p = parts({ sleepMin: 452 })[0]; assert.deepEqual([p.k, p.label, p.part, p.value, p.w], ['sleep', 'Sleep', 88, '7:32', 3]); assert.equal(p.by, 'duration');
  assert.doesNotMatch(p.phrase, /score/i); assert.match(p.phrase, /slept 7:32 h/);
  assert.match(parts({ sleepMin: 300 })[0].phrase, /^sleep was short \(5:00 h\)$/); assert.match(parts({ sleepMin: 380 })[0].phrase, /a little short/);
  assert.equal(parts({ sleep: 81, sleepMin: 300 }).filter(x => x.k === 'sleep').length, 1, 'one sleep part'); assert.equal(parts({ sleep: 81, sleepMin: 300 })[0].value, '81', 'Garmin\'s score first');
  for (const bad of [0, -5, NaN, 2000, '450']) assert.equal(parts({ sleepMin: bad }).length, 0, String(bad));
  const r = readiness({ sleepMin: 480, bb: 60 }); assert.equal(r.score, 80, '(100 × 3 + 60 × 3) / 6'); assert.ok(!r.missing.includes('sleep'));
  assert.doesNotMatch(r.why, /score/i); assert.doesNotMatch(JSON.stringify(r.parts), /score/i);
  const short = readiness({ sleepMin: 270, rhr: { v: 50, avg: 50 } }); assert.match(short.why, /^Sleep was short \(4:30 h\)/); assert.ok(short.score < 55);
});

test('today.js takes last night (the night that ended today) only when there is no fresh score', () => {
  const h = (L, days = []) => ({ latest: L, days });
  assert.equal(inputsOf([], () => 0, h({ sl: { v: 452, day: dk(NOW) } }), NOW).sleepMin, 452);
  assert.equal(inputsOf([], () => 0, h({ sl: { v: 452, day: dk(NOW - DAY) } }), NOW).sleepMin, undefined, 'yesterday\'s night is not last night');
  const both = inputsOf([], () => 0, h({ ss: { v: 77, day: dk(NOW) }, sl: { v: 452, day: dk(NOW) } }), NOW); assert.equal(both.sleep, 77); assert.equal(both.sleepMin, undefined);
});

test('the hero\'s Sleep chip: h:mm with last night; without it "connect" (app: the permission flow; browser: where sleep comes from), connected: "no data"', () => {
  const acc = { name: 'A', token: 't' }, chip = html => (/<li[^>]*>(?:<button|<a|<span)[^]*?Sleep<\/span><b>([^<]*)<\/b>/.exec(html) || [])[1];
  const withNight = heroHTML(readiness({ sleepMin: 452, bb: 70 }), { acc }); assert.equal(chip(withNight), '7:32'); assert.doesNotMatch(withNight, /connect|sleep score|no sleep source/i);
  const browser = heroHTML(readiness({ bb: 70, rhr: { v: 50, avg: 51 } }), { acc }); assert.equal(chip(browser), 'connect'); assert.match(browser, /id="tdSleep"[^>]*aria-expanded/);
  assert.match(browser, /<p class="tdsleep" id="tdSleepTxt" role="status" hidden>Sleep: open the RIDEFRAME app\.<\/p>/); assert.doesNotMatch(browser, /cannot read Garmin|no sleep source/i, 'the old sentence is gone');
  const app = heroHTML(readiness({ bb: 70 }), { acc, sleep: { app: true, can: true, on: false } }); assert.equal(chip(app), 'connect'); assert.doesNotMatch(app, /aria-expanded/); assert.doesNotMatch(app, /open the RIDEFRAME app/);
  const on = heroHTML(readiness({ bb: 70 }), { acc, sleep: { app: true, can: true, on: true } }); assert.equal(chip(on), 'no data'); assert.match(on, /href="body.html"><span>Sleep<\/span><b>no data/);
  assert.equal(chip(heroHTML(readiness({ bb: 70 }), { acc: null, sleep: { app: true, can: true, on: false } })), undefined, 'in the app without an account: no chip');
  assert.equal(chip(heroHTML(readiness({ bb: 70 }), { acc, sleep: { app: true, can: false, on: false } })), undefined, 'an app build without the Health plugin: no chip');
  const score = heroHTML(readiness({ sleep: 84, bb: 70 }), { acc }); assert.equal(chip(score), '84', 'the watch\'s score as before');
});
