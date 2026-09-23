import type {
  AcademicSnapshot,
  CampusEvent,
  Course,
  TimetableData,
} from '../../packages/contracts/index.ts';
import {
  isSnapshot,
  isTimetable,
  isCourse,
  isCampusEvent,
} from '../../packages/contracts/validation.ts';
export type LocalCourse = Course & { note?: string; color?: string };
export type CourseEdit = { note: string; color: string; hidden: boolean };
export type CalendarCategory = { id: string; name: string; color: string };
export type Workspace = {
  calendarCategories?: CalendarCategory[];
  eventCalendarIds?: Record<string, string>;
  version: 1;
  snapshot?: AcademicSnapshot;
  timetables?: Record<string, TimetableData>;
  edits: Record<string, CourseEdit>;
  courses: LocalCourse[];
  events: CampusEvent[];
  owner: string;
};
export const WORKSPACE_LIMITS = {
  courses: { maximum: 1000, label: '自訂課程' },
  events: { maximum: 2000, label: '個人活動' },
  edits: { maximum: 2000, label: '課程覆寫' },
  calendarCategories: { maximum: 50, label: '日曆分類' },
  eventCalendarIds: { maximum: 4000, label: '活動分類指派' },
  timetables: { maximum: 100, label: '歷史課表' },
} as const;
export class WorkspaceCapacityError extends Error {}
export const emptyWorkspace = (owner = 'local'): Workspace => ({
  version: 1,
  edits: {},
  courses: [],
  events: [],
  owner,
});
export const courseKey = (term: string, course: { code?: string; title: string }) =>
  `${term}:${course.code || course.title}`;
