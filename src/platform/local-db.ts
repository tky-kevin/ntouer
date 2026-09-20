import { clearViewState } from './view-state.ts';
let connection: Promise<IDBDatabase> | undefined;
function database() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('ntouer-local', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('records');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      connection = undefined;
      reject(request.error);
    };
    request.onblocked = () => {
      connection = undefined;
      reject(Error('本機資料庫被其他分頁占用'));
    };
  }));
}
export async function readLocal<T>(key: string): Promise<T | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db.transaction('records').objectStore('records').get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function writeLocal(key: string, value: unknown) {
  return writeLocalEntries([[key, value]]);
}
export async function writeLocalEntries(entries: [string, unknown][]) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite');
    for (const [key, value] of entries) tx.objectStore('records').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
export async function removeLocal(key: string) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite');
    tx.objectStore('records').delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const LOGOUT_PENDING = 'ntouer.logout-pending';
export const pendingLocalLogout = () => localStorage.getItem(LOGOUT_PENDING) === '1';
export const completeLocalLogout = () => localStorage.removeItem(LOGOUT_PENDING);
export async function clearLocalData() {
  localStorage.setItem(LOGOUT_PENDING, '1');
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('records', 'readwrite');
    tx.objectStore('records').clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  clearViewState();
  for (const key of ['ntouer.preferences.v1', 'ntouer.storage.version'])
    localStorage.removeItem(key);
}
