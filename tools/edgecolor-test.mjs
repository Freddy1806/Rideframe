// 1.12.3: the Edge's zone colours (js/edgescreens.js zoneCol): live power by the share of the FTP, heart rate by the zones, the rest black
import test from 'node:test'; import assert from 'node:assert/strict';
import { zoneCol } from '../js/edgescreens.js'; import { palette } from '../js/watchscreens.js'; import { demoFlow } from '../js/watchdemo.js';
const NOW = 1764627180, P = palette(false);
test('edge zone colours', () => {
  const F = demoFlow('ride'), R = F.rec;
  assert.equal(zoneCol(F, P, 'power3s', R, NOW), P.wWarm); // 247 W of 260: zone 4
  assert.equal(zoneCol(F, P, 'hr', R, NOW), P.wWarm);      // 152 of 190: zone 4
  for (const id of ['speed', 'avgPower', 'np', 'time', 'dist']) assert.equal(zoneCol(F, P, id, R, NOW), -1);
  R.pw = 100; assert.equal(zoneCol(F, P, 'power', R, NOW), P.dim); R.pw = 290; assert.equal(zoneCol(F, P, 'power', R, NOW), P.o); R.pw = 500; assert.equal(zoneCol(F, P, 'power', R, NOW), 0xAA55FF);
  F.ftp = 0; assert.equal(zoneCol(F, P, 'power', R, NOW), -1); // no FTP: no colour
  R.hr = 0; assert.equal(zoneCol(F, P, 'hr', R, NOW), -1); R.hr = 185; assert.equal(zoneCol(F, P, 'hrZone', R, NOW), P.bad);
});
