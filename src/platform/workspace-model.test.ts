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
test('local edits overlay refreshes without changing the school snapshot, hide and restore courses', () => {
  const w = make(),
    key = courseKey(snapshot.term.id, snapshot.courses[0]);
  w.edits[key] = { note: 'bring notes', color: '#112233', hidden: false };
  assert.equal(
    (visibleSnapshot(w, snapshot).courses[0] as any).note,
    'bring notes',
  );
  assert.equal((snapshot.courses[0] as any).note, undefined);
  w.edits[key].hidden = true;
  assert.equal(visibleSnapshot(w, snapshot).courses.length, 0);
  assert.equal(visibleSnapshot(w, snapshot).enrolledCourses?.length, 0);
  w.edits[key].hidden = false;
  assert.equal(
    visibleSnapshot(w, { ...snapshot, syncedAt: 'new' }).enrolledCourses
      ?.length,
    1,
  );
  const other = emptyWorkspace('account-b');
  assert.equal(
    (visibleSnapshot(other, snapshot).courses[0] as any).note,
    undefined,
  );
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
    visibleSnapshot(w, { ...snapshot, term: { ...snapshot.term, id: '114-1' } })
      .courses.length,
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
    (b: any) =>
      (b.workspace.snapshot.calendar = { sourceUrl: 'javascript:alert(1)' }),
    (b: any) =>
      (b.workspace.snapshot.gradeTerms['114-1'][0].temporaryScore = {}),
  ];
  for (const change of changes) {
    const b = structuredClone(valid);
    change(b);
    assert.throws(() => parseBackup(JSON.stringify(b)));
  }
  assert.throws(() => parseBackup(' '.repeat(5 * 1024 * 1024 + 1)));
});

test('history adopts old workspace snapshots, preserves old terms and round trips without login metadata', async()=>{
 const {withSnapshot}=await import('./workspace-model.ts');const old=make(),next={...snapshot,term:{...snapshot.term,id:'115-2'}};const w=withSnapshot(old,next);
 assert.ok(w.timetables?.['115-1']);assert.ok(w.timetables?.['115-2']);const json=backupJSON(w,null);assert.equal(json.includes('sessionExpiresAt'),false);assert.deepEqual(parseBackup(json).workspace.timetables,JSON.parse(JSON.stringify(w.timetables)));
 const invalid=JSON.parse(json);invalid.workspace.timetables['115-1'].term.id='114-1';assert.throws(()=>parseBackup(JSON.stringify(invalid)));
});

test('local-only workspace backup is readable without school login',()=>{
 const workspace=emptyWorkspace();
 workspace.snapshot={source:'local',referenceDate:'2026-09-16',term:{id:'115-1',start:null,end:null},courses:[],gradeTerms:{},calendarEvents:[]};
 const restored=parseBackup(backupJSON(workspace,null)).workspace;
 assert.equal(restored.snapshot?.source,'local');assert.equal(restored.owner,'local');
});
