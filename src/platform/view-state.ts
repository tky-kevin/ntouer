// Navigation preferences only; never put academic records or credentials here.
export const VIEW_PREFIX = 'ntouer.views.v1:';
let cleared = false;
export function clearViewState() {
  cleared = true;
  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(VIEW_PREFIX)) sessionStorage.removeItem(key);
  } catch {}
}
export function readViewValue<T>(
  storage: Pick<Storage, 'getItem'>,
  key: string,
  fallback: T,
  accept: (v: unknown) => boolean,
): T {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return fallback;
    const value: unknown = JSON.parse(raw);
    return accept(value) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}
export function readView<T>(key: string, fallback: T, accept: (v: unknown) => boolean): T {
  try {
    return readViewValue(sessionStorage, key, fallback, accept);
  } catch {
    return fallback;
  }
}
export function writeView(key: string, value: unknown) {
  if (cleared) return;
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Navigation still works if session storage is disabled. */
  }
}
