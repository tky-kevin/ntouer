import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startDateClock, taipeiDate } from './current-date.ts';
import { localSnapshot } from './sync.ts';
import {
  timetableTerms,
  selectedTerm,
  timetableSnapshot,
  estimatedSemester,
  semesterUpdateHint,
} from './semesters.ts';
import {
  backupJSON,
  parseBackup,
  emptyWorkspace,
  visibleSnapshot,
} from '../platform/workspace-model.ts';
import { readWorkspaceRecord, recoveryJSON } from '../platform/workspace-validation.ts';
import { defaultPreferences, initializeCountdowns, parsePreferences } from './preferences.ts';

test('semester reminders follow date boundaries without inventing remote terms or summer names', () => {
  assert.equal(estimatedSemester('2027-01-31'), '115-1');
  assert.equal(estimatedSemester('2027-02-01'), '115-2');
  assert.equal(estimatedSemester('2027-07-31'), '115-2');
  assert.equal(estimatedSemester('2027-08-01'), '116-1');
  const snapshot = {
    ...localSnapshot(),
    source: 'ntou' as const,
    term: { id: '115-1', start: null, end: null },
  };
  assert.equal(semesterUpdateHint(snapshot, '2027-01-31'), null);
  assert.equal(semesterUpdateHint(snapshot, '2027-02-01'), '115-2');
  assert.equal(snapshot.term.id, '115-1');
  assert.equal(semesterUpdateHint({ ...snapshot, source: 'demo' }, '2027-08-01'), null);
  assert.equal(semesterUpdateHint({ ...snapshot, source: 'local' }, '2027-08-01'), null);
  assert.equal(
    semesterUpdateHint({ ...snapshot, term: { ...snapshot.term, id: '115-3' } }, '2027-08-01'),
    null,
  );
  assert.equal(
    semesterUpdateHint({ ...snapshot, term: { ...snapshot.term, id: '116-1' } }, '2027-02-01'),
    null,
  );
});

test('Taipei midnight and resume advance today independently of network and browser timezone', () => {
  let now = Date.parse('2026-09-22T15:59:59Z'),
    callback = () => {},
    delay = 0,
    cancellations = 0;
  const dates: string[] = [];
  const clock = startDateClock({
    now: () => now,
    onDate: (d) => dates.push(d),
    schedule: (fn, ms) => {
      callback = fn;
      delay = ms;
      return () => {
        cancellations++;
      };
    },
  });
  assert.equal(taipeiDate(now), '2026-09-22');
  assert.equal(delay, 1000);
  now += 1000;
  callback();
  assert.equal(dates.at(-1), '2026-09-23');
  now += 3 * 86400000;
  clock.refresh();
  assert.equal(dates.at(-1), '2026-09-26');
  clock.stop();
  callback();
  assert.equal(dates.length, 3);
  assert.equal(cancellations, 3);
});

test('invalid selected term reconciles and custom-only historical terms remain editable through backups', () => {
  const snapshot = { ...localSnapshot(), term: { id: '115-2', start: null, end: null } };
  const workspace = emptyWorkspace();
  workspace.courses = [
    {
      id: '114-1:custom',
      code: 'LOCAL',
      title: '自行安排',
      teacher: '',
      room: '',
      credits: 0,
      day: 1,
      start: '10:00',
      end: '11:00',
    },
  ];
  const restored = parseBackup(backupJSON(workspace, null)).workspace;
  const terms = timetableTerms(snapshot, restored);
  assert.deepEqual(terms, ['115-2', '114-1']);
  assert.equal(selectedTerm('115-1', terms, '115-2'), '115-2');
  assert.equal(selectedTerm('114-1', terms, '115-2'), '114-1');
  const raw = timetableSnapshot('114-1', snapshot, restored)!;
  assert.equal(raw.source, 'local');
  assert.equal(raw.timetable, undefined);
  assert.equal(raw.calendar, undefined);
  assert.equal(visibleSnapshot(restored, raw).courses[0].title, '自行安排');
});

test('invalid stored data remains exportable without credentials; repaired v1 data can reopen', () => {
  const value = {
    ...emptyWorkspace(),
    snapshot: { ...localSnapshot(), calendar: { status: 'available', excludedDates: false } },
    token: 'must-not-export',
  };
  const original = structuredClone(value);
  assert.throws(() => readWorkspaceRecord(value, 'local'));
  const exported = JSON.parse(recoveryJSON(value));
  assert.equal(exported.workspace.token, undefined);
  assert.equal(exported.workspace.snapshot.calendar.excludedDates, false);
  exported.workspace.snapshot.calendar.excludedDates = [];
  assert.equal(readWorkspaceRecord(exported.workspace, 'local').owner, 'local');
  assert.deepEqual(value, original);
});

test('valid stored workspaces can be exported and imported regardless of the former upload limit', () => {
  const value = emptyWorkspace();
  value.events = Array.from({ length: 300 }, (_, i) => ({
    id: String(i),
    title: '活動',
    date: '2026-09-22',
    category: '個人',
    start: '',
    end: '',
    room: '',
    description: 'a'.repeat(20000),
    sourceUrl: undefined,
  }));
  assert.equal(readWorkspaceRecord(value, 'local').events.length, 300);
  assert.equal(parseBackup(backupJSON(value, null)).workspace.events.length, 300);
});

test('semester event replacement does not replace saved selections during sync or reload', () => {
  const events = [
    {
      id: 'new',
      title: '新學期',
      date: '2027-03-01',
      category: '校務' as const,
      start: '',
      end: '',
      room: '',
      description: '',
    },
  ];
  const saved = parsePreferences(
    JSON.stringify({
      ...defaultPreferences(),
      countdowns: ['old'],
      primary: 'old',
      countdownsInitialized: undefined,
    }),
  );
  const before = initializeCountdowns(saved, events, '2027-02-01');
  const reloaded = initializeCountdowns(
    parsePreferences(JSON.stringify(before)),
    events,
    '2027-02-01',
  );
  assert.deepEqual(before, saved);
  assert.deepEqual(reloaded, saved);
  const fresh = initializeCountdowns(defaultPreferences(), events, '2027-02-01');
  assert.deepEqual(fresh.countdowns, ['new']);
  assert.equal(fresh.primary, 'new');
});
