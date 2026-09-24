import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localSnapshot, mergePart, sectionForView, historicalTerms } from './sync.ts';
import { runSync } from './sync-run.ts';
import { emptyWorkspace, type Workspace } from '../platform/workspace-model.ts';
import { ApiClientError } from '../../packages/api-client/index.ts';
import type { AcademicSnapshot } from '../../packages/contracts/index.ts';
import { LocalDataConflictError } from '../platform/local-conflict.ts';
import { WorkspaceWriteError } from '../platform/workspace-write.ts';

test('a storage conflict stops sync without publishing or fetching the next section', async () => {
  const { ports, calls } = syncHarness();
  const before = ports.read();
  ports.save = async () => {
    throw new LocalDataConflictError('changed');
  };
  const result = await runSync(ports);
  assert.deepEqual(calls, ['courses']);
  assert.equal(ports.read().workspace, before.workspace);
  assert.equal(ports.read().snapshot, before.snapshot);
  assert.equal(result.errors.length, 1);
  assert.ok(result.errors[0] instanceof LocalDataConflictError);
});

test('a workspace invariant rejection stops sync without publishing unsavable data', async () => {
  const { ports, calls } = syncHarness();
  const before = ports.read();
  ports.save = async () => {
    throw new WorkspaceWriteError('資料超限，未保存');
  };
  const result = await runSync(ports);
  assert.deepEqual(calls, ['courses']);
  assert.equal(ports.read().workspace, before.workspace);
  assert.equal(ports.read().snapshot, before.snapshot);
  assert.ok(result.errors[0] instanceof WorkspaceWriteError);
});

test('a completed save cannot publish into a superseding UI operation', async () => {
  const { ports, calls } = syncHarness();
  const before = ports.read();
  ports.save = async () => {
    ports.active = () => false;
  };
  await runSync(ports);
  assert.deepEqual(calls, ['courses']);
  assert.equal(ports.read().workspace, before.workspace);
  assert.equal(ports.read().snapshot, before.snapshot);
});

function syncHarness() {
  let snapshot: AcademicSnapshot = {
    ...localSnapshot(),
    term: { id: '115-1', start: null, end: null },
    profileId: 'account-a',
    gradeTerms: { '114-1': [], '113-2': [] },
  };
  let workspace: Workspace = { ...emptyWorkspace('account-a'), snapshot };
  const calls: string[] = [];
  const saved: string[] = [];
  const ports: Parameters<typeof runSync>[0] = {
    owner: 'account-a',
    authenticated: true,
    signal: new AbortController().signal,
    active: () => true,
    view: () => 'home',
    read: () => ({ workspace, snapshot }),
    publish: (w, s) => {
      workspace = w;
      snapshot = s;
    },
    save: async (w) => {
      saved.push(w.owner);
    },
    progress: () => {},
    api: {
      getPart: async (section) => {
        calls.push(section);
        return {
          section,
          profileId: 'account-a',
          ...(section === 'courses'
            ? { term: snapshot.term, courses: [] }
            : { gradeTerms: snapshot.gradeTerms }),
        };
      },
      getCalendar: async () => {
        calls.push('calendar');
        return { section: 'calendar', calendarEvents: [] };
      },
      getTimetable: async (term) => {
        calls.push(term);
        return {
          profileId: 'account-a',
          term: { id: term, start: null, end: null },
          courses: [],
          calendarEvents: [],
        };
      },
    },
  };
  return { ports, calls, saved };
}

test('sync exposes remaining historical terms and clears them when the queue stops', async () => {
  for (const stop of [false, true]) {
    const { ports } = syncHarness();
    let pendingTerms: string[] = [];
    const observed: string[][] = [];
    ports.progress = (_percent, _sections, terms) => {
      pendingTerms = terms;
      observed.push([...terms]);
    };
    const getTimetable = ports.api.getTimetable;
    ports.api.getTimetable = async (term, signal) => {
      assert.equal(pendingTerms[0], term);
      if (stop) throw new ApiClientError('RATE_LIMITED', '稍後再試', 'queue-stop', 429);
      return getTimetable(term, signal);
    };
    await runSync(ports);
    assert.deepEqual(observed[0], ['114-1', '113-2']);
    assert.deepEqual(pendingTerms, []);
    assert.equal(
      observed.some((terms) => terms.length === 1 && terms[0] === '113-2'),
      !stop,
    );
  }
});

