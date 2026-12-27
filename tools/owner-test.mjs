// js/owner.js: who sees a ride stored in this browser, in which slot a person's data is, and what an account that signs in takes over.
// Usage: node --test tools/owner-test.mjs (the whole thing in a real browser with two accounts: tools/twoaccounts-ui.cjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { sees, withOwner, withoutOwner, claimed, kvKey, claimSlot, devicePart, setMe, me, owner } from '../js/owner.js';
import { mergeWallet } from '../js/wizpoints.js';

test('a ride is seen by its owners only', () => {
  const r = { id: 1, own: ['a'] };
  assert.equal(sees(r, 'a', 'a'), true); assert.equal(sees(r, 'b', 'a'), false); assert.equal(sees(r, '', 'a'), false);
  for (const w of ['a', 'b']) assert.equal(sees({ id: 1 }, w, 'a'), false, 'no mark: nobody\'s until the host has said whose'); assert.equal(sees({ id: 1 }, '', 'a'), false);
  assert.equal(sees({ id: 1 }, '', '?'), true, 'unknown: only signed out'); assert.equal(sees({ id: 1 }, '', ''), true); for (const w of ['a', '']) assert.equal(sees({ id: 1, own: [] }, w, ''), false, 'somebody else\'s');
});
test('marks: storing keeps the other owner; signed-out ones are claimed once', () => {
  assert.deepEqual(withOwner(undefined, 'a'), ['a']); assert.deepEqual(withOwner({ own: ['a'] }, 'b'), ['a', 'b']); assert.deepEqual(withOwner({ own: ['a'] }, 'a'), ['a']); assert.deepEqual(withoutOwner({ own: ['a', 'b'] }, 'b'), ['a']); assert.deepEqual(withoutOwner({}, 'b'), []);
  assert.deepEqual(claimed({ own: [''] }, 'b'), ['b']); assert.equal(claimed({ own: ['b'] }, 'a'), null); assert.equal(claimed({}, 'b'), null); assert.equal(claimed({ own: [] }, 'b'), null);
});
test('slots: the account from before keeps the plain key, everybody else has an own one', () => {
  assert.equal(kvKey('story', 'a', 'a'), 'story'); assert.equal(kvKey('story', 'b', 'a'), 'story@b'); assert.equal(kvKey('story', '', 'a'), 'story@'); assert.equal(kvKey('story', '', ''), 'story'); assert.equal(kvKey('story', '', '?'), 'story'); assert.equal(kvKey('story', 'b', '?'), 'story@b');
  assert.equal(kvKey('sensors', 'b', 'a'), 'sensors', 'the device\'s');
});
test('signing in: the signed-out slot goes over, the account\'s own values stay', () => {
  const S = { ftp: 300, riderKg: 90, theme: 'light', look: {} };
  assert.deepEqual(devicePart(S), { theme: 'light' });
  assert.deepEqual(claimSlot('settings', undefined, S, { leg: '' }), { mine: S, rest: { theme: 'light' } }); assert.equal(claimSlot('settings', { ftp: 200 }, S, { leg: '' }).mine.ftp, 200);
  assert.deepEqual(claimSlot('kraft', [{ id: 'x', date: 1 }], [{ id: 'y', date: 2 }, { id: 'x', date: 1 }], { leg: 'a' }), { mine: [{ id: 'y', date: 2 }, { id: 'x', date: 1 }] });
  assert.equal(claimSlot('settings', undefined, S, { leg: '?' }), null); assert.equal(claimSlot('story', undefined, { wp: { earned: 9 } }, { leg: '?' }), null);
  assert.equal(claimSlot('story', { life: 1, wp: { earned: 5, spent: 0, owned: ['a1'] } }, { wp: { earned: 9, spent: 0, owned: [] } }, { leg: 'a', wallet: mergeWallet }).mine.wp.earned, 9);
});
test('the page keeps its owner when the sign-in runs out', () => { setMe({ name: 'Anna', token: 't' }); assert.equal(owner(), 'anna'); setMe(null); assert.equal(me(), null); assert.equal(owner(), 'anna'); });
