// Zwift Cog as a cassette choice (Freddy 23.12.): one sprocket on the bike, virtual gears. node --test tools/cog-test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gearsFrom, gearSet, cogSettings, COG, CASSETTE_NAMES, COG_TEETH } from '../js/gears.js';

test('the Cog is offered and gives the gears of an 11-34', () => {
  assert.ok(CASSETTE_NAMES.includes(COG) && CASSETTE_NAMES.includes('11-34'));
  const cog = gearsFrom({ chainrings: '50,34', cassette: COG }), ref = gearsFrom({ chainrings: '50,34', cassette: '11-34' });
  assert.ok(cog.length >= 12, 'never an empty gear list (an unknown cassette name gave none)');
  assert.deepEqual(cog, ref);
});
test('choosing it: virtual shifting, the bike in big ring × 14', () => {
  assert.deepEqual(cogSettings({ cassette: COG, chainrings: '50,34', shiftMode: 'real', realGear: '50x17' }), { shiftMode: 'virtual', realGear: `50x${COG_TEETH}` });
  assert.deepEqual(cogSettings({ cassette: COG, chainrings: '34,52' }), { shiftMode: 'virtual', realGear: '52x14' });
  assert.deepEqual(cogSettings({ cassette: COG, chainrings: 'abc' }), { shiftMode: 'virtual', realGear: '50x14' });
  assert.deepEqual(cogSettings({ cassette: '11-30', chainrings: '50,34' }), {}, 'any other cassette changes nothing');
});
test('the ride starts in the virtual gear nearest to 50×14', () => {
  const st = { cassette: COG, chainrings: '50,34' }; Object.assign(st, cogSettings(st));
  const { gears, real, gi } = gearSet(st);
  assert.equal(real.f, 50); assert.equal(real.r, 14); assert.equal(`${gears[gi].f}x${gears[gi].r}`, '50x14');
});
