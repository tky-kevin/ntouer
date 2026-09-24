import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AcademicSnapshot } from '../../packages/contracts/index.ts';
import {
  backupJSON,
  cleanSnapshot,
  courseKey,
  emptyWorkspace,
  parseBackup,
  visibleSnapshot,
  validateWorkspace,
} from './workspace-model.ts';
const snapshot: AcademicSnapshot = {
  source: 'ntou',
  profileId: 'account-a',
  referenceDate: '2026-09-15',
  term: { id: '115-1', start: null, end: null },
  courses: [
    {
      id: 'c1',
      code: 'C1',
      title: 'Course',
      teacher: 'Teacher',
      room: 'R1',
      day: 2,
      start: '13:10',
      end: '15:00',
      credits: 2,
    },
  ],
  calendarEvents: [],
  gradeTerms: {
    '114-1': [{ title: 'Course', type: '選修', credits: 2, score: 80 }],
  },
  sessionExpiresAt: '2026-09-15T01:00:00Z',
};
const make = () => ({ ...emptyWorkspace('account-a'), snapshot });
test('oversized collections are rejected by both reads and backup imports', () => {
  const w = emptyWorkspace();
  w.events = Array.from({ length: 2001 }, (_, i) => ({
    id: `old-${i}`,
    title: 'Synthetic',
    date: '2026-09-24',
    start: '',
    end: '',
    room: '',
    description: '',
    category: '個人' as const,
  }));
  w.calendarCategories = Array.from({ length: 60 }, (_, i) => ({
    id: `category-${i}`,
    name: `分類 ${i}`,
    color: '#123456',
  }));
  assert.throws(() => validateWorkspace(w), /上限/);
  assert.throws(() => parseBackup(backupJSON(w, null)), /上限/);
});

