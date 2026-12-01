// 1.12.3: the Edge's zone colours (js/edgescreens.js zoneCol): live power by the share of the FTP, heart rate by the zones, the rest black
import test from 'node:test'; import assert from 'node:assert/strict';
import { zoneCol, edgePalette } from '../js/edgescreens.js'; import { ZONES } from '../js/workouts.js'; import { demoFlow } from '../js/watchdemo.js';
const NOW = 1764627180, P = edgePalette(), hex = c => parseInt(c.slice(1), 16);
test('edge zone colours', () => {
  const F = demoFlow('ride'), R = F.rec;
  assert.deepEqual(P.zPw, ZONES.map(z => hex(z[1]))); // the app's zone scale
  assert.equal(zoneCol(F, P, 'power3s', R, NOW), 0xFF5A1F); // 247 W of 260 = 95 %: threshold, the app's orange
  assert.equal(zoneCol(F, P, 'hr', R, NOW), 0xFF5A1F);      // 152 of 190: zone 4
  for (const id of ['speed', 'avgPower', 'np', 'time', 'dist']) assert.equal(zoneCol(F, P, id, R, NOW), -1);
  R.pw = 100; assert.equal(zoneCol(F, P, 'power', R, NOW), 0x3AA8FF); R.pw = 290; assert.equal(zoneCol(F, P, 'power', R, NOW), 0xFF3D1F); R.pw = 500; assert.equal(zoneCol(F, P, 'power', R, NOW), 0xFF1F3D);
  F.ftp = 0; assert.equal(zoneCol(F, P, 'power', R, NOW), -1); // no FTP: no colour
  R.hr = 0; assert.equal(zoneCol(F, P, 'hr', R, NOW), -1); R.hr = 185; assert.equal(zoneCol(F, P, 'hrZone', R, NOW), 0xFF1F3D);
});
