import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { createLocalStore } from './local-store.ts';
import {
  emptyWorkspace,
  validateWorkspace,
  WORKSPACE_LIMITS,
  parseBackup,
  backupJSON,
  type Workspace,
} from './workspace-model.ts';
import { createWorkspaceWriter, WorkspaceWriteError } from './workspace-write.ts';

type Collection = keyof typeof WORKSPACE_LIMITS;
function populated(field: Collection, length: number): Workspace {
  const w = emptyWorkspace();
  const items = Array.from({ length }, (_, i) => i);
  switch (field) {
    case 'courses':
      w.courses = items.map((i) => ({
        id: `115-1:${i}`,
        title: 'Synthetic',
        teacher: 'Teacher',
        room: '',
        day: 1,
        start: '09:00',
        end: '10:00',
        credits: 1,
      }));
      break;
    case 'events':
      w.events = items.map((i) => ({
        id: `event-${i}`,
        title: 'Synthetic',
        date: '2026-09-24',
        start: '',
        end: '',
        room: '',
        description: '',
        category: '個人',
      }));
      break;
    case 'edits':
      w.edits = Object.fromEntries(
        items.map((i) => [`course-${i}`, { note: '', color: '', hidden: false }]),
      );
      break;
    case 'calendarCategories':
      w.calendarCategories = items.map((i) => ({
        id: `c-${i}`,
        name: `分類 ${i}`,
        color: '#123456',
      }));
      break;
    case 'eventCalendarIds':
      w.eventCalendarIds = Object.fromEntries(items.map((i) => [`e-${i}`, 'personal']));
      break;
    case 'timetables':
      w.timetables = Object.fromEntries(
        items.map((i) => [
          `${100 + i}-1`,
          { term: { id: `${100 + i}-1`, start: null, end: null }, courses: [], calendarEvents: [] },
        ]),
      );
      break;
  }
  return w;
}

for (const field of Object.keys(WORKSPACE_LIMITS) as Collection[]) {
  test(`${field}: accepts the limit and rejects oversized writes, reads and imports consistently`, async () => {
    const factory = new IDBFactory();
    const store = createLocalStore(() => factory);
    const writer = createWorkspaceWriter(store);
    const limit = WORKSPACE_LIMITS[field].maximum;
    await writer.write([
      ['workspace:local', populated(field, limit)],
      ['active-owner', 'local'],
    ]);
    await assert.rejects(
      writer.write([
        ['workspace:local', populated(field, limit + 1)],
        ['active-owner', 'other'],
      ]),
      WorkspaceWriteError,
    );
    const fresh = createLocalStore(() => factory);
    assert.equal(await fresh.read('active-owner'), 'local');
    const unchanged = await fresh.read<Workspace>('workspace:local');
    assert.equal(Object.keys(unchanged![field]!).length, limit);

    assert.throws(() => validateWorkspace(populated(field, limit + 1)), /上限/);
    assert.throws(() => parseBackup(backupJSON(populated(field, limit + 1), null)), /上限/);
    await writer.write([['workspace:local', populated(field, limit - 1)]]);
    await writer.write([['workspace:local', populated(field, limit)]]);
    assert.equal(
      Object.keys(validateWorkspace(await store.read('workspace:local'))[field]!).length,
      limit,
    );
  });
}

test('workspace writes reject malformed data and owner mismatches before changing any records', async () => {
  const factory = new IDBFactory(),
    store = createLocalStore(() => factory);
  const writer = createWorkspaceWriter(store);
  await writer.write([
    ['workspace:local', emptyWorkspace()],
    ['active-owner', 'local'],
  ]);
  for (const value of [{ ...emptyWorkspace(), events: [null] }, emptyWorkspace('other')]) {
    await assert.rejects(
      writer.write([
        ['workspace:local', value],
        ['active-owner', 'other'],
      ]),
      WorkspaceWriteError,
    );
  }
  assert.equal(await store.read('active-owner'), 'local');
  assert.deepEqual((await store.read<Workspace>('workspace:local'))?.events, []);
});

test('validation does not adopt another tab revision or bypass the atomic compare', async () => {
  const factory = new IDBFactory(),
    first = createLocalStore(() => factory),
    second = createLocalStore(() => factory);
  const a = createWorkspaceWriter(first),
    b = createWorkspaceWriter(second);
  await a.write([['workspace:local', emptyWorkspace()]]);
  await second.read('workspace:local');
  await a.write([['workspace:local', populated('events', 1)]]);
  await assert.rejects(b.write([['workspace:local', populated('events', 2)]]), /其他分頁/);
  assert.equal((await first.read<Workspace>('workspace:local'))?.events.length, 1);
});