test('public-only sync never marks private historical timetables as loading', async () => {
  const { ports } = syncHarness();
  ports.authenticated = false;
  ports.progress = (_percent, sections, terms) => {
    assert.ok(sections.every((section) => section === 'calendar'));
    assert.deepEqual(terms, []);
  };
  await runSync(ports);
});

test('no records preserves last known grades, records incomplete status and reports it', async () => {
  const { ports } = syncHarness();
  const getPart = ports.api.getPart;
  ports.api.getPart = async (section) =>
    section === 'grades'
      ? { section, profileId: 'account-a', gradeTerms: {}, gradesStatus: 'no_records_returned' }
      : getPart(section);
  const grades = ports.read().snapshot.gradeTerms;
  const result = await runSync(ports);
  assert.deepEqual(ports.read().workspace.snapshot?.gradeTerms, grades);
  assert.equal(ports.read().snapshot.gradesStatus, 'no_records_returned');
  assert.equal(result.errors.length, 1);
  const corrected = mergePart(ports.read().snapshot, {
    section: 'grades',
    gradeTerms: { '114-1': [] },
    gradesStatus: 'available',
  });
  assert.deepEqual(corrected.gradeTerms, { '114-1': [] });
  const legacyEmpty = mergePart(ports.read().snapshot, { section: 'grades', gradeTerms: {} });
  assert.deepEqual(legacyEmpty.gradeTerms, grades);
  assert.equal(legacyEmpty.gradesStatus, 'no_records_returned');
  const legacyUpdate = mergePart(legacyEmpty, {
    section: 'grades',
    gradeTerms: { '114-1': [{ title: 'Updated', type: '', credits: 2, score: 90 }] },
  });
  assert.equal(legacyUpdate.gradesStatus, 'available');
  assert.equal(legacyUpdate.gradeTerms['114-1'][0].score, 90);
});

test('first empty grade query remains explicitly incomplete; transport failure keeps prior grades', async () => {
  for (const status of ['no_records_returned', 'unavailable'] as const) {
    const { ports } = syncHarness();
    const current = ports.read();
    ports.publish(current.workspace, { ...current.snapshot, gradeTerms: {} });
    const getPart = ports.api.getPart;
    ports.api.getPart = async (section) =>
      section === 'grades'
        ? { section, profileId: 'account-a', gradeTerms: {}, gradesStatus: status }
        : getPart(section);
    const result = await runSync(ports);
    assert.deepEqual(ports.read().snapshot.gradeTerms, {});
    assert.equal(ports.read().snapshot.gradesStatus, status);
    assert.equal(result.errors.length, 1);
  }
  const { ports } = syncHarness();
  const grades = ports.read().snapshot.gradeTerms,
    getPart = ports.api.getPart;
  ports.api.getPart = async (section) => {
    if (section === 'grades')
      throw new ApiClientError('UPSTREAM_UNAVAILABLE', 'unavailable', 'grade-503', 503);
    return getPart(section);
  };
  const result = await runSync(ports);
  assert.deepEqual(ports.read().workspace.snapshot?.gradeTerms, grades);
  assert.equal((result.errors[0] as ApiClientError).requestId, 'grade-503');
});

test('sync waits for each response and save, then fetches known historical terms in order', async () => {
  const { ports, calls } = syncHarness();
  ports.save = async () => {
    calls.push('save');
  };
  const result = await runSync(ports);
  assert.deepEqual(result, { errors: [], expired: false, accountChanged: false });
  assert.deepEqual(calls, [
    'courses',
    'save',
    'grades',
    'save',
    'calendar',
    'save',
    '114-1',
    'save',
    '113-2',
    'save',
  ]);
});

for (const profileId of ['account-b', undefined]) {
  for (const history of [false, true]) {
    test(`sync rejects ${profileId || 'missing'} identity in ${history ? 'history' : 'school section'}`, async () => {
      const { ports, calls, saved } = syncHarness();
      if (history) {
        const original = ports.api.getTimetable;
        ports.api.getTimetable = async (...args) => ({ ...(await original(...args)), profileId });
      } else ports.api.getPart = async (section) => ({ section, profileId });
      const result = await runSync(ports);
      assert.equal(result.accountChanged, true);
      assert.equal(result.expired, false); // Never automatically log in the saved account on mismatch.
      assert.equal(result.errors.length, 1);
      assert.equal(saved.length, history ? 3 : 0);
      assert.equal(ports.read().workspace.owner, 'account-a');
      assert.equal(ports.read().workspace.timetables?.['114-1'], undefined);
      assert.ok(!calls.includes('113-2'));
    });
  }
}

