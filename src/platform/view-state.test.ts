import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readViewValue } from './view-state.ts';
test('view preferences tolerate unavailable, malformed and invalid stored values', () => {
  const accept = (v: unknown) => v === 'home' || v === 'calendar';
  assert.equal(
    readViewValue({ getItem: () => JSON.stringify('calendar') }, 'view', 'home', accept),
    'calendar',
  );
  for (const raw of [null, '{', 'null', '"invalid"', '{}'])
    assert.equal(readViewValue({ getItem: () => raw }, 'view', 'home', accept), 'home');
  assert.equal(
    readViewValue(
      {
        getItem: () => {
          throw Error('disabled');
        },
      },
      'view',
      'home',
      accept,
    ),
    'home',
  );
});
