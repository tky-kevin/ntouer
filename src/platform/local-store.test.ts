import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { createLocalStore } from './local-store.ts';
import { createCredentialVault } from './credentials.ts';

function pages() {
  const factory = new IDBFactory();
  return { factory, page: () => createLocalStore(() => factory) };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test('two pages cannot overwrite edits based on the same workspace revision', async () => {
  const { page } = pages();
  const a = page(),
    b = page();
  await a.write([['workspace:a', { note: 'original' }]]);
  await a.read('workspace:a');
  await b.read('workspace:a');
  await a.write([['workspace:a', { note: 'new edit' }]]);
  await assert.rejects(b.write([['workspace:a', { note: 'stale edit' }]]), /其他分頁/);
  assert.deepEqual(await page().read('workspace:a'), { note: 'new edit' });
});

test('clear prevents a stale page from resurrecting workspaces or saved credentials', async () => {
  const { page } = pages();
  const a = page(),
    b = page();
  await a.write([
    ['workspace:a', { note: 'original' }],
    ['credentials', { encrypted: 'synthetic' }],
  ]);
  await b.read('workspace:a');
  await b.read('credentials');
  await a.clear();
  await assert.rejects(b.write([['workspace:a', { note: 'resurrected' }]]), /刪除/);
  await assert.rejects(b.write([['credentials', { encrypted: 'late save' }]]), /刪除/);
  assert.equal(await page().read('workspace:a'), undefined);
  assert.equal(await page().read('credentials'), undefined);
});

test('simultaneous writes have one winner and a conflict rolls back every key', async () => {
  const { page } = pages();
  const a = page(),
    b = page();
  await a.write([
    ['workspace:a', 'original'],
    ['active-owner', 'a'],
  ]);
  await b.read('workspace:a');
  await b.read('active-owner');
  const results = await Promise.allSettled([
    a.write([['workspace:a', 'winner']]),
    b.write([
      ['active-owner', 'b'],
      ['workspace:a', 'loser'],
    ]),
  ]);
  assert.deepEqual(
    results.map((r) => r.status),
    ['fulfilled', 'rejected'],
  );
  const fresh = page();
  assert.equal(await fresh.read('workspace:a'), 'winner');
  assert.equal(await fresh.read('active-owner'), 'a');
  // A new read must not silently authorize stale in-memory data to overwrite the winner.
  await assert.rejects(b.read('workspace:a'), /其他分頁/);
  await assert.rejects(b.write([['workspace:a', 'retry']]), /其他分頁/);
});

test('different accounts can save independently; repeated active-owner selection is harmless', async () => {
  const { page } = pages();
  const a = page(),
    b = page();
  await a.write([['active-owner', 'a']]);
  await b.read('active-owner');
  await a.write([
    ['active-owner', 'a'],
    ['workspace:a', 'A'],
  ]);
  await b.write([
    ['active-owner', 'a'],
    ['workspace:b', 'B'],
  ]);
  assert.equal(await a.read('workspace:b'), 'B');
  assert.equal(await b.read('workspace:a'), 'A');
});

test('credential removal keeps a tombstone that rejects an outstanding save', async () => {
  const { page } = pages();
  const a = page(),
    b = page();
  await a.write([['credentials', 'encrypted']]);
  await b.read('credentials');
  await a.remove('credentials');
  await assert.rejects(b.write([['credentials', 'late save']]), /其他分頁/);
  assert.equal(await page().read('credentials'), undefined);
});

test('a fresh page can save after clear, but every pre-clear page remains invalid', async () => {
  const { page } = pages();
  const old = page();
  await old.read('workspace:a');
  await old.clear();
  const fresh = page();
  await fresh.write([['workspace:a', 'new generation']]);
  await assert.rejects(old.read('workspace:a'), /刪除/);
  await assert.rejects(old.write([['new-key', 'late']]), /刪除/);
  await assert.rejects(old.clear(), /刪除/);
  assert.equal(await fresh.read('workspace:a'), 'new generation');
});

test('an IDB clone failure aborts all writes and leaves revisions usable', async () => {
  const { page } = pages();
  const a = page();
  await a.write([['workspace:a', 'original']]);
  await assert.rejects(
    a.write([
      ['workspace:a', 'changed'],
      ['invalid', () => {}],
    ]),
  );
  assert.equal(await a.read('workspace:a'), 'original');
  await a.write([['workspace:a', 'retry']]);
  assert.equal(await a.read('workspace:a'), 'retry');
});

test('v1 upgrade preserves records and non-exportable keys; rollback cannot open v1 for writing', async () => {
  const { factory, page } = pages();
  const legacy = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open('ntouer-local', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('records');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  const workspace = { version: 1, owner: 'a', events: [{ title: 'preserved' }] };
  await new Promise<void>((resolve, reject) => {
    const tx = legacy.transaction('records', 'readwrite');
    tx.objectStore('records').put(workspace, 'workspace:a');
    tx.objectStore('records').put(key, 'credentials');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  legacy.close();
  const upgraded = page();
  assert.deepEqual(await upgraded.read('workspace:a'), workspace);
  const restoredKey = await upgraded.read<CryptoKey>('credentials');
  assert.ok(restoredKey);
  assert.equal(restoredKey.extractable, false);
  const iv = new Uint8Array(12);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new Uint8Array([1, 2]),
  );
  assert.deepEqual(
    new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, restoredKey, encrypted)),
    new Uint8Array([1, 2]),
  );
  await upgraded.write([['workspace:a', { ...workspace, edited: true }]]);
  await assert.rejects(
    new Promise((resolve, reject) => {
      const request = factory.open('ntouer-local', 1);
      request.onsuccess = () => {
        request.result.close();
        resolve(undefined);
      };
      request.onerror = () => reject(request.error);
    }),
    { name: 'VersionError' },
  );
  assert.equal((await page().read<{ edited: boolean }>('workspace:a'))?.edited, true);
});

test('version change closes a page connection and prevents it from reconnecting with stale data', async () => {
  const { factory, page } = pages();
  const a = page();
  await a.read('workspace:a');
  const next = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open('ntouer-local', 3);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  next.close();
  await assert.rejects(a.write([['workspace:a', 'late']]), /版本/);
});

test('an old open connection blocks migration explicitly; closing it permits a preserving retry', async () => {
  const { factory, page } = pages();
  const legacy = await new Promise<IDBDatabase>((resolve) => {
    const request = factory.open('ntouer-local', 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore('records').put('kept', 'workspace:a');
    request.onsuccess = () => resolve(request.result);
  });
  await assert.rejects(page().read('workspace:a'), /舊分頁阻擋/);
  legacy.close();
  assert.equal(await page().read('workspace:a'), 'kept');
});

test('deleting data during a device prompt prevents credentials from being returned', async () => {
  const { page } = pages();
  const a = page(),
    b = page();
  type Saved = Awaited<ReturnType<Parameters<typeof createCredentialVault>[0]['read']>>;
  const store = (db: ReturnType<typeof page>) => ({
    read: () => db.read<Saved>('credentials'),
    write: (value: Saved) => db.write([['credentials', value]]),
    remove: () => db.remove('credentials'),
  });
  const bytes = new Uint8Array(32).fill(7).buffer;
  const device = {
    available: async () => true,
    create: async () => ({ id: new ArrayBuffer(1), bytes }),
    unlock: async () => bytes,
  };
  await createCredentialVault(store(a), device).save('synthetic', 'synthetic');
  const entered = deferred<void>(),
    resume = deferred<ArrayBuffer>();
  const pending = createCredentialVault(store(b), {
    ...device,
    unlock: () => {
      entered.resolve();
      return resume.promise;
    },
  }).load();
  const rejected = assert.rejects(pending, /刪除/);
  await entered.promise;
  await a.clear();
  resume.resolve(bytes);
  await rejected;
});
