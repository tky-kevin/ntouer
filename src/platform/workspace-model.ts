import type {
  AcademicSnapshot,
  CampusEvent,
  Course,
  TimetableData,
} from '../../packages/contracts/index.ts';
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
export function parseBackup(text: string): {
  workspace: Workspace;
  preferences: string | null;
} {
  if (text.length > 5 * 1024 * 1024) throw Error('檔案超過 5 MB');
  const data = JSON.parse(text);
  if (data?.format !== 'ntouer-backup' || data.version !== 1 || data.workspace?.version !== 1)
    throw Error('不支援此備份版本');
  const w = data.workspace;
  const string = (x: unknown, max = 2000) => typeof x === 'string' && x.length <= max;
  const date = (x: unknown) =>
    typeof x === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(x) &&
    !Number.isNaN(Date.parse(x)) &&
    new Date(x).toISOString().slice(0, 10) === x;
  const time = (x: unknown) => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  const list = (x: unknown, n = 10000): x is any[] => Array.isArray(x) && x.length <= n;
  const color = (x: unknown) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
  const course = (c: any) =>
    c &&
    string(c.id, 200) &&
    (c.code === undefined || string(c.code, 200)) &&
    string(c.title) &&
    string(c.room) &&
    string(c.teacher) &&
    Number.isInteger(c.day) &&
    c.day >= 0 &&
    c.day <= 6 &&
    time(c.start) &&
    time(c.end) &&
    c.end > c.start &&
    Number.isFinite(c.credits) &&
    c.credits >= 0 &&
    (!c.note || string(c.note)) &&
    (!c.color || color(c.color));
  const event = (e: any) =>
    e &&
    string(e.id, 200) &&
    string(e.title) &&
    date(e.date) &&
    (!e.endDate || (date(e.endDate) && e.endDate >= e.date)) &&
    (e.start === '' || time(e.start)) &&
    (e.end === '' || time(e.end)) &&
    string(e.room) &&
    string(e.description, 20000) &&
    ['校務', '活動', '個人'].includes(e.category);
  if (
    !string(w.owner, 100) ||
    !w.owner ||
    !list(w.courses, 1000) ||
    !w.courses.every(course) ||
    !list(w.events, 2000) ||
    !w.events.every(event) ||
    !w.edits ||
    typeof w.edits !== 'object' ||
    Array.isArray(w.edits) ||
    Object.keys(w.edits).length > 2000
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
    (!list(w.calendarCategories, 50) ||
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
      Object.keys(w.eventCalendarIds).length > 4000 ||
      !Object.entries(w.eventCalendarIds).every(
        ([id, category]) => string(id, 200) && string(category, 100),
      ))
  )
    throw Error('活動分類格式錯誤');
  const s = w.snapshot;
  if (
    s &&
    (!['ntou', 'demo', 'local'].includes(s.source) ||
      !date(s.referenceDate) ||
      !s.term ||
      !string(s.term.id, 30) ||
      !list(s.courses) ||
      !s.courses.every(course) ||
      !list(s.calendarEvents) ||
      !s.calendarEvents.every(event) ||
      !s.gradeTerms ||
      typeof s.gradeTerms !== 'object' ||
      Array.isArray(s.gradeTerms))
  )
    throw Error('教務資料格式錯誤');
  if (s) {
    if (
      s.timetable &&
      (!['available', 'partial'].includes(s.timetable.status) ||
        !Number.isInteger(s.timetable.ignoredCells) ||
        s.timetable.ignoredCells < 0 ||
        !Number.isInteger(s.timetable.reconciledCells) ||
        s.timetable.reconciledCells < 0)
    )
      throw Error('課表狀態格式錯誤');

    if (s.profileId !== undefined && (!string(s.profileId, 100) || s.profileId !== w.owner))
      throw Error('備份帳號不一致');
    if (
      s.enrolledCourses &&
      (!list(s.enrolledCourses) ||
        !s.enrolledCourses.every(
          (c: any) =>
            c &&
            string(c.id) &&
            string(c.code) &&
            string(c.title) &&
            string(c.teacher) &&
            Number.isFinite(c.credits),
        ))
    )
      throw Error('選課資料格式錯誤');
    for (const rows of Object.values(s.gradeTerms) as any[])
      if (Array.isArray(rows))
        for (const g of rows) {
          if (
            g.temporaryScore !== undefined &&
            g.temporaryScore !== null &&
            !Number.isFinite(g.temporaryScore)
          )
            throw Error('暫存成績格式錯誤');
          for (const key of ['scoreLabel', 'temporaryScoreLabel', 'code'])
            if (g[key] !== undefined && !string(g[key])) throw Error('成績格式錯誤');
        }

    if (
      (s.term.start !== null && !date(s.term.start)) ||
      (s.term.end !== null && !date(s.term.end))
    )
      throw Error('學期日期錯誤');
    for (const rows of Object.values(s.gradeTerms))
      if (
        !list(rows, 1000) ||
        !rows.every(
          (g: any) =>
            string(g.title) &&
            string(g.type) &&
            Number.isFinite(g.credits) &&
            (g.score === null || Number.isFinite(g.score)),
        )
      )
        throw Error('成績格式錯誤');
    if (
      s.scheduleSlots &&
      (!list(s.scheduleSlots, 50) ||
        !s.scheduleSlots.every((v: any) => string(v.label, 30) && time(v.start) && time(v.end)))
    )
      throw Error('節次格式錯誤');
    if (
      s.calendar?.excludedDates &&
      (!list(s.calendar.excludedDates) || !s.calendar.excludedDates.every(date))
    )
      throw Error('停課日期格式錯誤');
  }
  const forbidden =
    /password|cookie|token|credential|sessionExpiresAt|__proto__|constructor|prototype/i;
  const inspect = (value: any) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, v] of Object.entries(value)) {
      if (forbidden.test(key)) throw Error('備份不可包含帳密或登入憑證');
      if (key === 'sourceUrl' && (typeof v !== 'string' || !/^https:\/\//.test(v)))
        throw Error('公告連結格式錯誤');
      inspect(v);
    }
  };
  if (w.timetables !== undefined) {
    if (
      !w.timetables ||
      typeof w.timetables !== 'object' ||
      Array.isArray(w.timetables) ||
      Object.keys(w.timetables).length > 100
    )
      throw Error('歷史課表格式錯誤');
    for (const [term, table] of Object.entries(w.timetables) as [string, any][]) {
      if (!/^\d{3}-[1-4]$/.test(term) || table?.term?.id !== term) throw Error('歷史課表學期不符');
      parseBackup(
        JSON.stringify({
          format: 'ntouer-backup',
          version: 1,
          workspace: {
            ...emptyWorkspace(w.owner),
            snapshot: { ...table, source: 'ntou', referenceDate: '2000-01-01', gradeTerms: {} },
          },
          preferences: null,
        }),
      );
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
