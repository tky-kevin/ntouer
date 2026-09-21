import assert from 'node:assert/strict';
import type { SessionStore } from './ports.ts';

// Run the same interleavings against memory and the SQLite-backed D1 adapter.
export async function verifySessionCommit(store: SessionStore) {
  await store.insert('lease', 'original', 1000);
  assert.equal(await store.acquire('lease', 100, 220), true);
  assert.equal(await store.update('lease', 'first', 101, 220), true);
  assert.equal(await store.update('lease', 'expired lease', 220, 220), false);
  assert.equal(await store.acquire('lease', 221, 341), true);
  assert.equal(await store.update('lease', 'stale writer', 222, 220), false);
  await store.release('lease', 220);
  assert.equal(await store.acquire('lease', 223, 343), false);
  assert.equal(await store.update('lease', 'second', 224, 341), true);
  assert.equal((await store.get('lease', 224))?.payload, 'second');
  await store.release('lease', 341);
  assert.equal(await store.acquire('lease', 225, 345), true);
  await store.delete('lease');
  assert.equal(await store.update('lease', 'revoked writer', 226, 345), false);
  assert.equal(await store.get('lease', 226), null);

  await store.insert('expiry', 'original', 300);
  await store.acquire('expiry', 290, 410);
  assert.equal(await store.update('expiry', 'last valid', 299, 410), true);
  assert.equal(await store.update('expiry', 'too late', 300, 410), false);
  assert.equal((await store.get('expiry', 299))?.payload, 'last valid');
  assert.equal(await store.get('expiry', 300), null);
}
