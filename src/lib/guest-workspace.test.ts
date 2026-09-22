import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CampusEvent, Course } from '../../packages/contracts/index.ts';
import { emptyWorkspace } from '../platform/workspace-model.ts';
import { localSnapshot } from './sync.ts';
import { mergeGuestWorkspace } from './guest-workspace.ts';

const event = (id: string, title: string): CampusEvent => ({
  id,
  title,
  date: '2026-09-22',
  start: '',
  end: '',
  room: '',
  category: '個人',
  description: '',
});
const course = (id: string, title: string): Course => ({
  id,
  title,
  room: '',
  teacher: '',
  day: 1,
  start: '08:20',
  end: '09:10',
  credits: 1,
});

test('guest custom records merge by ID with account precedence and without mutating either input', () => {
  const guest = {
    ...emptyWorkspace(),
    events: [event('same', 'guest'), event('new', 'new')],
    courses: [course('same', 'guest'), course('new', 'new')],
  };
  const account = {
    ...emptyWorkspace('a'),
    events: [event('same', 'account')],
    courses: [course('same', 'account')],
  };
  const before = structuredClone({ guest, account });
  const result = mergeGuestWorkspace(account, guest);
  assert.deepEqual(
    result.events.map((e) => e.title),
    ['account', 'new'],
  );
  assert.deepEqual(
    result.courses.map((c) => c.title),
    ['account', 'new'],
  );
  assert.deepEqual({ guest, account }, before);
  assert.deepEqual(mergeGuestWorkspace(result, guest), result);
});

test('account wins edit, category and event assignment conflicts, while unique guest values survive', () => {
  const guestEdit = { note: 'guest', color: '#123456', hidden: false };
  const accountEdit = { ...guestEdit, note: 'account', hidden: true };
  const guest = {
    ...emptyWorkspace(),
    edits: { same: guestEdit, unique: guestEdit },
    calendarCategories: [
      { id: 'same', name: 'guest', color: '#123456' },
      { id: 'unique', name: 'unique', color: '#123456' },
    ],
    eventCalendarIds: { same: 'guest', unique: 'unique' },
  };
  const account = {
    ...emptyWorkspace('a'),
    edits: { same: accountEdit },
    calendarCategories: [{ id: 'same', name: 'account', color: '#654321' }],
    eventCalendarIds: { same: 'account' },
  };
  const result = mergeGuestWorkspace(account, guest);
  assert.deepEqual(result.edits, { same: accountEdit, unique: guestEdit });
  assert.deepEqual(
    result.calendarCategories?.map((c) => c.name),
    ['account', 'unique'],
  );
  assert.deepEqual(result.eventCalendarIds, { same: 'account', unique: 'unique' });
});

test('guest snapshots and historical timetable data never replace account school data', () => {
  const snapshot = { ...localSnapshot(), profileId: 'a' };
  const account = { ...emptyWorkspace('a'), snapshot, timetables: {} };
  const guest = { ...emptyWorkspace(), snapshot: { ...localSnapshot(), profileId: 'guest' } };
  const result = mergeGuestWorkspace(account, guest);
  assert.equal(result.owner, 'a');
  assert.equal(result.snapshot, snapshot);
  assert.equal(result.timetables, account.timetables);
  assert.equal(mergeGuestWorkspace(emptyWorkspace('b'), guest).snapshot, undefined);
});

test('old workspaces without optional classification fields remain valid', () => {
  const result = mergeGuestWorkspace(emptyWorkspace('a'), emptyWorkspace());
  assert.deepEqual(result.calendarCategories, []);
  assert.deepEqual(result.eventCalendarIds, {});
});

test('another authenticated account cannot be merged as guest or used as the guest destination', () => {
  assert.throws(() => mergeGuestWorkspace(emptyWorkspace('a'), emptyWorkspace('b')), /帳號不符/);
  assert.throws(() => mergeGuestWorkspace(emptyWorkspace(), emptyWorkspace()), /帳號不符/);
});
