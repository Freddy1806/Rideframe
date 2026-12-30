// the background clock of a ride (js/heartbeat.js): the time between two beats becomes physics steps, sleep does not count
import assert from 'node:assert/strict';
import { steps, GAP_MAX, STEP_MAX } from '../js/heartbeat.js';
const sum = a => a.reduce((x, y) => x + y, 0);
for (const g of [0.01, 0.2, 0.25, 0.26, 1, 3.7, GAP_MAX]) { const a = steps(g); assert.ok(Math.abs(sum(a) - g) < 1e-9, 'all of the time counts: ' + g); assert.ok(a.every(x => x > 0 && x <= STEP_MAX + 1e-9), 'no long step: ' + g); }
assert.deepEqual(steps(0), []); assert.deepEqual(steps(-0.01), []); assert.deepEqual(steps(NaN), []);
assert.deepEqual(steps(3600), [STEP_MAX]);
console.log('heartbeat ok');
