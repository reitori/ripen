import test from 'node:test';
import assert from 'node:assert/strict';
import { readRotation, slotAt } from '../src/shared/rotation.js';

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
const list = [{ at: 21 * 60, theme: 'agate' }, { at: 7 * 60 + 30, theme: 'zen' }, { at: 12 * 60, theme: 'regular' }];

test('rotation: the last entry that has come up counts, and the evening one goes on into the morning', () => {
  assert.deepEqual(slotAt(list, at(26, 13)), { theme: 'regular', since: at(26, 12), until: at(26, 21) });
  assert.deepEqual(slotAt(list, at(26, 7, 30)), { theme: 'zen', since: at(26, 7, 30), until: at(26, 12) });
  assert.deepEqual(slotAt(list, at(26, 3)), { theme: 'agate', since: at(25, 21), until: at(26, 7, 30) });
  assert.deepEqual(slotAt(list, at(26, 23)), { theme: 'agate', since: at(26, 21), until: at(27, 7, 30) });
});
test('rotation: one entry, none, and nonsense', () => {
  assert.deepEqual(slotAt([list[0]], at(26, 9)), { theme: 'agate', since: at(25, 21), until: at(26, 21) });
  assert.equal(slotAt([], at(26, 9)), null);
  assert.deepEqual(readRotation([{ at: 1440, theme: 'x' }, { at: -1, theme: 'x' }, null, { at: 5 }, { at: 9, theme: 'zen', more: 1 }]), [{ at: 9, theme: 'zen' }]);
  assert.deepEqual(readRotation('no'), []);
});
test('rotation: any number of entries', () => {
  const many = Array.from({ length: 1440 }, (_, i) => ({ at: i, theme: `t${i}` }));
  assert.equal(slotAt(many, at(26, 10, 5) + 30000).theme, 't605');
});
