// Published browser data uses a version separate from the app release.
export const STORAGE_VERSION = 1;
export const STORAGE_VERSION_KEY = 'ntouer.storage.version';
export type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function migratePreferences(storage: PreferenceStorage): void {
  const raw = storage.getItem(STORAGE_VERSION_KEY);
  const version = raw === null ? 0 : Number(raw);
  if (!Number.isInteger(version) || version < 0 || version > STORAGE_VERSION)
    throw new Error('UNSUPPORTED_STORAGE_VERSION');
  // Version 0 is the already published ntouer.preferences.v1 format, without a marker.
  // Adoption deliberately preserves its exact contents, including unknown fields.
  if (version === 0) storage.setItem(STORAGE_VERSION_KEY, '1');
  // Future changes: transform old data first, then advance the marker after success.
}

export function preferences(storage: PreferenceStorage & Pick<Storage, 'removeItem'>) {
  return {
    get(key: string) {
      migratePreferences(storage);
      return storage.getItem(key);
    },
    set(key: string, value: string) {
      migratePreferences(storage);
      storage.setItem(key, value);
    },
    remove(key: string) {
      migratePreferences(storage);
      storage.removeItem(key);
    },
  };
}
