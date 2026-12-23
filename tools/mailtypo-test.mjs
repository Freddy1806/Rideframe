import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mailTypo, slips } from './mailtypo.mjs';

test('mistyped provider -> the real one', () => {
  assert.equal(mailTypo('papa@t-onlien.de'), 'papa@t-online.de'); // the case of 23.12.: two letters swapped
  assert.equal(mailTypo('a@gmial.com'), 'a@gmail.com');
  assert.equal(mailTypo('a@gmai.com'), 'a@gmail.com');
  assert.equal(mailTypo('a@gmaill.com'), 'a@gmail.com');
  assert.equal(mailTypo(' A@T-Onlime.de '), 'a@t-online.de');
  assert.equal(mailTypo('a@hotmial.com'), 'a@hotmail.com');
  assert.equal(mailTypo('a@outlok.com'), 'a@outlook.com');
});
test('real addresses stay', () => {
  for (const e of ['a@t-online.de', 'a@online.de', 'a@gmail.com', 'a@gmx.de', 'a@gmx.at', 'a@web.de', 'a@mail.de', 'a@mail.com', 'a@firma-schmidt.de', 'a@uni-jena.de', 'a@hotmail.de', 'a@outlook.de', 'a@yahoo.de', 'x', '', null])
    assert.equal(mailTypo(e), null, String(e));
});
test('short providers are never guessed', () => { assert.equal(mailTypo('a@wep.de'), null); assert.equal(mailTypo('a@gmx.dee'), null); });
test('slips', () => { assert.equal(slips('t-onlien.de', 't-online.de'), 1); assert.equal(slips('abc', 'abc'), 0); assert.equal(slips('online.de', 't-online.de'), 2); });