for (const code of ['UNAUTHORIZED', 'RATE_LIMITED']) {
  test(`sync stops after one ${code} without subsequent requests`, async () => {
    const { ports, calls, saved } = syncHarness();
    ports.api.getPart = async () => {
      calls.push('failed');
      throw new ApiClientError(code, code);
    };
    const result = await runSync(ports);
    assert.deepEqual(calls, ['failed']);
    assert.deepEqual(saved, []);
    assert.equal(result.expired, code === 'UNAUTHORIZED');
    assert.equal(result.errors.length, 1);
  });
}

test('an old response cannot publish or save after the run or account changes', async () => {
  for (const accountChange of [false, true]) {
    const { ports, saved } = syncHarness();
    ports.api.getPart = async (section) => {
      if (accountChange) {
        const current = ports.read();
        ports.publish({ ...current.workspace, owner: 'account-b' }, current.snapshot);
      } else ports.active = () => false;
      return { section, profileId: 'account-a', gradeTerms: { '111-1': [] } };
    };
    const before = ports.read().snapshot;
    await runSync(ports);
    assert.equal(ports.read().snapshot, before);
    assert.deepEqual(saved, []);
  }
});

test('storage failure preserves fetched data in memory and reports failure while continuing', async () => {
  const { ports, calls } = syncHarness();
  ports.save = async () => {
    throw Error('quota');
  };
  const result = await runSync(ports);
  assert.equal(result.errors.length, 5);
  assert.ok(ports.read().workspace.timetables?.['114-1']);
  assert.deepEqual(calls, ['courses', 'grades', 'calendar', '114-1', '113-2']);
});

test('history sync includes all known semesters without duplicating current or guessing empty terms', () => {
  const s = {
    ...localSnapshot(),
    term: { id: '115-1', start: null, end: null },
    gradeTerms: { '115-1': [], '114-2': [], '114-1': [], '113-3': [] },
  };
  assert.deepEqual(historicalTerms(s, ['114-2', '113-4', 'invalid']), [
    '114-2',
    '114-1',
    '113-4',
    '113-3',
  ]);
});
test('public sync only fetches calendar and preserves account, grades and custom data', async () => {
  const { ports, calls, saved } = syncHarness();
  ports.authenticated = false;
  const before = ports.read();
  const result = await runSync(ports);
  assert.deepEqual(calls, ['calendar']);
  assert.deepEqual(saved, [before.workspace.owner]);
  assert.deepEqual(ports.read().snapshot.gradeTerms, before.snapshot.gradeTerms);
  assert.deepEqual(ports.read().workspace.events, before.workspace.events);
  assert.equal(result.errors.length, 0);
});

test('anonymous snapshot contains no invented school data; focused section controls priority', () => {
  const s = localSnapshot();
  assert.equal(s.source, 'local');
  assert.deepEqual(s.courses, []);
  assert.deepEqual(s.gradeTerms, {});
  assert.equal(s.calendar, undefined);
  assert.equal(sectionForView('grades'), 'grades');
  assert.equal(sectionForView('calendar'), 'calendar');
  assert.equal(sectionForView('timetable'), 'courses');
});
test('incremental merge preserves independent data and known calendar bounds', () => {
  const s = localSnapshot();
  s.calendarEvents = [
    {
      id: 'a',
      title: 'synthetic',
      date: '2026-09-16',
      start: '',
      end: '',
      room: '',
      category: '校務',
      description: '',
    },
  ];
  s.term.start = '2026-09-01';
  const next = mergePart(s, {
    section: 'courses',
    term: { id: s.term.id, start: null, end: null },
    courses: [],
  });
  assert.equal(next.term.start, s.term.start);
  assert.deepEqual(next.calendarEvents, s.calendarEvents);
  assert.equal(next.source, 'ntou');
  const grades = mergePart(next, {
    section: 'grades',
    gradeTerms: { '114-1': [] },
    gradesStatus: 'no_records_returned',
  });
  assert.deepEqual(grades.calendarEvents, s.calendarEvents);
  assert.deepEqual(grades.gradeTerms, next.gradeTerms);
});