test('large valid v1 backup preserves multibyte data beyond the old fixed file limit', () => {
  const w = emptyWorkspace();
  w.events = Array.from({ length: 2000 }, (_, i) => ({
    id: `event-${i}`,
    title: '活動',
    date: '2026-09-24',
    start: '',
    end: '',
    room: '',
    description: '學'.repeat(2000),
    category: '個人' as const,
  }));
  w.courses = Array.from({ length: 500 }, (_, i) => ({
    ...snapshot.courses[0],
    id: `115-1:course-${i}`,
    note: '筆'.repeat(2000),
  }));
  const text = backupJSON(w, null);
  assert.ok(text.length > 5 * 1024 * 1024);
  assert.ok(new TextEncoder().encode(text).length > 5 * 1024 * 1024);
  const restored = parseBackup(text).workspace;
  assert.deepEqual(restored.events, w.events);
  assert.deepEqual(restored.courses, w.courses);
});
test('backup rejects out-of-range official and temporary scores without normalizing them', () => {
  for (const field of ['score', 'temporaryScore']) {
    for (const score of [-1, 100.01, 150]) {
      const backup = JSON.parse(backupJSON(make(), null));
      backup.workspace.snapshot.gradeTerms['114-1'][0][field] = score;
      assert.throws(() => parseBackup(JSON.stringify(backup)), `${field}=${score}`);
    }
  }
  for (const score of [0, 100, null]) {
    const backup = JSON.parse(backupJSON(make(), null));
    Object.assign(backup.workspace.snapshot.gradeTerms['114-1'][0], {
      score,
      temporaryScore: score,
    });
    assert.doesNotThrow(() => parseBackup(JSON.stringify(backup)));
  }
});
test('optional nested backup fields reject false, null and malformed records before storage', () => {
  for (const [key, value] of [
    ['calendar', { status: 'available', excludedDates: false }],
    ['calendar', null],
    ['timetable', false],
    ['enrolledCourses', false],
    ['scheduleSlots', null],
    ['gradesStatus', 'success'],
    ['syncedAt', false],
  ]) {
    const backup = JSON.parse(backupJSON(make(), null));
    backup.workspace.snapshot[key as string] = value;
    assert.throws(() => parseBackup(JSON.stringify(backup)), String(key));
  }
  const backup = JSON.parse(backupJSON(make(), null));
  backup.workspace.snapshot = false;
  assert.throws(() => parseBackup(JSON.stringify(backup)));
});
test('local edits overlay refreshes without changing the school snapshot, hide and restore courses', () => {
  const w = make(),
    key = courseKey(snapshot.term.id, snapshot.courses[0]);
  w.edits[key] = { note: 'bring notes', color: '#112233', hidden: false };
  assert.equal((visibleSnapshot(w, snapshot).courses[0] as any).note, 'bring notes');
  assert.equal((snapshot.courses[0] as any).note, undefined);
  w.edits[key].hidden = true;
  assert.equal(visibleSnapshot(w, snapshot).courses.length, 0);
  assert.equal(visibleSnapshot(w, snapshot).enrolledCourses?.length, 0);
  w.edits[key].hidden = false;
  assert.equal(visibleSnapshot(w, { ...snapshot, syncedAt: 'new' }).enrolledCourses?.length, 1);
  const other = emptyWorkspace('account-b');
  assert.equal((visibleSnapshot(other, snapshot).courses[0] as any).note, undefined);
});
test('JSON round trip includes local data and published preferences but excludes session metadata', () => {
  const w = make();
  w.courses = [
    {
      ...snapshot.courses[0],
      id: '115-1:custom',
      code: 'CUSTOM',
      note: 'memo',
      color: '#123456',
    },
  ];
  const prefs = '{"theme":"dark","countdowns":["event"]}';
  const json = backupJSON(w, prefs),
    parsed = parseBackup(json);
  assert.equal(json.includes('sessionExpiresAt'), false);
  assert.deepEqual(parsed.workspace.snapshot, cleanSnapshot(snapshot));
  assert.deepEqual(parsed.workspace.courses, w.courses);
  assert.deepEqual(JSON.parse(parsed.preferences!), JSON.parse(prefs));
  assert.equal(visibleSnapshot(w, snapshot).courses.length, 2);
  assert.equal(
    visibleSnapshot(w, { ...snapshot, term: { ...snapshot.term, id: '114-1' } }).courses.length,
    1,
  );
});
test('backup validation rejects credentials, broken dates, unsafe links and incompatible versions', () => {
  const valid = JSON.parse(backupJSON(make(), null));
  const changes = [
    (b: any) => (b.version = 2),
    (b: any) => (b.workspace.password = 'secret'),
    (b: any) => (b.workspace.snapshot.referenceDate = '2026-02-31'),
    (b: any) => (b.workspace.owner = 'wrong-account'),
    (b: any) => (b.workspace.snapshot.enrolledCourses = [{}]),
    (b: any) => (b.preferences = { token: 'secret' }),
    (b: any) => (b.workspace.snapshot.calendar = { sourceUrl: 'javascript:alert(1)' }),
    (b: any) => (b.workspace.snapshot.gradeTerms['114-1'][0].temporaryScore = {}),
  ];
  for (const change of changes) {
    const b = structuredClone(valid);
    change(b);
    assert.throws(() => parseBackup(JSON.stringify(b)));
  }
  assert.throws(() => parseBackup(' '.repeat(5 * 1024 * 1024 + 1)));
});

test('history adopts old workspace snapshots, preserves old terms and round trips without login metadata', async () => {
  const { withSnapshot } = await import('./workspace-model.ts');
  const old = make(),
    next = { ...snapshot, term: { ...snapshot.term, id: '115-2' } };
  const w = withSnapshot(old, next);
  assert.ok(w.timetables?.['115-1']);
  assert.ok(w.timetables?.['115-2']);
  const json = backupJSON(w, null);
  assert.equal(json.includes('sessionExpiresAt'), false);
  assert.deepEqual(
    parseBackup(json).workspace.timetables,
    JSON.parse(JSON.stringify(w.timetables)),
  );
  const invalid = JSON.parse(json);
  invalid.workspace.timetables['115-1'].term.id = '114-1';
  assert.throws(() => parseBackup(JSON.stringify(invalid)));
});

test('local-only workspace backup is readable without school login', () => {
  const workspace = emptyWorkspace();
  workspace.snapshot = {
    source: 'local',
    referenceDate: '2026-09-16',
    term: { id: '115-1', start: null, end: null },
    courses: [],
    gradeTerms: {},
    calendarEvents: [],
  };
  const restored = parseBackup(backupJSON(workspace, null)).workspace;
  assert.equal(restored.snapshot?.source, 'local');
  assert.equal(restored.owner, 'local');
});