export function visibleSnapshot(
  workspace: Workspace,
  snapshot: AcademicSnapshot,
): AcademicSnapshot {
  const decorate = (course: Course) => ({
    ...course,
    ...workspace.edits[courseKey(snapshot.term.id, course)],
  });
  const courses = [
    ...snapshot.courses.map(decorate),
    ...workspace.courses.filter((c) => c.id.startsWith(`${snapshot.term.id}:`)).map(decorate),
  ].filter((c) => !('hidden' in c && c.hidden));
  return {
    ...snapshot,
    courses,
    calendarEvents: [...snapshot.calendarEvents, ...workspace.events],
    enrolledCourses: [
      ...(
        snapshot.enrolledCourses || [
          ...new Map(
            snapshot.courses.map((c) => [c.code || c.title, { ...c, code: c.code || c.id }]),
          ).values(),
        ]
      ).filter((c) => !workspace.edits[courseKey(snapshot.term.id, c)]?.hidden),
      ...workspace.courses
        .filter(
          (c) =>
            c.id.startsWith(`${snapshot.term.id}:`) &&
            !workspace.edits[courseKey(snapshot.term.id, c)]?.hidden,
        )
        .map((c) => ({ ...c, code: c.code || c.id })),
    ],
  };
}
export function cleanSnapshot(snapshot: AcademicSnapshot) {
  const { sessionExpiresAt, ...clean } = snapshot;
  return clean;
}
export function backupJSON(workspace: Workspace, preferences: string | null) {
  return JSON.stringify(
    {
      format: 'ntouer-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      workspace: {
        ...workspace,
        snapshot: workspace.snapshot && cleanSnapshot(workspace.snapshot),
      },
      preferences: preferences ? JSON.parse(preferences) : null,
    },
    (key, value) => (key === 'sessionExpiresAt' ? undefined : value),
    2,
  );
}
export function parseBackup(text: string) {
  // User-selected local backups must be able to restore every exportable workspace.
  // Shape and collection validation use the same rules as reads and writes.
  return validateBackupDocument(JSON.parse(text));
}
// Reads, writes and imports share the same workspace invariants.
export function validateWorkspace(value: unknown): Workspace {
  return validateBackupDocument({
    format: 'ntouer-backup',
    version: 1,
    workspace: value,
    preferences: null,
  }).workspace;
}
function validateBackupDocument(data: any): {
  workspace: Workspace;
  preferences: string | null;
} {
  if (data?.format !== 'ntouer-backup' || data.version !== 1 || data.workspace?.version !== 1)
    throw Error('不支援此備份版本');
  const w = data.workspace;
  for (const [field, { maximum, label }] of Object.entries(WORKSPACE_LIMITS)) {
    const value = w[field];
    if (value && typeof value === 'object' && Object.keys(value).length > maximum)
      throw new WorkspaceCapacityError(`${label}超過上限（${maximum}），請減少項目後重試。`);
  }
  const string = (x: unknown, max = 2000) => typeof x === 'string' && x.length <= max;
  const list = (x: unknown): x is any[] => Array.isArray(x);
  const color = (x: unknown) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
  const course = (c: any) =>
    isCourse(c) &&
    (c.note === undefined || string(c.note)) &&
    (c.color === undefined || c.color === '' || color(c.color));
  if (
    !string(w.owner, 100) ||
    !w.owner ||
    !list(w.courses) ||
    !w.courses.every(course) ||
    !list(w.events) ||
    !w.events.every(isCampusEvent) ||
    !w.edits ||
    typeof w.edits !== 'object' ||
    Array.isArray(w.edits)
  )
    throw Error('課程或活動資料格式錯誤');
  for (const [key, e] of Object.entries(w.edits) as [string, any][])
    if (
      !string(key, 300) ||
      !e ||
      !string(e.note) ||
      !(e.color === '' || color(e.color)) ||
      typeof e.hidden !== 'boolean'
    )
      throw Error('備註或配色格式錯誤');
  if (
    w.calendarCategories !== undefined &&
    (!list(w.calendarCategories) ||
      !w.calendarCategories.every(
        (c: any) =>
          c &&
          string(c.id, 100) &&
          c.id &&
          string(c.name, 40) &&
          c.name.trim() &&
          (color(c.color) || (c.id === 'courses' && c.color === '')),
      ) ||
      new Set(w.calendarCategories.map((c: any) => c.id)).size !== w.calendarCategories.length)
  )
    throw Error('日曆分類格式錯誤');
  if (
    w.eventCalendarIds !== undefined &&
    (!w.eventCalendarIds ||
      typeof w.eventCalendarIds !== 'object' ||
      Array.isArray(w.eventCalendarIds) ||
      !Object.entries(w.eventCalendarIds).every(
        ([id, category]) => string(id, 200) && string(category, 100),
      ))
  )
    throw Error('活動分類格式錯誤');
  const s = w.snapshot;
  if (s !== undefined && !isSnapshot(s)) throw Error('教務資料格式錯誤');
  if (s?.profileId !== undefined && s.profileId !== w.owner) throw Error('備份帳號不一致');
  const forbidden =
    /password|cookie|token|credential|sessionExpiresAt|__proto__|constructor|prototype/i;
  const inspect = (value: any) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, v] of Object.entries(value)) {
      if (v === undefined) continue;
      if (forbidden.test(key)) throw Error('備份不可包含帳密或登入憑證');
      if (key === 'sourceUrl' && (typeof v !== 'string' || !/^https:\/\//.test(v)))
        throw Error('公告連結格式錯誤');
      inspect(v);
    }
  };
  if (w.timetables !== undefined) {
    if (!w.timetables || typeof w.timetables !== 'object' || Array.isArray(w.timetables))
      throw Error('歷史課表格式錯誤');
    for (const [term, table] of Object.entries(w.timetables) as [string, any][]) {
      if (!/^\d{3}-[1-4]$/.test(term) || table?.term?.id !== term) throw Error('歷史課表學期不符');
      if (!isTimetable(table)) throw Error('歷史課表格式錯誤');
      if (table.profileId !== undefined && table.profileId !== w.owner)
        throw Error('備份帳號不一致');
    }
  }
  inspect(w);
  inspect(data.preferences);
  if (
    data.preferences !== null &&
    (typeof data.preferences !== 'object' || Array.isArray(data.preferences))
  )
    throw Error('設定格式錯誤');
  // Reconstruct the envelope, rather than letting an imported file set application state outside this schema.
  return {
    workspace: {
      version: 1,
      owner: w.owner,
      snapshot: s && cleanSnapshot(s),
      timetables: w.timetables || {},
      edits: w.edits,
      courses: w.courses,
      events: w.events,
      calendarCategories: w.calendarCategories || [],
      eventCalendarIds: w.eventCalendarIds || {},
    },
    preferences: data.preferences === null ? null : JSON.stringify(data.preferences),
  };
}

export function withSnapshot(workspace: Workspace, snapshot: AcademicSnapshot): Workspace {
  const table = (s: AcademicSnapshot): TimetableData => ({
    term: s.term,
    courses: s.courses,
    enrolledCourses: s.enrolledCourses,
    timetable: s.timetable,
    scheduleSlots: s.scheduleSlots,
    calendar: s.calendar,
    calendarEvents: s.calendarEvents,
    syncedAt: s.syncedAt,
  });
  return {
    ...workspace,
    snapshot: cleanSnapshot(snapshot),
    timetables: {
      ...workspace.timetables,
      ...(workspace.snapshot ? { [workspace.snapshot.term.id]: table(workspace.snapshot) } : {}),
      [snapshot.term.id]: table(snapshot),
    },
  };
}
