import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migratePreferences, preferences, STORAGE_VERSION_KEY } from './storage.ts';

function memory(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => {
      values.delete(key);
    },
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}
test('adopts published preferences without losing customization; migration is repeatable', () => {
  const published =
    '{"theme":"custom","custom":{"accent":"#123456"},"countdowns":["midterm"],"primary":"midterm","shortcuts":["grades"],"unknown":"preserve"}';
  const storage = memory({ 'ntouer.preferences.v1': published });
  migratePreferences(storage);
  migratePreferences(storage);
  assert.equal(storage.getItem('ntouer.preferences.v1'), published);
  assert.equal(storage.getItem(STORAGE_VERSION_KEY), '1');
});
test('older clients must not overwrite future or malformed storage', () => {
  for (const version of ['2', 'bad', '-1', '1.5']) {
    const storage = memory({ [STORAGE_VERSION_KEY]: version, 'ntouer.preferences.v1': 'original' });
    assert.throws(
      () => preferences(storage).set('ntouer.preferences.v1', 'replacement'),
      /UNSUPPORTED/,
    );
    assert.equal(storage.getItem('ntouer.preferences.v1'), 'original');
  }
});
test('failed migration stops preference writes and can be retried', () => {
  const storage = memory();
  const original = storage.setItem;
  storage.setItem = () => {
    throw new Error('quota');
  };
  assert.throws(() => preferences(storage).set('ntouer.preferences.v1', 'new'), /quota/);
  assert.equal(storage.getItem('ntouer.preferences.v1'), null);
  storage.setItem = original;
  preferences(storage).set('ntouer.preferences.v1', 'new');
  assert.equal(storage.getItem(STORAGE_VERSION_KEY), '1');
});

test('preference removal preserves other keys and rejects future storage versions', () => {
  const storage = memory({ 'ntouer.preferences.v1': 'old', unrelated: 'keep' });
  preferences(storage).remove('ntouer.preferences.v1');
  assert.equal(storage.getItem('ntouer.preferences.v1'), null);
  assert.equal(storage.getItem('unrelated'), 'keep');
  storage.setItem(STORAGE_VERSION_KEY, '2');
  storage.setItem('ntouer.preferences.v1', 'future');
  assert.throws(() => preferences(storage).remove('ntouer.preferences.v1'), /UNSUPPORTED/);
  assert.equal(storage.getItem('ntouer.preferences.v1'), 'future');
});
