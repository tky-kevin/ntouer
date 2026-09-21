import { clearViewState } from './view-state.ts';
import { createLocalStore } from './local-store.ts';
const store = createLocalStore(() => indexedDB);
export const readLocal = store.read;
export const writeLocalEntries = store.write;
export const removeLocal = store.remove;
export const writeLocal = (key: string, value: unknown) => store.write([[key, value]]);

const LOGOUT_PENDING = 'ntouer.logout-pending';
export const pendingLocalLogout = () => localStorage.getItem(LOGOUT_PENDING) === '1';
export const completeLocalLogout = () => localStorage.removeItem(LOGOUT_PENDING);
export async function clearLocalData() {
  localStorage.setItem(LOGOUT_PENDING, '1');
  await store.clear();
  clearViewState();
  for (const key of ['ntouer.preferences.v1', 'ntouer.storage.version'])
    localStorage.removeItem(key);
}