test('v1 history remains readable without identity, but explicit foreign history is rejected', () => {
  const workspace = make();
  const table = { term: { id: '114-1', start: null, end: null }, courses: [], calendarEvents: [] };
  workspace.timetables = { '114-1': table };
  assert.deepEqual(parseBackup(backupJSON(workspace, null)).workspace.timetables?.['114-1'], table);
  workspace.timetables['114-1'] = { ...table, profileId: 'account-a' };
  assert.equal(
    parseBackup(backupJSON(workspace, null)).workspace.timetables?.['114-1'].profileId,
    'account-a',
  );
  workspace.timetables['114-1'] = { ...table, profileId: 'account-b' };
  assert.throws(() => parseBackup(backupJSON(workspace, null)));
});

import { calendars, calendarIdFor, categorize } from '../lib/calendar-categories.ts';
test('calendar categories classify school events without changing authoritative event data', () => {
  const w = emptyWorkspace();
  const sample = {
    id: 'holiday',
    title: '中秋節放假',
    kind: '校務' as const,
    date: '2026-09-25',
    start: '',
    end: '',
    room: '',
    description: '',
  };
  assert.equal(calendarIdFor(sample, w), 'holidays');
  assert.equal(calendarIdFor({ ...sample, title: '期末考試' }, w), 'exams');
  assert.equal(calendarIdFor({ ...sample, title: '註冊截止' }, w), 'study');
  assert.equal(calendarIdFor({ ...sample, title: '校內獎學金申請' }, w), 'school');
  w.calendarCategories = [{ id: 'custom', name: '重要日期', color: '#123456' }];
  w.eventCalendarIds = { holiday: 'custom' };
  assert.equal(categorize(sample, w).calendarLabel, '重要日期');
  assert.equal(categorize(sample, w).color, '#123456');
  assert.equal(sample.kind, '校務');
  assert.equal(sample.title, '中秋節放假');
  assert.equal(calendars(w).filter((c) => c.id === 'custom').length, 1);
});
test('old backups acquire optional category defaults and new category assignments roundtrip', () => {
  const old = emptyWorkspace();
  const oldData = parseBackup(backupJSON(old, null));
  assert.deepEqual(oldData.workspace.calendarCategories, []);
  assert.deepEqual(oldData.workspace.eventCalendarIds, {});
  const next = {
    ...old,
    calendarCategories: [{ id: 'custom', name: '讀書會', color: '#abcdef' }],
    eventCalendarIds: { event1: 'custom' },
  };
  const restored = parseBackup(backupJSON(next, null)).workspace;
  assert.deepEqual(restored.calendarCategories, next.calendarCategories);
  assert.deepEqual(restored.eventCalendarIds, next.eventCalendarIds);
  for (const categories of [
    [{ id: 'custom', name: '', color: '#abcdef' }],
    [{ id: 'custom', name: '名稱', color: 'url(evil)' }],
    [...next.calendarCategories, ...next.calendarCategories],
  ])
    assert.throws(
      () => parseBackup(backupJSON({ ...next, calendarCategories: categories }, null)),
      /分類格式/,
    );
});

test('theme-following course colors roundtrip without rewriting explicit legacy colors', () => {
  const w = emptyWorkspace();
  const item = {
    id: 'C',
    title: '課程',
    kind: '課程' as const,
    date: '2026-09-16',
    start: '13:10',
    end: '14:00',
    room: '',
    description: '',
  };
  assert.equal(categorize(item, w).color, undefined);
  w.edits['115-1:C'] = { note: '備註', color: '', hidden: false };
  w.calendarCategories = [{ id: 'courses', name: '課程', color: '' }];
  const restored = parseBackup(backupJSON(w, null)).workspace;
  assert.equal(restored.edits['115-1:C'].color, '');
  assert.equal(categorize(item, restored).color, undefined);
  assert.equal(categorize({ ...item, color: '#80d8f7' }, restored).color, '#80d8f7');
  w.calendarCategories = [{ id: 'courses', name: '課程', color: '#123456' }];
  assert.equal(categorize(item, parseBackup(backupJSON(w, null)).workspace).color, '#123456');
});
