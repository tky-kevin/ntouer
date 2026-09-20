import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockScroll } from './scroll-lock.ts';
test('overlapping dialogs restore original scroll after either cleanup order', () => {
  for (const reverse of [false, true]) {
    const style = { overflow: 'auto' },
      a = lockScroll(style),
      b = lockScroll(style);
    (reverse ? b : a)();
    assert.equal(style.overflow, 'hidden');
    (reverse ? a : b)();
    assert.equal(style.overflow, 'auto');
    a();
    b();
    assert.equal(style.overflow, 'auto');
  }
});
