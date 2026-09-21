import { test } from 'node:test';
import assert from 'node:assert/strict';
import { motionMilliseconds } from './motion-time.ts';
test('modal timing survives CSS minifier seconds conversion', () => {
  assert.equal(motionMilliseconds('360ms'), 360);
  assert.equal(motionMilliseconds(' .36s '), 360);
  assert.equal(motionMilliseconds('.22s'), 220);
  assert.equal(motionMilliseconds('0ms'), 0);
  assert.equal(motionMilliseconds(''), 0);
});
