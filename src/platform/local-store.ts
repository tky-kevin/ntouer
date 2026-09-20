import { LocalDataConflictError } from './local-conflict.ts';

const VERSION = 2;
const STORES = ['records', 'concurrency'];
type Change = { key: string; value?: unknown; remove?: boolean };

// One instance is a page's storage view. Reads never silently advance an observed
// revision after another page changes it: the UI must reload before writing again.
export function createLocalStore(factory: () => IDBFactory, name = 'ntouer-local') {
  let connection: Promise<IDBDatabase> | undefined;
  let epoch: string | undefined;
  let invalidated = false;
  const observed = new Map<string, number>();
  function database() {
    if (invalidated) return Promise.reject(new LocalDataConflictError('upgraded'));
    return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory().open(name, VERSION);
      let rejected = false;
      request.onupgradeneeded = () => {
        if (rejected) {
          request.transaction!.abort();
          return;
        }
        const db = request.result;
        if (!db.objectStoreNames.contains('records')) db.createObjectStore('records');
        if (!db.objectStoreNames.contains('concurrency'))
          db.createObjectStore('concurrency').put(crypto.randomUUID(), 'epoch');
      };
      request.onblocked = () => {
        rejected = true;
        reject(
          Error('本機資料庫升級被舊分頁阻擋，請關閉其他 NTOUer 分頁後重新整理；資料不會刪除。'),
        );
      };
      request.onerror = () =>
        reject(
          request.error?.name === 'VersionError'
            ? new LocalDataConflictError('upgraded')
            : request.error,
        );
      request.onsuccess = () => {
        const db = request.result;
        if (rejected) {
          db.close();
          return;
        }
        db.onversionchange = () => {
          invalidated = true;
          db.close();
        };
        const tx = db.transaction('concurrency');
        const read = tx.objectStore('concurrency').get('epoch');
        tx.oncomplete = () => {
          if (typeof read.result !== 'string') {
            db.close();
            reject(new LocalDataConflictError('upgraded'));
            return;
          }
          epoch = read.result;
          resolve(db);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      };
    }));
  }
  function checkEpoch(value: unknown) {
    if (value !== epoch) throw new LocalDataConflictError('cleared');
  }
  function revision(value: unknown): number {
    if (value === undefined) return 0; // Existing v1 records are adopted without rewriting them.
    if (!Number.isSafeInteger(value) || Number(value) < 0)
      throw new LocalDataConflictError('changed');
    return Number(value);
  }
  async function read<T>(key: string): Promise<T | undefined> {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORES);
      const meta = tx.objectStore('concurrency');
      const generation = meta.get('epoch');
      const version = meta.get('revision:' + key);
      const value = tx.objectStore('records').get(key);
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => {
        try {
          checkEpoch(generation.result);
          const current = revision(version.result);
          if (observed.has(key) && observed.get(key) !== current)
            throw new LocalDataConflictError('changed');
          observed.set(key, current);
          resolve(value.result);
        } catch (error) {
          reject(error);
        }
      };
    });
  }
  async function change(changes: Change[]) {
    if (new Set(changes.map((c) => c.key)).size !== changes.length)
      throw Error('Duplicate local keys');
    const expected = new Map(observed);
    const db = await database();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORES, 'readwrite');
      const records = tx.objectStore('records'),
        meta = tx.objectStore('concurrency');
      const versions = new Map<string, number>();
      let failure: unknown;
      const generation = meta.get('epoch');
      const rows = changes.map((c) => ({
        change: c,
        version: meta.get('revision:' + c.key),
        value: records.get(c.key),
      }));
      // A final request callback keeps every validation and write inside the same
      // active IDB transaction. No await can split the compare from the write.
      const ready = meta.get('epoch');
      ready.onsuccess = () => {
        try {
          checkEpoch(generation.result);
          for (const { change: c, version, value } of rows) {
            const current = revision(version.result);
            if (
              current !== (expected.get(c.key) ?? 0) ||
              (!expected.has(c.key) && value.result !== undefined)
            )
              throw new LocalDataConflictError('changed');
            if (!c.remove && Object.is(value.result, c.value)) continue;
            if (current === Number.MAX_SAFE_INTEGER) throw new LocalDataConflictError('changed');
            versions.set(c.key, current + 1);
          }
          for (const { change: c } of rows) {
            const next = versions.get(c.key);
            if (next === undefined) continue;
            if (c.remove) records.delete(c.key);
            else records.put(c.value, c.key);
            meta.put(next, 'revision:' + c.key);
          }
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.onabort = () => reject(failure || tx.error);
      tx.oncomplete = () => {
        for (const [key, version] of versions) observed.set(key, version);
        resolve();
      };
    });
  }
  async function clear() {
    const db = await database();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORES, 'readwrite');
      const meta = tx.objectStore('concurrency');
      const generation = meta.get('epoch');
      let failure: unknown;
      generation.onsuccess = () => {
        try {
          checkEpoch(generation.result);
          tx.objectStore('records').clear();
          meta.clear();
          meta.put(crypto.randomUUID(), 'epoch');
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.onabort = () => reject(failure || tx.error);
      // Deliberately retain this page's old epoch: only a fresh page may save again.
      tx.oncomplete = () => resolve();
    });
  }
  return {
    read,
    write: (entries: [string, unknown][]) =>
      change(entries.map(([key, value]) => ({ key, value }))),
    remove: (key: string) => change([{ key, remove: true }]),
    clear,
  };
}
