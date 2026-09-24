import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AcademicSnapshot } from '../../packages/contracts/index.ts';
import { emptyWorkspace } from '../platform/workspace-model.ts';
import { hasTimetableContent, resourceState } from './resource-state.ts';

const placeholder: AcademicSnapshot = {
  source: 'local',
  referenceDate: '2026-09-24',
  term: { id: '115-1', start: null, end: null },
  courses: [],
  enrolledCourses: [],
  calendarEvents: [],
  gradeTerms: {},
};

test('first fetch replaces empty/sign-in content; cached content survives refresh and expiry', () => {
  assert.equal(resourceState({ hasContent: false, pending: true, authenticated: true }), 'loading');
  assert.equal(
    resourceState({ hasContent: false, pending: true, authenticated: false }),
    'loading',
  );
  assert.equal(resourceState({ hasContent: true, pending: true, authenticated: true }), 'content');
  assert.equal(
    resourceState({ hasContent: true, pending: false, authenticated: false }),
    'content',
  );
  assert.equal(resourceState({ hasContent: false, pending: false, authenticated: true }), 'empty');
  assert.equal(
    resourceState({ hasContent: false, pending: false, authenticated: false }),
    'sign-in',
  );
});

test('placeholder and unrelated successful sections do not establish timetable availability', () => {
  const workspace = emptyWorkspace();
  assert.equal(hasTimetableContent(placeholder, workspace, '115-1'), false);
  assert.equal(
    hasTimetableContent(
      { ...placeholder, source: 'ntou', gradeTerms: { '115-1': [] }, gradesStatus: 'available' },
      workspace,
      '115-1',
    ),
    false,
  );
  assert.equal(
    hasTimetableContent(
      { ...placeholder, timetable: { status: 'available', ignoredCells: 0, reconciledCells: 0 } },
      workspace,
      '115-1',
    ),
    true,
  );
});

test('availability respects the selected term and preserves local and legacy cached courses', () => {
  const course = {
    id: '114-1:local',
    title: '自訂課程',
    code: 'local',
    teacher: '',
    credits: 1,
    day: 1,
    start: '09:10',
    end: '10:00',
    room: '',
  };
  const workspace = { ...emptyWorkspace(), courses: [course] };
  assert.equal(hasTimetableContent(placeholder, workspace, '115-1'), false);
  assert.equal(hasTimetableContent(undefined, workspace, '114-1'), true);
  assert.equal(
    hasTimetableContent({ ...placeholder, courses: [course] }, emptyWorkspace(), '114-1'),
    true,
  );
  assert.equal(
    hasTimetableContent(
      undefined,
      { ...emptyWorkspace(), timetables: { '114-1': placeholder } },
      '114-1',
    ),
    true,
  );
});
