import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CampusEvent } from '../../packages/contracts/index.ts';
import { preferences as platformPreferences } from '../platform/storage.ts';
import {
  countdownSelection,
  defaultPreferences,
  initializeCountdowns,
  parsePreferences,
  PREFERENCES_KEY,
  readPreferences,
  savePreferences,
} from './preferences.ts';

const legacy = {
  theme: 'custom',
  custom: { canvas: '#ffffff', accent: '#e5c52a' },
  countdowns: ['second', 'first'],
  primary: 'second',
  shortcuts: ['settings', 'grades'],
};
const events: CampusEvent[] = ['past', 'first', 'second', 'third'].map((id, index) => ({
  id,
  title: id,
  date: `2026-09-${20 + index}`,
  start: '',
  end: '',
  room: '',
  description: '',
  category: '校務',
}));

test('published v1 preferences survive platform migration and a save/reload round trip', () => {
  const records = new Map([[PREFERENCES_KEY, JSON.stringify(legacy)]]);
  const port = platformPreferences({
    removeItem: (key) => {
      records.delete(key);
    },
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => {
      records.set(key, value);
    },
  });
  const loaded = readPreferences(port);
  assert.deepEqual(loaded, { ...legacy, countdownsInitialized: true });
  assert.equal(records.get('ntouer.storage.version'), '1');
  assert.equal(savePreferences(port, loaded), true);
  assert.deepEqual(readPreferences(port), { ...legacy, countdownsInitialized: true });
});

for (const raw of [null, '', '{', 'null', '[]', '42', '"harbor"']) {
  test(`invalid preference document uses isolated defaults: ${raw}`, () => {
    const parsed = parsePreferences(raw);
    assert.deepEqual(parsed, defaultPreferences());
    parsed.custom.canvas = '#000000';
    parsed.shortcuts.length = 0;
    assert.equal(defaultPreferences().custom.canvas, '#101820');
    assert.equal(defaultPreferences().shortcuts.length, 3);
  });
}

test('invalid fields are sanitized independently without discarding valid v1 selections', () => {
  assert.deepEqual(
    parsePreferences(
      JSON.stringify({
        theme: 'unknown',
        custom: { canvas: 'red', accent: '#ffffff' },
        countdowns: ['first', false, 'first', 'second', 'x'.repeat(100)],
        primary: 3,
        shortcuts: ['settings', 'bad', 'grades', 'settings', 'calendar', 'system', 'timetable'],
      }),
    ),
    {
      ...defaultPreferences(),
      countdowns: ['first', 'second'],
      countdownsInitialized: true,
      shortcuts: ['settings', 'grades', 'calendar', 'system'],
    },
  );
});

test('intentional empty selections remain empty across initialization and persistence', () => {
  const value = parsePreferences(
    JSON.stringify({ ...legacy, countdowns: [], primary: '', shortcuts: [] }),
  );
  assert.deepEqual(initializeCountdowns(value, events, '2026-09-21'), value);
  assert.deepEqual(parsePreferences(JSON.stringify(value)), value);
});

test('delayed calendar data preserves saved IDs and the chosen primary', () => {
  const value = parsePreferences(JSON.stringify(legacy));
  const waiting = initializeCountdowns(value, [], '2026-09-21');
  assert.deepEqual(waiting, value);
  assert.deepEqual(initializeCountdowns(waiting, events, '2026-09-21'), value);
});

test('unmatched defaults use two upcoming events without mutating the saved value', () => {
  const value = defaultPreferences();
  const initialized = initializeCountdowns(value, events, '2026-09-21');
  assert.deepEqual(initialized.countdowns, ['first', 'second']);
  assert.deepEqual(value, defaultPreferences());
});

test('saving countdown drafts removes vanished events and repairs a removed primary', () => {
  assert.deepEqual(countdownSelection(['gone', 'second', 'first', 'second'], 'gone', events), {
    countdowns: ['second', 'first'],
    primary: 'second',
  });
  assert.deepEqual(countdownSelection(['first', 'second'], 'second', events), {
    countdowns: ['first', 'second'],
    primary: 'second',
  });
  assert.deepEqual(countdownSelection([], 'second', events), { countdowns: [], primary: '' });
});

test('storage failure is reported without changing the in-memory preference or prior saved data', () => {
  const value = parsePreferences(JSON.stringify(legacy));
  let saved = JSON.stringify(defaultPreferences());
  let blocked = true;
  const port = {
    get: () => saved,
    set: (_key: string, raw: string) => {
      if (blocked) throw new Error('quota');
      saved = raw;
    },
  };
  assert.equal(savePreferences(port, value), false);
  assert.deepEqual(value, { ...legacy, countdownsInitialized: true });
  assert.deepEqual(readPreferences(port), defaultPreferences());
  blocked = false;
  assert.equal(savePreferences(port, value), true);
  assert.deepEqual(readPreferences(port), value);
});

test('unavailable preference storage falls back safely', () => {
  assert.deepEqual(
    readPreferences({
      get: () => {
        throw new Error('denied');
      },
      set: () => {},
    }),
    defaultPreferences(),
  );
});
