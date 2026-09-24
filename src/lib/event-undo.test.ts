import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreEvent } from './event-undo.ts';
import { emptyWorkspace } from '../platform/workspace-model.ts';

const event = {
  id: 'removed',
  title: '讀書',
  date: '2026-09-24',
  category: '個人' as const,
  start: '',
  end: '',
  room: '',
  description: '',
};
test('event undo preserves later edits and falls back when the old category was removed', () => {
  const workspace = {
    ...emptyWorkspace('a'),
    events: [{ ...event, id: 'later' }],
    eventCalendarIds: { later: 'personal' },
  };
  const restored = restoreEvent(workspace, { owner: 'a', event, calendarId: 'deleted-category' });
  assert.deepEqual(
    restored.events.map((e) => e.id),
    ['later', 'removed'],
  );
  assert.deepEqual(restored.eventCalendarIds, { later: 'personal', removed: 'personal' });
  assert.equal(workspace.events.length, 1);
});
test('event undo refuses account changes or an existing event instead of overwriting', () => {
  assert.throws(() => restoreEvent(emptyWorkspace('b'), { owner: 'a', event }));
  assert.throws(() =>
    restoreEvent({ ...emptyWorkspace('a'), events: [event] }, { owner: 'a', event }),
  );
});
